import { useEffect, useState } from 'react'
import { collection, doc, getDoc, getDocs, query, where, type Timestamp } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from './site'
import { useSession } from './session'
import { asElement, type Element } from './elements'
import {
  allLessons,
  applyLocks,
  classLessons,
  neededIds,
  NO_PROGRESS,
  progressFromSummary,
  type Assignment,
  type ClassLessons,
  type CourseDoc,
  type LessonProgress,
  type LessonType,
  type WorkLesson,
  type WorkSummary,
} from '../../functions/shared/classwork.ts'

// A student's work in their classes (REQ-5.6, 5.7, 6.1, 6.4, 6.11, 6.12, system-design 2.6):
// what each class gave them, and the status of every lesson. This file reads the records; the
// rules that decide each lesson's status are in functions/shared/classwork.ts, which the checking
// service uses too, so a locked lesson is refused there as well (D-133).

export type { Status, WorkLesson, CourseWork, SingleWork } from '../../functions/shared/classwork.ts'
export { gradesShown, lessonAccess, percent } from '../../functions/shared/classwork.ts'

export interface ClassWork extends ClassLessons {
  // The class's language, and whether students must use it inside the class (REQ-9.5)
  language?: { code: 'he' | 'ar' | 'en'; required: boolean } | null
  // A new message from the class's teachers (REQ-5.16)
  unreadMessage?: boolean
  id: string
  name: string
  teacherNames: string[]
  color: string
  // The class element, if the teacher picked one (REQ-5.37)
  element: Element | null
}

export interface TodoItem extends WorkLesson {
  classId: string
  className: string
  color: string
  courseTitle: string | null
  language: 'he' | 'ar' | 'en'
  givenAt: number
}

type StoredAssignment = Omit<Assignment, 'createdAt'> & { createdAt?: Timestamp }

async function classAssignments(classId: string, uid: string, sub: 'assignments' | 'openings' = 'assignments'): Promise<StoredAssignment[]> {
  const col = collection(db, 'classes', classId, sub)
  const [all, mine] = await Promise.all([getDocs(query(col, where('everyone', '==', true))), getDocs(query(col, where('studentIds', 'array-contains', uid)))])
  const seen = new Set<string>()
  const out: StoredAssignment[] = []
  for (const d of [...all.docs, ...mine.docs]) {
    if (seen.has(d.id)) continue
    seen.add(d.id)
    out.push(d.data() as StoredAssignment)
  }
  return out.sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0))
}

// The student's own work on many lessons, from the checking service (D-106): a grade is sent only
// where the student may see it (REQ-5.22). The service answers for up to 300 lessons at a time.
async function workSummaries(lessonIds: string[]): Promise<Record<string, WorkSummary>> {
  const out: Record<string, WorkSummary> = {}
  for (let i = 0; i < lessonIds.length; i += 300) {
    const r = await httpsCallable<{ lessonIds: string[] }, { lessons: Record<string, WorkSummary> }>(functions, 'myWork')({ lessonIds: lessonIds.slice(i, i + 300) })
    Object.assign(out, r.data.lessons)
  }
  return out
}

// Loads everything for the student's classes. Classes that can't be read are left out.
export async function loadClasswork(uid: string, classIds: string[]): Promise<ClassWork[]> {
  // Lessons skipped because of the student's level (REQ-4.32, D-109) or taken off their pages by
  // the teacher (D-121), and the optional (level 3) lessons they get (D-120): only their IDs, per
  // class. If the service can't be reached, nothing is hidden; it still refuses a skipped lesson.
  const { skips, optionals } = await httpsCallable<unknown, { skips: Record<string, string[]>; optional?: Record<string, string[]> }>(functions, 'myLevelSkips')({})
    .then((r) => ({ skips: r.data.skips || {}, optionals: r.data.optional || {} }))
    .catch(() => ({ skips: {} as Record<string, string[]>, optionals: {} as Record<string, string[]> }))

  // First everything each class gives, read side by side.
  const read = await Promise.all(
    classIds.map(async (classId) => {
      try {
        const c = await getDoc(doc(db, 'classes', classId))
        if (!c.exists()) return null
        const skipped = new Set(skips[classId] || [])
        const [stored, openings] = await Promise.all([classAssignments(classId, uid), classAssignments(classId, uid, 'openings').catch(() => [])])
        const assignments: Assignment[] = stored.map((a) => ({ ...a, createdAt: a.createdAt?.toMillis() ?? 0 }))
        const { courseIds, lessonIds } = neededIds(assignments)
        const [courseSnaps, lessonSnaps, convo] = await Promise.all([
          Promise.all(courseIds.map((id) => getDoc(doc(db, 'courses', id)))),
          Promise.all(lessonIds.filter((l) => !skipped.has(l)).map((id) => getDoc(doc(db, 'lessons', id)).catch(() => null))),
          getDoc(doc(db, 'conversations', `${classId}__${uid}`)).catch(() => null),
        ])
        const courses: Record<string, CourseDoc> = {}
        for (const s of courseSnaps) if (s.exists()) courses[s.id] = { id: s.id, ...(s.data() as Omit<CourseDoc, 'id'>) }
        const lessons: Record<string, { title: string; type: LessonType; language: 'he' | 'ar' | 'en' }> = {}
        for (const s of lessonSnaps) if (s?.exists()) lessons[s.id] = { title: s.data().title, type: s.data().type, language: s.data().language }
        return {
          classId,
          data: c.data(),
          assignments,
          openedEarly: new Set(openings.map((o) => (o as unknown as { lessonId: string }).lessonId)),
          courses,
          lessons,
          skipped,
          optional: new Set(optionals[classId] || []),
          unreadMessage: !!convo?.exists() && convo.data().unreadByStudent === true,
        }
      } catch {
        return null
      }
    }),
  )

  // Then the student's work on all those lessons, in one request.
  const ids = new Set<string>()
  for (const r of read) {
    if (!r) continue
    for (const c of Object.values(r.courses)) for (const it of c.items) for (const l of [it, ...it.practice]) ids.add(l.lessonId)
    for (const l of Object.keys(r.lessons)) ids.add(l)
  }
  const summaries = await workSummaries([...ids]).catch(() => ({}) as Record<string, WorkSummary>)
  const progressOf = (lessonId: string): LessonProgress => (summaries[lessonId] ? progressFromSummary(summaries[lessonId]) : NO_PROGRESS)

  const now = Date.now()
  const list: ClassWork[] = []
  for (const r of read) {
    if (!r) continue
    const { courses, singles } = classLessons({ uid, now, assignments: r.assignments, openedEarly: r.openedEarly, courses: r.courses, lessons: r.lessons, progressOf, skipped: r.skipped, optional: r.optional })
    const data = r.data
    const lang = data.language && ['he', 'ar', 'en'].includes(data.language.code) ? { code: data.language.code, required: data.language.required === true } : null
    list.push({ language: lang, unreadMessage: r.unreadMessage, id: r.classId, name: data.name, teacherNames: data.teacherNames || [], color: data.color || '#0E6B73', element: asElement(data.element), courses, singles })
  }
  applyLocks(list)
  return list
}

// The language a class requires (REQ-9.5), for a class page, or for a lesson given by a class
// that requires one (the first such class).
// The colour of the class that gave this lesson, so the lesson wears it (REQ-5.37, D-114).
export function lessonClassColor(classes: ClassWork[] | null, lessonId: string): string | null {
  if (!classes) return null
  const c = classes.find((x) => allLessons([x]).some((l) => l.lessonId === lessonId))
  return c?.color ?? null
}

export function requiredLanguage(classes: ClassWork[] | null, where: { classId?: string; lessonId?: string }): 'he' | 'ar' | 'en' | null {
  if (!classes) return null
  const gives = (c: ClassWork, l: string) => allLessons([c]).some((x) => x.lessonId === l)
  const c = classes.find((x) => x.language?.required && (where.classId ? x.id === where.classId : where.lessonId ? gives(x, where.lessonId) : false))
  return c?.language?.code ?? null
}

// The "To do" list (REQ-6.1): lessons sent back by the teacher first (pending notes, highlighted),
// then every lesson the student can open now and hasn't finished, nearest due date first.
export function todoList(classes: ClassWork[]): TodoItem[] {
  const out: TodoItem[] = []
  for (const c of classes) {
    const base = { classId: c.id, className: c.name, color: c.color }
    for (const course of c.courses) {
      if (course.archived) continue
      for (const it of course.items) {
        for (const l of [it, ...it.practice]) {
          if (l.status !== 'open' && !l.notes) continue
          const { lessonId, title, type, status, started, grade, showGrades, notes, due, late } = l
          out.push({ ...base, lessonId, title, type, status, started, grade, showGrades, notes, due, late, courseTitle: course.title, language: course.language, givenAt: course.givenAt })
        }
      }
    }
    for (const s of c.singles) if (s.status === 'open' || s.notes) out.push({ ...base, ...s, courseTitle: null })
  }
  // Pending notes first, then the nearest due date (REQ-6.1), then the oldest assignment.
  return out.sort((a, b) => (a.notes ? 0 : 1) - (b.notes ? 0 : 1) || (a.due ?? Infinity) - (b.due ?? Infinity) || a.givenAt - b.givenAt)
}

// The student's classes and work, loaded when a page opens. null while loading.
export function useClasswork(): ClassWork[] | null {
  const { user, classIds } = useSession()
  const [classes, setClasses] = useState<ClassWork[] | null>(null)
  useEffect(() => {
    if (!user) return
    let live = true
    loadClasswork(user.uid, classIds)
      .then((c) => live && setClasses(c))
      .catch(() => live && setClasses([]))
    return () => {
      live = false
    }
  }, [user, classIds])
  return classes
}
