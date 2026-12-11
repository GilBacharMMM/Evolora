// The class dashboard and grade table rules (REQ-5.10, 5.11, 5.24, system-design 2.7), kept apart
// from the cloud plumbing so they can be tested, and kept in one place so they can be changed after
// trying them (REQ-5.10).

// How far behind (or ahead of) the middle of the class a student must be, in lessons, to show
// orange (or a star). "More than 1 lesson" (REQ-5.10).
export const BEHIND_BY = 1

export function median(numbers) {
  if (!numbers.length) return 0
  const s = [...numbers].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// A lesson's grade for the teacher (REQ-5.11): 'notDone' (counts as 0), 'pending' (open answers
// wait for the teacher; left out of averages), or a percentage.
// A summary lesson (REQ-4.36, D-113) is only 'summaryDone' or 'summaryNotDone', never counted.
export function lessonCell(progress, lessonType = null) {
  if (lessonType === 'summary' || lessonType === 'materials') return { kind: progress?.finished ? 'summaryDone' : 'summaryNotDone', percent: null }
  if (!progress || !progress.finished) return { kind: 'notDone', percent: 0 }
  const g = effectiveGrade(progress) || {}
  if (g.pending) return { kind: 'pending', percent: null }
  if (g.percent == null) return { kind: 'doneNoGrade', percent: null } // a lesson without questions
  return { kind: 'grade', percent: g.percent }
}

// Average over the lessons given to the student: not done counts as 0; pending (and lessons
// without questions) are left out.
export function averageGrade(cells) {
  // An optional line's grade never counts (REQ-5.38, D-131).
  const counted = cells.filter((c) => c.percent != null && !c.noAverage)
  if (!counted.length) return null
  return Math.round(counted.reduce((s, c) => s + c.percent, 0) / counted.length)
}

// Where a student is in a course (REQ-5.24): how many lessons are finished, the lesson they are on
// (the first one not finished), and whether they have started it.
export function coursePosition(order, progressOf) {
  const done = order.filter((id) => progressOf(id)?.finished).length
  const current = order.find((id) => !progressOf(id)?.finished) || null
  return { done, current, working: current ? !!progressOf(current) : false }
}

// The status colour and word (REQ-5.10): red (open red flag), orange (more than BEHIND_BY lessons
// behind the middle of the class in a course), yellow (an assignment past its due date and
// unfinished: due dates come with REQ-5.9, so never yet), green otherwise. The most serious wins.
// A star marks a student more than BEHIND_BY lessons ahead of the middle in some course.
// `courses` is a list of { mine, middle } lesson counts, one per course given to the student.
export function studentStatus({ openFlags, courses, pastDue = false }) {
  const behind = courses.some((c) => c.middle - c.mine > BEHIND_BY)
  const ahead = courses.some((c) => c.mine - c.middle > BEHIND_BY)
  const status = openFlags > 0 ? 'red' : behind ? 'orange' : pastDue ? 'yellow' : 'green'
  return { status, star: ahead }
}

// Open answers waiting for the teacher in a student's lesson work.
export function waitingAnswers(progress) {
  return Object.entries(progress?.questions || {})
    .filter(([, st]) => st && st.result === 'pending' && !st.graded)
    .map(([id]) => id)
}

// Makes a CSV file (REQ-5.11) that spreadsheet programs open correctly, Hebrew and Arabic included:
// a byte-order mark first, and every value quoted when it needs to be.
export function toCsv(rows) {
  const cell = (v) => {
    const s = v == null ? '' : String(v)
    return /[",\r\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"` : s
  }
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

// Whether students see the grade of a lesson in an assignment (REQ-5.22, D-59).
// grades: 'usual' (teaching hidden; practice and exams shown), 'show' or 'hide'.
export function gradesShown(grades, lessonType) {
  if (grades === 'show') return true
  if (grades === 'hide') return false
  return lessonType !== 'teaching'
}

// The student's own work without marks and grades, for a lesson whose grades are hidden (D-106).
// Right and wrong, hints, solutions and the teacher's comments stay.
export function withoutGrades(p) {
  const clean = (st) => {
    if (!st || typeof st !== 'object') return st
    const { score, ...rest } = st
    if (rest.checkAgain && typeof rest.checkAgain === 'object') {
      const { score: s2, ...ca } = rest.checkAgain
      rest.checkAgain = ca
    }
    return rest
  }
  const cleanAll = (qs) => (qs ? Object.fromEntries(Object.entries(qs).map(([k, v]) => [k, clean(v)])) : qs)
  const { grade, keptGrade, ...out } = p
  out.questions = cleanAll(out.questions)
  if (out.history) out.history = Object.fromEntries(Object.entries(out.history).map(([k, list]) => [k, (list || []).map(clean)]))
  if (Array.isArray(out.redos)) out.redos = out.redos.map(({ grade: g, ...r }) => ({ ...r, questions: cleanAll(r.questions) }))
  return out
}

// The "not yet mastered" list (REQ-5.25, D-59): level 1 questions that ended wrong, whose
// check-again question wasn't answered correctly, and whose red flag (if any) isn't cleared.
// `questions`: [{ id, level }], `states`: the student's question states, `flags`: their flags
// for this lesson ({ questionId, open }).
export function notMastered(questions, states, flags) {
  return questions.filter((q) => {
    if (q.level !== 1) return false
    const st = states[q.id]
    if (!st || st.result !== 'wrong') return false
    if (st.checkAgain && (st.checkAgain.result === 'correct1' || st.checkAgain.result === 'correct2')) return false
    const qFlags = flags.filter((f) => f.questionId === q.id)
    return !(qFlags.length && qFlags.every((f) => !f.open))
  })
}

// Due dates (REQ-5.9, D-60). The same rules as web/src/courseOrder.ts, which is tested in order.test.js.
export function dueFor(rule, uid) {
  return rule.extensions?.[uid] ?? rule.due ?? null
}

export function lateGrade(percent, rule, due, finishedAt) {
  if (percent == null || rule.afterDue !== 'reduce' || !due || !finishedAt || finishedAt <= due) return percent
  return Math.max(0, percent - (rule.reduceBy || 0))
}

// Level suggestions (REQ-5.18, D-98). Always one level up or down, never by itself, with the reasons.
//  - grades: the average of the last 4 graded lessons is in the top or bottom 10% of the students
//    who have 4 graded lessons in the class;
//  - pace: 2 or more lessons ahead of or behind the class average in a course (not archived);
//  - red flags: the 10% of the class with the most red flags in the last 4 weeks (down only).
// Reasons that disagree give no suggestion but `mixed` (the caller raises a red flag).
// `students`: [{ id, level, graded: [{ percent, finishedAt }], done: { courseId: n }, flags: n }]
// `courses`: [{ courseId, average }] (the class average of finished lessons, archived courses left out).
// Returns { [id]: { level, reasons } | { mixed: reasons } }; a reason is
// { why: 'gradesTop'|'gradesBottom'|'ahead'|'behind'|'flags', average?, courseId?, by?, count? }.
export const SUGGEST_LAST_LESSONS = 4
export const SUGGEST_AHEAD_BY = 2
export const SUGGEST_FLAGS_WINDOW_MS = 28 * 24 * 3600 * 1000

const tenthOf = (n) => Math.max(1, Math.round(n * 0.1))

export function levelSuggestions(students, courses) {
  const reasons = Object.fromEntries(students.map((s) => [s.id, []]))
  const lastAverage = (s) => {
    const graded = s.graded.filter((g) => g.percent != null).sort((x, y) => (y.finishedAt || 0) - (x.finishedAt || 0)).slice(0, SUGGEST_LAST_LESSONS)
    return graded.length < SUGGEST_LAST_LESSONS ? null : Math.round(graded.reduce((a, g) => a + g.percent, 0) / graded.length)
  }
  const averages = Object.fromEntries(students.map((s) => [s.id, lastAverage(s)]))

  // Grades.
  const ranked = students.filter((s) => averages[s.id] != null).sort((x, y) => averages[x.id] - averages[y.id])
  if (ranked.length) {
    const tenth = tenthOf(ranked.length)
    const bottom = ranked.slice(0, tenth)
    const top = ranked.slice(-tenth).filter((s) => !bottom.includes(s))
    for (const s of bottom) reasons[s.id].push({ why: 'gradesBottom', average: averages[s.id] })
    for (const s of top) reasons[s.id].push({ why: 'gradesTop', average: averages[s.id] })
  }

  // Pace in each course.
  for (const c of courses) {
    if (c.average == null) continue
    for (const s of students) {
      const done = s.done?.[c.courseId]
      if (done == null) continue
      const by = Math.round((done - c.average) * 10) / 10
      if (by >= SUGGEST_AHEAD_BY) reasons[s.id].push({ why: 'ahead', courseId: c.courseId, by })
      else if (by <= -SUGGEST_AHEAD_BY) reasons[s.id].push({ why: 'behind', courseId: c.courseId, by: -by })
    }
  }

  // Red flags: ties go to the lower grade average first (no average counts as lowest).
  const flagged = students
    .filter((s) => (s.flags || 0) > 0)
    .sort((x, y) => y.flags - x.flags || (averages[x.id] ?? -1) - (averages[y.id] ?? -1))
    .slice(0, tenthOf(students.length))
  for (const s of flagged) reasons[s.id].push({ why: 'flags', count: s.flags })

  const out = {}
  for (const s of students) {
    const r = reasons[s.id]
    if (!r.length) continue
    const up = r.some((x) => x.why === 'gradesTop' || x.why === 'ahead')
    const down = r.some((x) => x.why === 'gradesBottom' || x.why === 'behind' || x.why === 'flags')
    if (up && down) out[s.id] = { mixed: r }
    else {
      const level = (s.level || 2) + (up ? 1 : -1)
      if (level >= 1 && level <= 3) out[s.id] = { level, reasons: r }
    }
  }
  return out
}

// The grade that counts for a lesson (REQ-6.5): while a redo is going on, or when redos don't count,
// the kept grade (the one before the redo); otherwise the latest.
export function effectiveGrade(progress) {
  if (!progress) return null
  if (progress.keptGrade) return progress.keptGrade
  if (progress.redo?.active) return progress.redos?.[progress.redos.length - 1]?.grade || progress.grade || null
  return progress.grade || null
}

// How many times a student's answers were sent back for corrections (REQ-5.34, D-73, D-75):
// the total in each course, and the courses where it reached the class's warning number.
export const SENT_BACK_DEFAULT = 10

export function sentBackLimit(classData) {
  const n = classData?.sentBackWarnAt
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : SENT_BACK_DEFAULT
}

export function sentBackTotals(courses, countFor, limit) {
  const totals = {}
  const warnings = []
  for (const c of courses) {
    totals[c.courseId] = c.order.reduce((n, l) => n + (countFor(l) || 0), 0)
    if (totals[c.courseId] >= limit) warnings.push(c.courseId)
  }
  return { totals, warnings }
}
