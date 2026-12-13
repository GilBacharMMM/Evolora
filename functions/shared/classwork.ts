// A student's lessons in their classes, and which of them they may open now (REQ-5.8, 5.9, 5.14,
// 5.20, 5.23, 6.1, 6.11, 6.12). Pure rules with no reading of the database: the website uses them to
// draw the student's pages (web/src/classwork.ts), and the checking service uses the very same
// rules to refuse a locked lesson, so going around the website doesn't open it (D-133).

import { dueFor, groupLessons, isLate, lateGrade, lockedByDue, optionalLineLessons, orderStatuses, requiredLessons, withoutSkipped, type DueRule, type Order } from './courseOrder.ts'

export type LessonType = 'teaching' | 'practice' | 'exam' | 'summary' | 'materials'
export type Language = 'he' | 'ar' | 'en'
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
  language: Language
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
  language: Language
  givenAt: number
}

// What one class gives the student. lockedAll: an exam locks all of Evolora right now (REQ-5.23).
export interface ClassLessons {
  courses: CourseWork[]
  singles: SingleWork[]
  lockedAll?: boolean
}

// An assignment as these rules need it; createdAt in milliseconds.
export interface Assignment {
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
  createdAt?: number | null
}

export interface CourseEntry {
  lessonId: string
  title: string
  type: LessonType
}

export interface CourseDoc {
  id: string
  title: string
  language: Language
  items: (CourseEntry & { kind?: string; practice: CourseEntry[]; optional?: boolean })[]
}

// The student's own work on one lesson, as these rules need it.
export interface LessonProgress {
  finished: boolean
  finishedAt: number | null
  started: boolean
  grade: { percent: number | null; pending: boolean } | null
  notes: 'review' | 'corrections' | null
  notesMust: boolean
}

export const NO_PROGRESS: LessonProgress = { finished: false, finishedAt: null, started: false, grade: null, notes: null, notesMust: false }

// The summary of one lesson's work that the checking service sends the student's pages (myWork).
export interface WorkSummary {
  started: boolean
  finished: boolean
  finishedAt: number | null
  grade: { percent: number | null; pending: boolean } | null
  sentBack: { mode: 'review' | 'corrections'; done: boolean; mustReturn: boolean } | null
}

export function progressFromSummary(d: WorkSummary | null | undefined): LessonProgress {
  if (!d) return NO_PROGRESS
  const open = !!d.sentBack && !d.sentBack.done
  return { finished: d.finished, finishedAt: d.finishedAt, started: d.started, grade: d.grade, notes: open ? d.sentBack!.mode : null, notesMust: open && d.sentBack!.mustReturn }
}

// Whether students see the grade of a lesson (REQ-5.22, D-59).
export function gradesShown(grades: Assignment['grades'], type: string): boolean {
  if (grades === 'show') return true
  if (grades === 'hide') return false
  return type !== 'teaching'
}

export function percent(done: number, total: number): number {
  return total ? Math.round((done / total) * 100) : 0
}

export interface ClassInput {
  uid: string
  now: number
  // The class's assignments given to this student (the whole class, or naming them), oldest first.
  assignments: Assignment[]
  // Lessons the teacher opened early for this student (REQ-5.20).
  openedEarly: Set<string>
  // The courses the assignments give, by ID (missing: left out).
  courses: Record<string, CourseDoc | undefined>
  // The single lessons the assignments give, by ID (missing: left out).
  lessons: Record<string, { title: string; type: LessonType; language: Language } | undefined>
  progressOf: (lessonId: string) => LessonProgress
  // Lessons skipped for the student's level, or taken off their pages (REQ-4.32, D-109, D-121).
  skipped: Set<string>
  // The optional (level 3) lessons they get (D-120).
  optional: Set<string>
}

// The courses and single lessons one class gives the student, each lesson with its status by the
// course order (REQ-5.8), its due date and lateness (REQ-5.9), and its grade when they may see it
// (REQ-5.22). The locks that span lessons (notes, exams) come after, with lockForNotes and lockForExam.
export function classLessons(input: ClassInput): ClassLessons {
  const { uid, now, assignments, openedEarly, skipped, optional, progressOf } = input
  const courses: CourseWork[] = []
  const singles: SingleWork[] = []
  const seenCourses = new Set<string>()
  const seenLessons = new Set<string>()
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
    const givenAt = a.createdAt ?? 0
    // The lessons in this course's optional lines (REQ-5.38, D-131), once the course is read.
    let free = new Set<string>()
    // One lesson's details for the student.
    const describe = (e: { lessonId: string; title: string; type: LessonType }, p: LessonProgress, status: Status): WorkLesson => {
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
      const full = input.courses[a.courseId]
      if (!full) continue
      free = optionalLineLessons(full.items, a.optional)
      const course = { ...full, items: withoutSkipped(full.items, skipped) }
      const order = course.items.flatMap((it) => [it.lessonId, ...it.practice.map((p) => p.lessonId)])
      const finished = new Set(order.filter((id) => progressOf(id).finished))
      const started = new Set(order.filter((id) => progressOf(id).started))
      // Assignments from before course orders open one after another (D-55).
      const statuses = orderStatuses(course.items, a.order || 'oneByOne', finished, started, openedEarly, optional, free)
      const info = (e: { lessonId: string; title: string; type: LessonType }) => describe(e, progressOf(e.lessonId), statuses.get(e.lessonId)!)
      const items = course.items.map((it) => ({ ...info(it), practice: it.practice.map(info) }))
      // Summaries, teaching materials and optional (level 3) lessons are not required, so they
      // don't count in the course's progress (REQ-4.36, 4.37, 4.32). Nor do lessons in optional
      // lines (REQ-5.38).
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
      const found: { lessonId: string; title: string; type: LessonType; language: Language; p: LessonProgress }[] = []
      for (const lessonId of a.lessonIds || []) {
        if (seenLessons.has(lessonId) || skipped.has(lessonId)) continue
        seenLessons.add(lessonId)
        const l = input.lessons[lessonId]
        // A lesson that can't be read is left out.
        if (l) found.push({ lessonId, title: l.title, type: l.type, language: l.language, p: progressOf(lessonId) })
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
  return { courses, singles }
}

// The course and single lesson IDs a class's assignments need read, so the caller can read them
// all at once before calling classLessons.
export function neededIds(assignments: Assignment[]): { courseIds: string[]; lessonIds: string[] } {
  const courseIds = [...new Set(assignments.filter((a) => a.kind === 'course' && a.courseId).map((a) => a.courseId as string))]
  const lessonIds = [...new Set(assignments.filter((a) => !(a.kind === 'course' && a.courseId)).flatMap((a) => a.lessonIds || []))]
  return { courseIds, lessonIds }
}

export function classLessonList(c: ClassLessons): WorkLesson[] {
  return [...c.courses.flatMap((k) => k.items.flatMap((it) => [it, ...it.practice])), ...c.singles]
}

export function allLessons(classes: ClassLessons[]): WorkLesson[] {
  return classes.flatMap(classLessonList)
}

// During an exam with a lock (REQ-5.23): only the exam can be opened, in its class or in all of
// Evolora. Everything opens again when the window ends.
export function lockForExam(classes: ClassLessons[]) {
  for (const c of classes) {
    for (const ex of classLessonList(c).filter((l) => l.exam && l.exam.lock !== 'none' && l.status === 'open')) {
      const scope = ex.exam!.lock === 'all' ? classes : [c]
      for (const k of scope) {
        if (ex.exam!.lock === 'all') k.lockedAll = true
        for (const l of classLessonList(k)) {
          if (l !== ex && !(l.exam && l.status === 'open') && l.status !== 'locked') {
            l.status = 'locked'
            l.lockedByExam = true
          }
        }
      }
    }
  }
}

// While a lesson sent back by the teacher waits to be gone over, the student can't start a new
// lesson (REQ-5.14). Gil, D-68: when the teacher says the student must go over a lesson first, the
// lessons they haven't started yet in the same course are locked (for a single lesson: the class's
// other single lessons). "At their own time" locks nothing. A lesson already started stays open.
export function lockForNotes(classes: ClassLessons[]) {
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

// The locks that span lessons, in the order the student's pages have always applied them.
export function applyLocks(classes: ClassLessons[]) {
  lockForNotes(classes)
  lockForExam(classes)
}

export interface LessonAccess {
  access: 'open' | 'locked' | 'notGiven'
  showGrades: boolean
  lockedByNotes: boolean
  lockedByDue: boolean
  lockedByExam?: boolean
  exam?: WorkLesson['exam']
}

// May the student open this lesson, and see its grades? 'open' if it is open or done anywhere
// they were given it, 'locked' if it is only where it is still locked, 'notGiven' otherwise.
export function lessonAccess(classes: ClassLessons[], lessonId: string, now: number = Date.now()): LessonAccess {
  const mine = allLessons(classes).filter((l) => l.lessonId === lessonId)
  if (!mine.length) return { access: 'notGiven', showGrades: false, lockedByNotes: false, lockedByDue: false }
  const showGrades = mine.some((l) => l.showGrades)
  // The same exam in several classes (REQ-5.23, D-101): the timer counts down to the latest end
  // among the windows open now, since the student keeps working until then.
  const exams = mine.flatMap((l) => (l.exam ? [l.exam] : []))
  const openNow = exams.filter((e) => e.start != null && e.end != null && now >= e.start && now < e.end).sort((a, b) => (b.end ?? 0) - (a.end ?? 0))
  const exam = openNow[0] ?? exams[0]
  if (mine.some((l) => l.status !== 'locked')) return { access: 'open', showGrades, lockedByNotes: false, lockedByDue: false, exam }
  return { access: 'locked', showGrades, lockedByNotes: mine.every((l) => l.lockedByNotes), lockedByDue: mine.every((l) => l.lockedByDue), lockedByExam: mine.every((l) => l.lockedByExam), exam }
}
