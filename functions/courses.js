// The course editor's rules on the checking service (REQ-4.38, D-123): what a saved course may
// hold, and what classes that already have the course get. Pure, so functions/courses.test.js
// can check them.

// Lines of a course: a teaching lesson, or a practice lesson or exam on its own (Gil).
export const TOP_TYPES = ['teaching', 'exam', 'practice']
// Under a teaching lesson, in this order: summary, practice lessons, teaching materials last (REQ-4.37).
const UNDER_ORDER = { summary: 0, practice: 1, materials: 2 }

export const MAX_TITLE = 120
export const MAX_DESCRIPTION = 500
export const MAX_LINES = 200

// A course name the editor makes up for a new course, which is also its course file's name.
export function newCourseId(random = Math.random) {
  let s = ''
  for (let i = 0; i < 6; i++) s += '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(random() * 36)]
  return `course-${s}`
}

export const validCourseId = (id) => typeof id === 'string' && /^[\w-]{1,100}$/.test(id)

// Every lesson named in what the editor sent, in order.
export function namedLessons(items) {
  if (!Array.isArray(items)) return []
  return items.flatMap((it) => [it?.lessonId, ...(Array.isArray(it?.practice) ? it.practice : [])]).filter((id) => typeof id === 'string')
}

// Builds the course to save from what the editor sent: { title, description, public, items:
// [{ lessonId, practice: [lessonId, ...] }] }, and the lessons it names ({ id: { title, type,
// language, subject, grade } }). Returns { ok: true, course } or { ok: false, reason }.
export function buildCourse(input, lessons) {
  const title = typeof input?.title === 'string' ? input.title.replace(/\s+/g, ' ').trim() : ''
  const description = typeof input?.description === 'string' ? input.description.replace(/\s+/g, ' ').trim() : ''
  if (!title) return { ok: false, reason: 'noTitle' }
  if (title.length > MAX_TITLE) return { ok: false, reason: 'titleTooLong' }
  if (description.length > MAX_DESCRIPTION) return { ok: false, reason: 'descriptionTooLong' }
  const raw = input?.items ?? []
  if (!Array.isArray(raw) || raw.length > MAX_LINES) return { ok: false, reason: 'badItems' }
  const seen = new Set()
  const entry = (id) => ({ lessonId: id, title: lessons[id].title || id, type: lessons[id].type })
  const items = []
  for (const it of raw) {
    const id = it?.lessonId
    if (typeof id !== 'string' || !lessons[id]) return { ok: false, reason: 'noSuchLesson', lessonId: id ?? null }
    if (seen.has(id)) return { ok: false, reason: 'twice', lessonId: id }
    seen.add(id)
    const type = lessons[id].type
    if (!TOP_TYPES.includes(type)) return { ok: false, reason: 'notOnItsOwn', lessonId: id }
    const under = Array.isArray(it.practice) ? it.practice : []
    if (under.length && type !== 'teaching') return { ok: false, reason: 'onlyUnderTeaching', lessonId: id }
    const practice = []
    for (const p of under) {
      if (typeof p !== 'string' || !lessons[p]) return { ok: false, reason: 'noSuchLesson', lessonId: p ?? null }
      if (seen.has(p)) return { ok: false, reason: 'twice', lessonId: p }
      seen.add(p)
      if (!(lessons[p].type in UNDER_ORDER)) return { ok: false, reason: 'notUnder', lessonId: p }
      practice.push(entry(p))
    }
    // A stable sort keeps the practice lessons in the order given.
    practice.sort((a, b) => UNDER_ORDER[a.type] - UNDER_ORDER[b.type])
    // An optional line (REQ-5.38, D-131): open from the start, not required.
    items.push({ ...entry(id), kind: type, practice, ...(it.optional === true ? { optional: true } : {}) })
  }
  const first = items.length ? lessons[items[0].lessonId] : null
  return {
    ok: true,
    course: {
      title,
      description,
      public: input?.public === true,
      items,
      lessonIds: items.flatMap((it) => [it.lessonId, ...it.practice.map((p) => p.lessonId)]),
      // The course's language, subject and grade come from its first lesson (D-123).
      language: first?.language || null,
      subject: first?.subject || null,
      grade: first?.grade ?? null,
    },
  }
}

// A class's assignment of the course after a save (REQ-4.10, D-72): the course's lessons in the
// new order, then any lessons taken out of the course, which stay open to the class so no student
// loses their work. Null when nothing changes.
export function assignmentLessons(lessonIds, had) {
  const before = Array.isArray(had) ? had : []
  const next = [...lessonIds, ...before.filter((l) => !lessonIds.includes(l))]
  return next.length === before.length && next.every((l, i) => l === before[i]) ? null : next
}

// The lessons in a course's optional lines for a class (REQ-5.38, D-131): the lines the teacher chose
// when giving the course (the assignment's `optional`, the lines' lesson IDs), or else the course's
// own, each with everything under it. The same rule as optionalLineLessons in web/src/courseOrder.ts.
export function optionalLineLessons(items, chosen) {
  const list = Array.isArray(items) ? items : []
  const tops = Array.isArray(chosen) ? chosen : list.filter((it) => it.optional).map((it) => it.lessonId)
  return new Set(list.filter((it) => tops.includes(it.lessonId)).flatMap((it) => [it.lessonId, ...(it.practice || []).map((p) => p.lessonId)]))
}
