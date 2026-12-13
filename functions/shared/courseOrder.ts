// Course orders and due dates (REQ-5.8, 5.9, D-60). Pure rules with no imports, used by both the
// website (through web/src/courseOrder.ts) and the checking service, so both decide the same way
// (D-133). They live in functions/ because only this folder is sent to Google Cloud; Node reads the
// TypeScript directly. Tested in functions/order.test.js.

export type Order = 'oneByOne' | 'paired' | 'any'
export type Status = 'open' | 'done' | 'locked'

export interface OrderItem {
  lessonId: string
  // Practice and summary lessons and teaching materials under a teaching lesson; a summary has type
  // 'summary' (REQ-4.36), teaching materials 'materials' (REQ-4.37).
  practice: { lessonId: string; type?: string }[]
  // An optional line (REQ-5.38, D-131), as the course marks it.
  optional?: boolean
}

// The lessons in a course's optional lines for a class (REQ-5.38, D-131): the lines the teacher
// chose when giving the course (`chosen`, the lines' lesson IDs), or else the course's own, each
// with everything under it. The same rule as optionalLineLessons in functions/courses.js.
export function optionalLineLessons(items: OrderItem[] | null | undefined, chosen?: string[] | null): Set<string> {
  const list = Array.isArray(items) ? items : []
  const tops = Array.isArray(chosen) ? chosen : list.filter((it) => it.optional).map((it) => it.lessonId)
  return new Set(list.filter((it) => tops.includes(it.lessonId)).flatMap((it) => [it.lessonId, ...(it.practice || []).map((p) => p.lessonId)]))
}

// Summaries and teaching materials are not required (REQ-4.36, 4.37).
const isSummary = (p: { type?: string }) => p.type === 'summary' || p.type === 'materials'

// Which lessons are open (REQ-5.8):
// - one after another: every lesson in the list opens when the one before it is finished (D-55);
// - paired: teaching lessons open in order, each when the previous teaching lesson is finished;
//   the practice lessons of a finished teaching lesson are open, in any order;
// - any order: everything is open.
// A summary lesson (REQ-4.36, D-113) or teaching materials (REQ-4.37, D-118) open when its teaching lesson is finished and never holds back
// the lessons after it.
// Optional lessons (level 3, REQ-4.32, D-120) may be skipped: an optional lesson opens when the
// next lesson would, and the next lesson opens at the same time, as if the optional one weren't
// there. The optional practice lessons of an optional teaching lesson open when it is finished; a
// required one opens with the teaching lesson, so nothing is held back.
// Lessons in an optional line (`free`, REQ-5.38, D-131) are open from the start, in every order,
// and never hold back the lessons after them.
// Always: a finished lesson is done; a lesson the student started, or the teacher opened early for
// them (REQ-5.20), is open.
export function orderStatuses(
  items: OrderItem[],
  order: Order,
  finished: Set<string>,
  started: Set<string>,
  openedEarly: Set<string> = new Set(),
  optional: Set<string> = new Set(),
  free: Set<string> = new Set(),
): Map<string, Status> {
  const out = new Map<string, Status>()
  const flat = items.flatMap((it) => [it.lessonId, ...it.practice.map((p) => p.lessonId)])
  const set = (id: string, openByOrder: boolean) => {
    out.set(id, finished.has(id) ? 'done' : openByOrder || started.has(id) || openedEarly.has(id) ? 'open' : 'locked')
  }
  if (order === 'any') {
    for (const id of flat) set(id, true)
  } else if (order === 'paired') {
    // A teaching lesson opens when the last required teaching lesson before it is finished.
    let last: string | null = null
    for (const it of items) {
      if (free.has(it.lessonId)) {
        for (const id of [it.lessonId, ...it.practice.map((p) => p.lessonId)]) set(id, true)
        continue
      }
      const opens = last === null || finished.has(last)
      set(it.lessonId, opens)
      for (const p of it.practice) set(p.lessonId, finished.has(it.lessonId) || (optional.has(it.lessonId) && !optional.has(p.lessonId) && opens))
      if (!optional.has(it.lessonId)) last = it.lessonId
    }
  } else {
    // One after another: each lesson opens when the last required lesson before it is finished.
    let last: string | null = null
    for (const it of items) {
      if (free.has(it.lessonId)) {
        for (const id of [it.lessonId, ...it.practice.map((p) => p.lessonId)]) set(id, true)
        continue
      }
      set(it.lessonId, last === null || finished.has(last))
      const teachingOptional = optional.has(it.lessonId)
      if (!teachingOptional) last = it.lessonId
      for (const p of it.practice) {
        if (isSummary(p)) {
          set(p.lessonId, finished.has(it.lessonId))
          continue
        }
        const opens = last === null || finished.has(last)
        set(p.lessonId, teachingOptional && optional.has(p.lessonId) ? finished.has(it.lessonId) : opens)
        if (!optional.has(p.lessonId)) last = p.lessonId
      }
    }
  }
  return out
}

// The lessons that count for the course being done: all but summaries, teaching materials and
// optional lessons (level 3, and optional lines: pass both in `optional`) (REQ-4.36, 4.37, 4.32, 5.38).
export function requiredLessons(items: OrderItem[], optional: Set<string> = new Set()): string[] {
  return items.flatMap((it) => [it.lessonId, ...it.practice.filter((p) => !isSummary(p)).map((p) => p.lessonId)]).filter((id) => !optional.has(id))
}

// A course without the lessons skipped for the student because of their level (REQ-4.32, D-109):
// the next lesson opens as if the skipped one weren't there. Practice lessons of a skipped teaching
// lesson that the student does get go with the teaching lesson before it.
export function withoutSkipped<T extends OrderItem>(items: T[], skipped: Set<string>): T[] {
  if (!skipped.size) return items
  const out: T[] = []
  for (const it of items) {
    const practice = it.practice.filter((p) => !skipped.has(p.lessonId))
    if (!skipped.has(it.lessonId)) out.push({ ...it, practice })
    else if (out.length) out[out.length - 1] = { ...out[out.length - 1], practice: [...out[out.length - 1].practice, ...practice] }
    else for (const p of practice) out.push({ ...it, ...p, practice: [] })
  }
  return out
}
// A selection of single lessons in the order given, with practice lessons grouped under the
// teaching lesson before them, summaries too (a practice lesson with no teaching lesson before it stands alone).
export function groupLessons(lessons: { lessonId: string; type: string }[]): OrderItem[] {
  const items: OrderItem[] = []
  for (const l of lessons) {
    const last = items[items.length - 1]
    if ((l.type === 'practice' || l.type === 'summary' || l.type === 'materials') && last && (last as OrderItem & { teaching?: boolean }).teaching) last.practice.push({ lessonId: l.lessonId, type: l.type })
    else items.push({ lessonId: l.lessonId, practice: [], ...(l.type === 'teaching' ? { teaching: true } : {}) } as OrderItem)
  }
  return items
}

export interface DueRule {
  due: number | null
  afterDue: 'reduce' | 'lock'
  reduceBy: number
  extensions?: Record<string, number>
}

// The due date for one student: their own extension, if any, or the assignment's (REQ-5.9).
export function dueFor(rule: DueRule, uid: string): number | null {
  return rule.extensions?.[uid] ?? rule.due ?? null
}

// Is the lesson late? Unfinished after the due date, or finished after it.
export function isLate(due: number | null, finishedAt: number | null, now: number): boolean {
  if (!due) return false
  return finishedAt ? finishedAt > due : now > due
}

// The grade after the late rule (D-60): "reduce" takes reduceBy points off a lesson finished late.
export function lateGrade(percent: number | null, rule: DueRule, due: number | null, finishedAt: number | null): number | null {
  if (percent == null || rule.afterDue !== 'reduce' || !due || !finishedAt || finishedAt <= due) return percent
  return Math.max(0, percent - (rule.reduceBy || 0))
}

// Locked after the due date (REQ-5.9): an unfinished lesson can't be opened.
export function lockedByDue(rule: DueRule, due: number | null, finished: boolean, now: number): boolean {
  return rule.afterDue === 'lock' && !!due && !finished && now > due
}
