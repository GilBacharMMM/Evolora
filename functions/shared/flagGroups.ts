// Red flags by importance (REQ-5.42, D-147), the same for the checking service and the website.
// Open red flags become lines: one per student and lesson, and one "hard question" card when 3 or
// more students have a red flag for the same question. Leaving the lesson gives no red flag (REQ-5.33):
// older "away a lot" flags are left out.

export interface FlagLike {
  id: string
  uid: string
  studentName: string
  lessonId: string | null
  lessonTitle: string | null
  questionId: string | null
  kind: string
  createdAt: number | null
}

// Red flags about one question of a lesson.
export const QUESTION_FLAG_KINDS = new Set(['checkAgainWrong', 'examWrong', 'dragWrong', 'blanksWrong', 'matchWrong', 'sortWrong'])
export const HARD_QUESTION_STUDENTS = 3

export interface HardQuestion<F> {
  type: 'question'
  key: string
  lessonId: string
  lessonTitle: string | null
  questionId: string
  flags: F[]
  students: number
  at: number
}
export interface StudentLine<F> {
  type: 'student'
  key: string
  uid: string
  studentName: string
  lessonId: string | null
  lessonTitle: string | null
  flags: F[]
  weight: number
  at: number
}
export type FlagGroup<F> = HardQuestion<F> | StudentLine<F>

// A question still wrong after its check-again question, or a wrong level 1 exam question, counts 2.
export const flagWeight = (kind: string) => (kind === 'checkAgainWrong' || kind === 'examWrong' ? 2 : 1)

// Whether a flag is still shown and counted at all.
export const shownFlag = (f: { kind: string }) => f.kind !== 'awayALot'

const latest = (flags: FlagLike[]) => Math.max(0, ...flags.map((f) => f.createdAt ?? 0))

/** Open red flags as lines and cards, most important first. With `cards: false`, no hard-question cards (one student's flags). */
export function groupFlags<F extends FlagLike>(open: F[], { cards = true } = {}): FlagGroup<F>[] {
  const flags = open.filter(shownFlag)
  const byQuestion = new Map<string, F[]>()
  for (const f of flags) {
    if (!f.lessonId || !f.questionId || !QUESTION_FLAG_KINDS.has(f.kind)) continue
    const k = `${f.lessonId} ${f.questionId}`
    byQuestion.set(k, [...(byQuestion.get(k) || []), f])
  }
  const hard: HardQuestion<F>[] = []
  const inCard = new Set<string>()
  if (cards) {
    for (const [k, list] of byQuestion) {
      const students = new Set(list.map((f) => f.uid)).size
      if (students < HARD_QUESTION_STUDENTS) continue
      hard.push({ type: 'question', key: `q ${k}`, lessonId: list[0].lessonId!, lessonTitle: list[0].lessonTitle, questionId: list[0].questionId!, flags: list, students, at: latest(list) })
      for (const f of list) inCard.add(f.id)
    }
  }
  const lines = new Map<string, F[]>()
  for (const f of flags) {
    if (inCard.has(f.id)) continue
    // A flag about no lesson (a "mixed level" flag, D-98) is a line of its own.
    const k = f.lessonId ? `${f.uid} ${f.lessonId}` : `${f.uid} - ${f.id}`
    lines.set(k, [...(lines.get(k) || []), f])
  }
  const students: StudentLine<F>[] = [...lines].map(([k, list]) => ({
    type: 'student',
    key: `s ${k}`,
    uid: list[0].uid,
    studentName: list[0].studentName,
    lessonId: list[0].lessonId,
    lessonTitle: list[0].lessonTitle,
    flags: [...list].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
    weight: list.reduce((n, f) => n + flagWeight(f.kind), 0),
    at: latest(list),
  }))
  hard.sort((a, b) => b.students - a.students || b.at - a.at)
  students.sort((a, b) => b.weight - a.weight || b.at - a.at)
  return [...hard, ...students]
}
