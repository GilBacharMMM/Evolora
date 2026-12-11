// Dashboard and grade table tests (REQ-5.10, 5.11, 5.24, 5.12). Run: npm test (in this folder)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { averageGrade, coursePosition, lessonCell, median, studentStatus, toCsv, waitingAnswers } from './dashboard.js'
import { gradeOpen, lessonGrade } from './check.js'

test('status: red beats orange beats yellow; green otherwise', () => {
  assert.equal(studentStatus({ openFlags: 1, courses: [{ mine: 0, middle: 4 }], pastDue: true }).status, 'red')
  assert.equal(studentStatus({ openFlags: 0, courses: [{ mine: 0, middle: 4 }], pastDue: true }).status, 'orange')
  assert.equal(studentStatus({ openFlags: 0, courses: [{ mine: 3, middle: 4 }], pastDue: true }).status, 'yellow')
  assert.equal(studentStatus({ openFlags: 0, courses: [{ mine: 3, middle: 4 }] }).status, 'green')
})

test('exactly 1 lesson behind is not orange; more than 1 is', () => {
  assert.equal(studentStatus({ openFlags: 0, courses: [{ mine: 2, middle: 3 }] }).status, 'green')
  assert.equal(studentStatus({ openFlags: 0, courses: [{ mine: 1, middle: 3 }] }).status, 'orange')
  assert.equal(studentStatus({ openFlags: 0, courses: [{ mine: 1, middle: 2.5 }] }).status, 'orange')
})

test('a star for a student ahead of the class', () => {
  assert.equal(studentStatus({ openFlags: 0, courses: [{ mine: 5, middle: 2 }] }).star, true)
  assert.equal(studentStatus({ openFlags: 0, courses: [{ mine: 3, middle: 2 }] }).star, false)
  assert.equal(studentStatus({ openFlags: 1, courses: [{ mine: 5, middle: 2 }] }).star, true, 'red and a star together')
})

test('median of the class', () => {
  assert.equal(median([]), 0)
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([1, 2, 3, 10]), 2.5)
})

test('grade table cells: not done is 0, pending is left out of averages', () => {
  const notDone = lessonCell({ grade: { percent: 90, pending: false } })
  const pending = lessonCell({ finished: true, grade: { percent: 50, pending: true } })
  const done = lessonCell({ finished: true, grade: { percent: 80, pending: false } })
  const reading = lessonCell({ finished: true, grade: { percent: null, pending: false } })
  assert.deepEqual(notDone, { kind: 'notDone', percent: 0 })
  assert.equal(pending.kind, 'pending')
  assert.equal(done.percent, 80)
  assert.equal(averageGrade([notDone, pending, done, reading]), 40)
  assert.equal(averageGrade([pending]), null)
})

test('progress map: finished count and current lesson', () => {
  const p = { a: { finished: true }, b: { questions: {} } }
  assert.deepEqual(coursePosition(['a', 'b', 'c'], (id) => p[id]), { done: 1, current: 'b', working: true })
  assert.deepEqual(coursePosition(['a'], (id) => p[id]), { done: 1, current: null, working: false })
  assert.deepEqual(coursePosition(['c', 'a'], (id) => p[id]), { done: 1, current: 'c', working: false })
})

test('grading an open answer ends "pending" and sets its share of the marks', () => {
  const open = { attempts: ['text'], result: 'pending', score: null }
  const auto = { attempts: [['c1']], result: 'correct1', score: 1 }
  assert.equal(lessonGrade({ a: auto, b: open }).pending, true)
  const half = gradeOpen(open, 0.5, '  Good start ')
  assert.equal(half.state.score, 0.5)
  assert.equal(half.state.teacherComment, 'Good start')
  const g = lessonGrade({ a: auto, b: half.state })
  assert.equal(g.pending, false)
  assert.equal(g.percent, 75)
  assert.equal(gradeOpen(half.state, 1, '').state.teacherComment, undefined, 'regrading replaces the comment')
  assert.equal(gradeOpen(auto, 1).invalid, true, 'only open answers are graded by hand')
  assert.equal(gradeOpen(open, 1.5).invalid, true)
  assert.equal(gradeOpen(open, -0.1).invalid, true)
  assert.deepEqual(waitingAnswers({ questions: { a: auto, b: open, c: half.state } }), ['b'])
})

test('CSV opens in spreadsheet programs, with Hebrew and commas', () => {
  const csv = toCsv([['Student', 'שיעור, 1'], ['Dana "D"', 80], ['=cmd', null]])
  assert.ok(csv.startsWith('﻿'))
  assert.equal(csv, '﻿Student,"שיעור, 1"\r\n"Dana ""D""",80\r\n"\'=cmd",\r\n')
})

test('teacher changes any score (REQ-5.15): automatic answers are marked changed', async () => {
  const { teacherScore } = await import('./check.js')
  const auto = { attempts: [['c2'], ['c2']], result: 'wrong', score: 0 }
  const r = teacherScore(auto, 1)
  assert.equal(r.state.score, 1)
  assert.equal(r.state.changedByTeacher, true)
  assert.equal(r.state.result, 'wrong', 'what happened stays')
  assert.equal(lessonGrade({ a: r.state, b: { result: 'correct2', score: 0.5 } }).percent, 75)
  assert.equal(teacherScore(undefined, 1).invalid, true, 'an unanswered question cannot be scored')
  const open = teacherScore({ attempts: ['x'], result: 'pending', score: null }, 0, 'See me')
  assert.equal(open.state.graded, true)
  assert.equal(open.state.teacherComment, 'See me')
})

test('send back for corrections (REQ-5.14): answers move to history, topic counts go down', async () => {
  const { sendBackForCorrections } = await import('./check.js')
  const progress = {
    questions: { a: { result: 'correct1', score: 1 }, b: { result: 'wrong', score: 0, checkAgain: { result: 'correct2' } }, c: { result: 'pending' } },
    topics: { 1: { correct: 3 } },
    history: { a: [{ result: 'wrong' }] },
  }
  const r = sendBackForCorrections(progress, ['a', 'b', 'zzz'], () => 1)
  assert.deepEqual(r.sent, ['a', 'b'])
  assert.deepEqual(Object.keys(r.questions), ['c'])
  assert.equal(r.topics[1].correct, 1)
  assert.equal(r.history.a.length, 2)
  assert.equal(progress.questions.a.result, 'correct1', 'the original is not changed')
})

test('grades shown by lesson type, or all, or none (REQ-5.22)', async () => {
  const { gradesShown } = await import('./dashboard.js')
  assert.equal(gradesShown('usual', 'teaching'), false)
  assert.equal(gradesShown('usual', 'practice'), true)
  assert.equal(gradesShown('usual', 'exam'), true)
  assert.equal(gradesShown(undefined, 'practice'), true)
  assert.equal(gradesShown('show', 'teaching'), true)
  assert.equal(gradesShown('hide', 'practice'), false)
})

test('hidden grades (D-106): marks and grades are left out, the rest stays', async () => {
  const { withoutGrades } = await import('./dashboard.js')
  const p = {
    finished: true,
    grade: { percent: 80 },
    keptGrade: { percent: 90 },
    questions: { a: { result: 'correct2', score: 0.5, hint: 'h', checkAgain: { result: 'wrong', score: 0 } }, b: { result: 'pending', teacherComment: 'good' } },
    history: { a: [{ result: 'wrong', score: 0, markup: 'm' }] },
    redos: [{ grade: { percent: 70 }, questions: { a: { result: 'correct1', score: 1 } } }],
  }
  const out = withoutGrades(p)
  assert.equal(out.finished, true)
  assert.equal(out.grade, undefined)
  assert.equal(out.keptGrade, undefined)
  assert.deepEqual(out.questions.a, { result: 'correct2', hint: 'h', checkAgain: { result: 'wrong' } })
  assert.equal(out.questions.b.teacherComment, 'good')
  assert.deepEqual(out.history.a[0], { result: 'wrong', markup: 'm' })
  assert.deepEqual(out.redos[0], { questions: { a: { result: 'correct1' } } })
  assert.equal(JSON.stringify(out).includes('score'), false)
  assert.equal(p.questions.a.score, 0.5, 'the original is not changed')
})

test('not yet mastered (REQ-5.25): level 1, wrong, until the flag is cleared', async () => {
  const { notMastered } = await import('./dashboard.js')
  const qs = [{ id: 'a', level: 1 }, { id: 'b', level: 2 }, { id: 'c', level: 1 }, { id: 'd', level: 1 }]
  const states = { a: { result: 'wrong', checkAgain: { result: 'wrong' } }, b: { result: 'wrong' }, c: { result: 'correct2' }, d: { result: 'wrong', checkAgain: { result: 'correct1' } } }
  assert.deepEqual(notMastered(qs, states, [{ questionId: 'a', open: true }]).map((q) => q.id), ['a'])
  assert.deepEqual(notMastered(qs, states, [{ questionId: 'a', open: false }]).map((q) => q.id), [])
  assert.deepEqual(notMastered(qs, states, []).map((q) => q.id), ['a'])
})

test('server due-date rules match the website ones (REQ-5.9)', async () => {
  const server = await import('./dashboard.js')
  const web = await import('../web/src/courseOrder.ts')
  const rule = { due: 1000, afterDue: 'reduce', reduceBy: 10, extensions: { s2: 5000 } }
  for (const uid of ['s1', 's2']) assert.equal(server.dueFor(rule, uid), web.dueFor(rule, uid))
  for (const [p, f] of [[80, 900], [80, 1100], [null, 1100], [5, 2000]]) assert.equal(server.lateGrade(p, rule, 1000, f), web.lateGrade(p, rule, 1000, f))
})

test('level suggestions (REQ-5.18, D-98): one level, with reasons; mixed reasons give no suggestion', async () => {
  const { levelSuggestions } = await import('./dashboard.js')
  const lessons = (p, n = 4) => Array.from({ length: n }, (_, i) => ({ percent: p, finishedAt: 1000 + i }))
  const make = () => Array.from({ length: 20 }, (_, i) => ({ id: `s${i}`, level: 2, graded: lessons(40 + i * 3), done: { c: 3 }, flags: 0 }))
  const courses = [{ courseId: 'c', average: 3 }]
  let students = make()
  let out = levelSuggestions(students, courses)
  assert.deepEqual(Object.keys(out).sort(), ['s0', 's1', 's18', 's19'], '10% of 20 is 2 at each end')
  assert.equal(out.s0.level, 1)
  assert.equal(out.s19.level, 3)
  assert.deepEqual(out.s19.reasons, [{ why: 'gradesTop', average: 97 }])

  students[19].level = 3
  assert.equal(levelSuggestions(students, courses).s19, undefined, 'never above level 3')

  students = make()
  students[19].graded = [...lessons(60, 4), { percent: 100, finishedAt: 1 }]
  assert.equal(levelSuggestions(students, courses).s19, undefined, 'only the last 4 lessons count, not an older one')

  students = make()
  students[5].graded = lessons(90, 3)
  students[5].done = { c: 5 }
  out = levelSuggestions(students, courses)
  assert.deepEqual(out.s5, { level: 3, reasons: [{ why: 'ahead', courseId: 'c', by: 2 }] }, '2 lessons ahead, with too few lessons for grades')

  students = make()
  students[7].flags = 3
  students[8].flags = 1
  students[9].flags = 1
  out = levelSuggestions(students, courses)
  assert.equal(out.s7.level, 1)
  assert.equal(out.s8.level, 1, 'tie: the lower grade average first')
  assert.equal(out.s9, undefined)

  students = make()
  students[19].done = { c: 1 }
  out = levelSuggestions(students, courses)
  assert.deepEqual(out.s19, { mixed: [{ why: 'gradesTop', average: 97 }, { why: 'behind', courseId: 'c', by: 2 }] })
})

test('redo (REQ-6.5): the grade that counts', async () => {
  const { effectiveGrade, lessonCell } = await import('./dashboard.js')
  const g = (p) => ({ percent: p, pending: false })
  // Redo counts: during the redo, the earlier grade; after it, the redo's grade, even if lower.
  assert.equal(effectiveGrade({ finished: true, grade: g(0), redo: { active: true, counts: true }, redos: [{ grade: g(70) }] }).percent, 70)
  assert.equal(effectiveGrade({ finished: true, grade: g(90), redo: { active: false, counts: true }, redos: [{ grade: g(70) }] }).percent, 90)
  assert.equal(effectiveGrade({ finished: true, grade: g(50), redo: { active: false, counts: true }, redos: [{ grade: g(70) }] }).percent, 50)
  // Redo doesn't count: the kept grade stays.
  assert.equal(lessonCell({ finished: true, grade: g(95), keptGrade: g(70), redo: { active: false, counts: false } }).percent, 70)
})

test('sent-back count (REQ-5.34): totals per course and the warning at the class number', async () => {
  const { sentBackLimit, sentBackTotals } = await import('./dashboard.js')
  assert.equal(sentBackLimit({}), 10)
  assert.equal(sentBackLimit({ sentBackWarnAt: 3 }), 3)
  assert.equal(sentBackLimit({ sentBackWarnAt: 0 }), 10)
  const courses = [{ courseId: 'a', order: ['l1', 'l2'] }, { courseId: 'b', order: ['l3'] }]
  const counts = { l1: 2, l2: 1, l3: 0 }
  const r = sentBackTotals(courses, (l) => counts[l], 10)
  assert.deepEqual(r.totals, { a: 3, b: 0 })
  assert.deepEqual(r.warnings, [])
  assert.deepEqual(sentBackTotals(courses, (l) => counts[l], 3).warnings, ['a'])
  assert.deepEqual(sentBackTotals(courses, (l) => ({ l1: 9, l2: 1 })[l], 10).warnings, ['a'])
  assert.deepEqual(sentBackTotals(courses, (l) => ({ l1: 8, l2: 1 })[l], 10).warnings, [])
})

test('a summary lesson is only done or not done, and never counts in the average (REQ-4.36, D-113)', () => {
  assert.deepEqual(lessonCell(null, 'summary'), { kind: 'summaryNotDone', percent: null })
  assert.deepEqual(lessonCell({ finished: false }, 'summary'), { kind: 'summaryNotDone', percent: null })
  assert.deepEqual(lessonCell({ finished: true }, 'summary'), { kind: 'summaryDone', percent: null })
  assert.equal(averageGrade([lessonCell(null, 'summary'), { kind: 'grade', percent: 80 }]), 80)
})

test('teaching materials are only done or not done, and never count in the average (REQ-4.37, D-118)', () => {
  assert.deepEqual(lessonCell(null, 'materials'), { kind: 'summaryNotDone', percent: null })
  assert.deepEqual(lessonCell({ finished: true }, 'materials'), { kind: 'summaryDone', percent: null })
  assert.equal(averageGrade([lessonCell(null, 'materials'), { kind: 'grade', percent: 70 }]), 70)
})

test('an optional line\'s grade is not in the average (REQ-5.38, D-131)', async () => {
  const { averageGrade } = await import('./dashboard.js')
  assert.equal(averageGrade([{ percent: 80 }, { percent: 100, noAverage: true }]), 80)
  assert.equal(averageGrade([{ percent: 100, noAverage: true }]), null)
})
