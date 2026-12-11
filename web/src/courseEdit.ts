// The course editor's rules (REQ-4.38, D-123). Pure, with no imports, so the automatic tests in
// functions/courseEdit.test.js can check them too.

export interface EditorLesson {
  id: string
  title: string
  type: string
  description?: string
  tags?: string[]
}

// One line of the course: a teaching lesson with the lessons under it (summary, practice lessons,
// teaching materials), or a practice lesson or exam on its own (Gil).
export interface EditLine {
  lessonId: string
  practice: string[]
  // An optional line (REQ-5.38, D-131): open to students from the start, not required.
  optional?: boolean
}

// Switches a line between optional and required (REQ-5.38).
export function setOptional(lines: EditLine[], index: number, optional: boolean): EditLine[] {
  return lines.map((it, i) => {
    if (i !== index) return it
    const { optional: _old, ...rest } = it
    void _old
    return optional ? { ...rest, optional: true } : rest
  })
}

// Under a teaching lesson, in this order: summary, practice lessons, teaching materials last (REQ-4.37).
const UNDER_ORDER: Record<string, number> = { summary: 0, practice: 1, materials: 2 }

// Teaching lessons, practice lessons and exams can be added on their own; summaries and teaching
// materials only come with their teaching lesson (Gil).
export const canStandAlone = (type: string) => type === 'teaching' || type === 'practice' || type === 'exam'

// A lesson name: <topic>-<type>-<language>-<number> (REQ-4.35, D-112).
export function nameParts(id: string): { topic: string; kind: string; language: string; n: number } | null {
  const m = id.match(/^(.+)-(teaching|practice|exam|summary|materials)-([a-z]{2})-(\d+)$/)
  return m ? { topic: m[1], kind: m[2], language: m[3], n: Number(m[4]) } : null
}

// The lessons related to a teaching lesson, known by their names (Gil): the same topic and language.
// `under`: its summary, practice lessons and teaching materials, in that order; `exams`: its exams.
export function relatedLessons(teachingId: string, lessons: EditorLesson[]): { under: string[]; exams: string[] } {
  const me = nameParts(teachingId)
  if (!me) return { under: [], exams: [] }
  const same = lessons
    .map((l) => ({ l, p: nameParts(l.id) }))
    .filter(({ l, p }) => p && l.id !== teachingId && p.topic === me.topic && p.language === me.language && p.kind === l.type)
    .sort((a, b) => (UNDER_ORDER[a.l.type] ?? 9) - (UNDER_ORDER[b.l.type] ?? 9) || a.p!.n - b.p!.n)
  return {
    under: same.filter(({ l }) => l.type in UNDER_ORDER).map(({ l }) => l.id),
    exams: same.filter(({ l }) => l.type === 'exam').map(({ l }) => l.id),
  }
}

export const courseLessonIds = (lines: EditLine[]) => new Set(lines.flatMap((it) => [it.lessonId, ...it.practice]))

// Adds a lesson at the end of the course. A teaching lesson brings its related lessons not yet in
// the course: the summary, practice lessons and teaching materials under it, and its exams right
// after it, each on a line of its own (Gil).
export function addLesson(lines: EditLine[], lesson: EditorLesson, lessons: EditorLesson[]): EditLine[] {
  const inCourse = courseLessonIds(lines)
  if (inCourse.has(lesson.id) || !canStandAlone(lesson.type)) return lines
  if (lesson.type !== 'teaching') return [...lines, { lessonId: lesson.id, practice: [] }]
  const { under, exams } = relatedLessons(lesson.id, lessons)
  return [
    ...lines,
    { lessonId: lesson.id, practice: under.filter((id) => !inCourse.has(id)) },
    ...exams.filter((id) => !inCourse.has(id)).map((id) => ({ lessonId: id, practice: [] })),
  ]
}

// Moves a line, with the lessons under it, from one place to another.
export function moveLine(lines: EditLine[], from: number, to: number): EditLine[] {
  if (from === to || from < 0 || from >= lines.length || to < 0 || to >= lines.length) return lines
  const out = [...lines]
  const [line] = out.splice(from, 1)
  out.splice(to, 0, line)
  return out
}

export const removeLine = (lines: EditLine[], index: number): EditLine[] => lines.filter((_, i) => i !== index)

export function removeUnder(lines: EditLine[], index: number, lessonId: string): EditLine[] {
  return lines.map((it, i) => (i === index ? { ...it, practice: it.practice.filter((p) => p !== lessonId) } : it))
}

// The related lessons removed from under a teaching lesson, which can be added back (and aren't
// elsewhere in the course).
export function removedRelated(lines: EditLine[], index: number, lessons: EditorLesson[]): string[] {
  const inCourse = courseLessonIds(lines)
  return relatedLessons(lines[index].lessonId, lessons).under.filter((id) => !inCourse.has(id))
}

// Puts a removed related lesson back under its teaching lesson, in its usual place.
export function addBack(lines: EditLine[], index: number, lessonId: string, lessons: EditorLesson[]): EditLine[] {
  if (courseLessonIds(lines).has(lessonId)) return lines
  const order = relatedLessons(lines[index].lessonId, lessons).under
  const rank = (id: string) => {
    const r = order.indexOf(id)
    return r < 0 ? order.length : r
  }
  return lines.map((it, i) => {
    if (i !== index) return it
    const practice = [...it.practice]
    const at = practice.findIndex((p) => rank(p) > rank(lessonId))
    practice.splice(at < 0 ? practice.length : at, 0, lessonId)
    return { ...it, practice }
  })
}

// The search box (Gil): every word typed is found in the lesson's title, tags or short description.
export function matchesSearch(lesson: EditorLesson, text: string): boolean {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = [lesson.title, lesson.description || '', ...(lesson.tags || [])].join(' ').toLowerCase()
  return words.every((w) => hay.includes(w))
}

// What the editor sends to the checking service when saving.
export const sameLines = (a: EditLine[], b: EditLine[]) => JSON.stringify(a) === JSON.stringify(b)
