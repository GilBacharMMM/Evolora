import { useEffect, useState } from 'react'
import { collection, doc, getDoc, getDocs, query, where, type Timestamp } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from './site'
import { useSession } from './session'
import type { Course, LessonType } from './lesson/types'
import { asElement, type Element } from './elements'
import { dueFor, groupLessons, isLate, lateGrade, lockedByDue, optionalLineLessons, orderStatuses, requiredLessons, withoutSkipped, type DueRule, type Order } from './courseOrder'

// A student's work in their classes (REQ-5.6, 5.7, 6.1, 6.4, 6.11, 6.12, system-design 2.6):
// what each class gave them, and the status of every lesson.

export type Status = 'open' | 'done' | 'locked'

export interface WorkLesson {
  lessonId: string
  title: string
  type: LessonType
  status: Status
  // In an optional line of the course (REQ-5.38, D-131): open from the start, not required.
  optional?: boolean
  started?: boolean
  // The lesson grade, only when the student may see it (REQ-5.22, D-59) and the lesson is finished.
  grade?: { percent: number | null; pending: boolean } | null
  showGrades?: boolean
  // Sent back by the teacher and not yet gone over (REQ-5.14).
  notes?: 'review' | 'corrections' | null
  // The teacher said the student must go over it before going on in the course (D-68).
  notesMust?: boolean
  // Locked because the student must first go over their teacher's notes (REQ-5.14).
  lockedByNotes?: boolean
  // An exam's time window, timer and lock while it is going on (REQ-5.23).
  exam?: { start: number | null; end: number | null; timer: boolean; lock: 'none' | 'class' | 'all' }
  // Locked because an exam is going on (REQ-5.23).
  lockedByExam?: boolean
  // Due date (REQ-5.9): when, whether it is late, and locked because it is past it.
  due?: number | null
  late?: boolean
  lockedByDue?: boolean
}

export interface CourseWork {
  courseId: string
  title: string
  language: 'he' | 'ar' | 'en'
  // Teaching lessons in order, each with its practice lessons.
  items: (WorkLesson & { practice: WorkLesson[] })[]
  done: number
  total: number
  // Lessons in optional lines, finished and in all (REQ-5.38): summaries and teaching materials left out.
  optionalDone: number
  optionalTotal: number
  percent: number
  finished: boolean
  givenAt: number
  // Archived by the teacher (REQ-5.21)
  archived?: boolean
}

export interface SingleWork extends WorkLesson {
  language: 'he' | 'ar' | 'en'
  givenAt: number
}

export interface ClassWork {
  // The class's language, and whether students must use it inside the class (REQ-9.5)
  language?: { code: 'he' | 'ar' | 'en'; required: boolean } | null
  // An exam locks all of Evolora right now (REQ-5.23): messages are hidden too.
  lockedAll?: boolean
  // A new message from the class's teachers (REQ-5.16)
  unreadMessage?: boolean
  id: string
  name: string
  teacherNames: string[]
  color: string
  // The class element, if the teacher picked one (REQ-5.37)
  element: Element | null
  courses: CourseWork[]
  singles: SingleWork[]
}

export interface TodoItem extends WorkLesson {
  classId: string
  className: string
  color: string
  courseTitle: string | null
  language: 'he' | 'ar' | 'en'
  givenAt: number
}

interface Assignment {
  examStart?: number | null
  examEnd?: number | null
  examTimer?: boolean
  examLock?: 'none' | 'class' | 'all'
  archived?: boolean
  grades?: 'usual' | 'show' | 'hide'
  order?: Order
  // The course lines the teacher made optional (REQ-5.38, D-131); null: as the course marks them.
  optional?: string[] | null
  due?: number | null
  afterDue?: 'reduce' | 'lock'
  reduceBy?: number
  extensions?: Record<string, number>
  kind: 'course' | 'lessons'
  courseId: string | null
  lessonIds: string[]
  createdAt?: Timestamp
}

// D-55: every lesson in the course list (teaching 1, its practice lessons, teaching 2, ...)
// opens when the one before it is finished. A lesson the student already started stays open, and
// a lesson the teacher opened early for them is open whatever comes before it (REQ-5.20).
export function courseStatuses(order: string[], finished: Set<string>, started: Set<string>, openedEarly: Set<string> = new Set()): Status[] {
  return order.map((id, i) => {
    if (finished.has(id)) return 'done'
    if (i === 0 || finished.has(order[i - 1]) || started.has(id) || openedEarly.has(id)) return 'open'
    return 'locked'
  })
}

// Whether students see the grade of a lesson (REQ-5.22, D-59); the same rule as functions/dashboard.js.
export function gradesShown(grades: Assignment['grades'], type: LessonType): boolean {
  if (grades === 'show') return true
  if (grades === 'hide') return false
  return type !== 'teaching'
}

export function percent(done: number, total: number): number {
  return total ? Math.round((done / total) * 100) : 0
}

async function classAssignments(classId: string, uid: string, sub: 'assignments' | 'openings' = 'assignments'): Promise<Assignment[]> {
  const col = collection(db, 'classes', classId, sub)
  const [all, mine] = await Promise.all([getDocs(query(col, where('everyone', '==', true))), getDocs(query(col, where('studentIds', 'array-contains', uid)))])
  const seen = new Set<string>()
  const out: Assignment[] = []
  for (const d of [...all.docs, ...mine.docs]) {
    if (seen.has(d.id)) continue
    seen.add(d.id)
    out.push(d.data() as Assignment)
  }
  return out.sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0))
}

// Loads everything for the student's classes. Classes that can't be read are left out.
export async function loadClasswork(uid: string, classIds: string[]): Promise<ClassWork[]> {
  type P = { finished: boolean; finishedAt: number | null; started: boolean; grade: { percent: number | null; pending: boolean } | null; notes: 'review' | 'corrections' | null; notesMust: boolean }
  // The student's own work comes from the checking service, many lessons in one request (D-106):
  // a grade is sent only where the student may see it (REQ-5.22).
  type Summary = { started: boolean; finished: boolean; finishedAt: number | null; grade: { percent: number | null; pending: boolean } | null; sentBack: { mode: 'review' | 'corrections'; done: boolean; mustReturn: boolean } | null }
  const none: P = { finished: false, finishedAt: null, started: false, grade: null, notes: null, notesMust: false }
  const toP = (d: Summary | undefined): P =>
    d ? { finished: d.finished, finishedAt: d.finishedAt, started: d.started, grade: d.grade, notes: d.sentBack && !d.sentBack.done ? d.sentBack.mode : null, notesMust: !!d.sentBack && !d.sentBack.done && d.sentBack.mustReturn } : none
  let waiting = new Map<string, (p: P) => void>()
  let timer: ReturnType<typeof setTimeout> | null = null
  const flush = async () => {
    const batch = waiting
    waiting = new Map()
    timer = null
    try {
      const r = await httpsCallable<{ lessonIds: string[] }, { lessons: Record<string, Summary> }>(functions, 'myWork')({ lessonIds: [...batch.keys()] })
      for (const [id, done] of batch) done(toP(r.data.lessons[id]))
    } catch {
      for (const [, done] of batch) done(none)
    }
  }
  const progressCache = new Map<string, Promise<P>>()
  const progressOf = (lessonId: string) => {
    if (!progressCache.has(lessonId)) {
      progressCache.set(
        lessonId,
        new Promise<P>((resolve) => {
          waiting.set(lessonId, resolve)
          if (!timer) timer = setTimeout(flush, 0)
        }),
      )
    }
    return progressCache.get(lessonId)!
  }

  // Lessons skipped because of the student's level (REQ-4.32, D-109) or taken off their pages by
  // the teacher (D-121), and the optional (level 3) lessons they get (D-120): only their IDs, per
  // class. If the service can't be reached, nothing is hidden; it still refuses a skipped lesson.
  const { skips, optionals } = await httpsCallable<unknown, { skips: Record<string, string[]>; optional?: Record<string, string[]> }>(functions, 'myLevelSkips')({})
    .then((r) => ({ skips: r.data.skips || {}, optionals: r.data.optional || {} }))
    .catch(() => ({ skips: {} as Record<string, string[]>, optionals: {} as Record<string, string[]> }))
  const classes = await Promise.all(
    classIds.map(async (classId): Promise<ClassWork | null> => {
      const skipped = new Set(skips[classId] || [])
      const optional = new Set(optionals[classId] || [])
      try {
        const c = await getDoc(doc(db, 'classes', classId))
        if (!c.exists()) return null
        const data = c.data()
        const [assignments, openings] = await Promise.all([classAssignments(classId, uid), classAssignments(classId, uid, 'openings').catch(() => [])])
        const openedEarly = new Set(openings.map((o) => (o as unknown as { lessonId: string }).lessonId))
        const courses: CourseWork[] = []
        const singles: SingleWork[] = []
        const seenCourses = new Set<string>()
        const seenLessons = new Set<string>()
        const now = Date.now()
        // The assignment whose due date counts for a lesson (D-60), as on the teacher's dashboard: the
        // latest one given to the student that includes the lesson and has a due date; otherwise the
        // latest one that includes it (D-99).
        const ruleFor = (lessonId: string, fallback: Assignment): DueRule => {
          const mine = assignments.filter((x) => (x.lessonIds || []).includes(lessonId)).reverse()
          // An extension counts only for the student it was given to (D-60, D-101).
          const r = mine.find((x) => x.due || x.extensions?.[uid] != null) || mine[0] || fallback
          return { due: r.due ?? null, afterDue: r.afterDue || 'reduce', reduceBy: r.reduceBy ?? 0, extensions: r.extensions }
        }
        for (const a of assignments) {
          const givenAt = a.createdAt?.toMillis() ?? 0
          // The lessons in this course's optional lines (REQ-5.38, D-131), once the course is read.
          let free = new Set<string>()
          // One lesson's details for the student: status by the course order (REQ-5.8), the due
          // date and lateness (REQ-5.9), and its grade when they may see it (REQ-5.22).
          const describe = (e: { lessonId: string; title: string; type: LessonType }, p: P, status: Status): WorkLesson => {
            // A summary lesson or teaching materials have no grade and are never late or locked by a
            // due date (REQ-4.36, D-113, REQ-4.37, D-118); an optional (level 3) lesson has a grade
            // but is never late or locked either (D-120).
            const summary = e.type === 'summary' || e.type === 'materials'
            const noDue = summary || optional.has(e.lessonId) || free.has(e.lessonId)
            const show = !summary && gradesShown(a.grades, e.type)
            const rule = ruleFor(e.lessonId, a)
            const due = noDue ? null : dueFor(rule, uid)
            const byDue = !noDue && lockedByDue(rule, due, p.finished, now) && !p.notes
            // Exams (REQ-4.26, 5.23): open only when the teacher opens them or inside their time window,
            // whatever the course order; done once submitted.
            if (e.type === 'exam') {
              const inWindow = !!a.examStart && !!a.examEnd && now >= a.examStart && now < a.examEnd
              // An exam in an optional line is open from the start (REQ-5.38).
              const examStatus: Status = p.finished ? 'done' : openedEarly.has(e.lessonId) || inWindow || free.has(e.lessonId) ? 'open' : 'locked'
              return {
                lessonId: e.lessonId,
                title: e.title,
                type: e.type,
                status: examStatus,
                ...(free.has(e.lessonId) ? { optional: true } : {}),
                started: p.started,
                showGrades: false,
                grade: null,
                notes: null,
                exam: { start: a.examStart ?? null, end: a.examEnd ?? null, timer: a.examTimer !== false, lock: inWindow && !p.finished ? a.examLock || 'none' : 'none' },
              }
            }
            const grade = show && p.finished && p.grade ? { ...p.grade, percent: lateGrade(p.grade.percent, rule, due, p.finishedAt) } : null
            return {
              lessonId: e.lessonId,
              title: e.title,
              type: e.type,
              status: byDue ? 'locked' : status,
              ...(free.has(e.lessonId) ? { optional: true } : {}),
              lockedByDue: byDue,
              started: p.started,
              showGrades: show,
              grade,
              notes: p.notes,
              notesMust: p.notesMust,
              due,
              late: isLate(due, p.finishedAt, now),
            }
          }
          if (a.kind === 'course' && a.courseId) {
            if (seenCourses.has(a.courseId)) continue
            seenCourses.add(a.courseId)
            const s = await getDoc(doc(db, 'courses', a.courseId))
            if (!s.exists()) continue
            const full = { id: s.id, ...(s.data() as Omit<Course, 'id'>) }
            free = optionalLineLessons(full.items, a.optional)
            const course = { ...full, items: withoutSkipped(full.items, skipped) }
            const order = course.items.flatMap((it) => [it.lessonId, ...it.practice.map((p) => p.lessonId)])
            const progress = await Promise.all(order.map(progressOf))
            const pOf = (id: string) => progress[order.indexOf(id)]
            const finished = new Set(order.filter((_, i) => progress[i].finished))
            const started = new Set(order.filter((_, i) => progress[i].started))
            // Assignments from before course orders open one after another (D-55).
            const statuses = orderStatuses(course.items, a.order || 'oneByOne', finished, started, openedEarly, optional, free)
            const info = (e: { lessonId: string; title: string; type: LessonType }) => describe(e, pOf(e.lessonId), statuses.get(e.lessonId)!)
            const items = course.items.map((it) => ({ ...info(it), practice: it.practice.map(info) }))
            // Summaries, teaching materials and optional (level 3) lessons are not required, so they
            // don't count in the course's progress (REQ-4.36, 4.37, 4.32).
            // Nor do lessons in optional lines (REQ-5.38).
            const required = requiredLessons(course.items, new Set([...optional, ...free]))
            const done = required.filter((id) => finished.has(id)).length
            const optionalIds = course.items.flatMap((it) => [it, ...it.practice]).filter((e) => free.has(e.lessonId) && e.type !== 'summary' && e.type !== 'materials').map((e) => e.lessonId)
            courses.push({
              courseId: course.id,
              title: course.title,
              language: course.language,
              items,
              done,
              total: required.length,
              optionalDone: optionalIds.filter((id) => finished.has(id)).length,
              optionalTotal: optionalIds.length,
              percent: percent(done, required.length),
              finished: required.length > 0 && done === required.length,
              givenAt,
              archived: a.archived === true,
            })
          } else {
            // A selection of single lessons, in the order chosen when giving them (REQ-5.8).
            // Selections from before course orders are all open (D-57).
            const found: { lessonId: string; title: string; type: LessonType; language: 'he' | 'ar' | 'en'; p: P }[] = []
            for (const lessonId of a.lessonIds) {
              if (seenLessons.has(lessonId) || skipped.has(lessonId)) continue
              seenLessons.add(lessonId)
              try {
                const [l, p] = await Promise.all([getDoc(doc(db, 'lessons', lessonId)), progressOf(lessonId)])
                if (l.exists()) found.push({ lessonId, title: l.data().title, type: l.data().type, language: l.data().language, p })
              } catch {
                // A lesson that can't be read is left out.
              }
            }
            const statuses = orderStatuses(
              groupLessons(found),
              a.order || 'any',
              new Set(found.filter((f) => f.p.finished).map((f) => f.lessonId)),
              new Set(found.filter((f) => f.p.started).map((f) => f.lessonId)),
              openedEarly,
              optional,
            )
            for (const f of found) singles.push({ ...describe(f, f.p, statuses.get(f.lessonId)!), language: f.language, givenAt })
          }
        }
        const convo = await getDoc(doc(db, 'conversations', `${classId}__${uid}`)).catch(() => null)
        const unreadMessage = !!convo?.exists() && convo.data().unreadByStudent === true
        const lang = data.language && ['he', 'ar', 'en'].includes(data.language.code) ? { code: data.language.code, required: data.language.required === true } : null
        return { language: lang, unreadMessage, id: classId, name: data.name, teacherNames: data.teacherNames || [], color: data.color || '#0E6B73', element: asElement(data.element), courses, singles }
      } catch {
        return null
      }
    }),
  )
  const list = classes.filter((c): c is ClassWork => c !== null)
  lockForNotes(list)
  lockForExam(list)
  return list
}

// The language a class requires (REQ-9.5), for a class page, or for a lesson given by a class
// that requires one (the first such class).
// The colour of the class that gave this lesson, so the lesson wears it (REQ-5.37, D-114).
export function lessonClassColor(classes: ClassWork[] | null, lessonId: string): string | null {
  if (!classes) return null
  const c = classes.find((x) => [...x.courses.flatMap((k) => k.items.flatMap((it) => [it, ...it.practice])), ...x.singles].some((l) => l.lessonId === lessonId))
  return c?.color ?? null
}

export function requiredLanguage(classes: ClassWork[] | null, where: { classId?: string; lessonId?: string }): 'he' | 'ar' | 'en' | null {
  if (!classes) return null
  const gives = (c: ClassWork, l: string) => [...c.courses.flatMap((k) => k.items.flatMap((it) => [it, ...it.practice])), ...c.singles].some((x) => x.lessonId === l)
  const c = classes.find((x) => x.language?.required && (where.classId ? x.id === where.classId : where.lessonId ? gives(x, where.lessonId) : false))
  return c?.language?.code ?? null
}

function allLessons(classes: ClassWork[]): WorkLesson[] {
  return classes.flatMap((c) => [...c.courses.flatMap((k) => k.items.flatMap((it) => [it, ...it.practice])), ...c.singles])
}

// While a lesson sent back by the teacher waits to be gone over, the student can't start a new
// lesson (REQ-5.14): open lessons not started yet are locked. Lessons already started stay open.
// During an exam with a lock (REQ-5.23): only the exam can be opened, in its class or in all of
// Evolora. Everything opens again when the window ends.
export function lockForExam(classes: ClassWork[]) {
  for (const c of classes) {
    const lessons = [...c.courses.flatMap((k) => k.items.flatMap((it) => [it, ...it.practice])), ...c.singles]
    for (const ex of lessons.filter((l) => l.exam && l.exam.lock !== 'none' && l.status === 'open')) {
      const scope = ex.exam!.lock === 'all' ? classes : [c]
      for (const k of scope) {
        if (ex.exam!.lock === 'all') k.lockedAll = true
        for (const l of [...k.courses.flatMap((x) => x.items.flatMap((it) => [it, ...it.practice])), ...k.singles]) {
          if (l !== ex && !(l.exam && l.status === 'open') && l.status !== 'locked') {
            l.status = 'locked'
            l.lockedByExam = true
          }
        }
      }
    }
  }
}

export function lockForNotes(classes: ClassWork[]) {
  // Gil, D-68: when the teacher says the student must go over a lesson first, the lessons they
  // haven't started yet in the same course are locked (for a single lesson: the class's other
  // single lessons). "At their own time" locks nothing. A lesson already started stays open.
  const lock = (lessons: WorkLesson[]) => {
    if (!lessons.some((l) => l.notes && l.notesMust)) return
    for (const l of lessons) {
      if (l.status === 'open' && !l.started && !l.notes) {
        l.status = 'locked'
        l.lockedByNotes = true
      }
    }
  }
  for (const c of classes) {
    for (const k of c.courses) lock(k.items.flatMap((it) => [it, ...it.practice]))
    lock(c.singles)
  }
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

// May the student open this lesson, and see its grades? 'open' if it is open or done anywhere
// they were given it, 'locked' if it is only where it is still locked, 'notGiven' otherwise.
export function lessonAccess(
  classes: ClassWork[],
  lessonId: string,
): { access: 'open' | 'locked' | 'notGiven'; showGrades: boolean; lockedByNotes: boolean; lockedByDue: boolean; lockedByExam?: boolean; exam?: WorkLesson['exam'] } {
  const mine = allLessons(classes).filter((l) => l.lessonId === lessonId)
  if (!mine.length) return { access: 'notGiven', showGrades: false, lockedByNotes: false, lockedByDue: false }
  const showGrades = mine.some((l) => l.showGrades)
  // The same exam in several classes (REQ-5.23, D-101): the timer counts down to the latest end
  // among the windows open now, since the student keeps working until then.
  const now = Date.now()
  const exams = mine.flatMap((l) => (l.exam ? [l.exam] : []))
  const openNow = exams.filter((e) => e.start != null && e.end != null && now >= e.start && now < e.end).sort((a, b) => (b.end ?? 0) - (a.end ?? 0))
  const exam = openNow[0] ?? exams[0]
  if (mine.some((l) => l.status !== 'locked')) return { access: 'open', showGrades, lockedByNotes: false, lockedByDue: false, exam }
  return { access: 'locked', showGrades, lockedByNotes: mine.every((l) => l.lockedByNotes), lockedByDue: mine.every((l) => l.lockedByDue), lockedByExam: mine.every((l) => l.lockedByExam), exam }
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
