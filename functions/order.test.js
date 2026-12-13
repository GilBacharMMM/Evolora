// Course order and due date tests (REQ-5.8, 5.9, D-55, D-60). The rules live in the website
// (functions/shared/courseOrder.ts); Node reads TypeScript directly. Run: npm test (in this folder)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dueFor, groupLessons, isLate, lateGrade, lockedByDue, orderStatuses, requiredLessons, withoutSkipped } from './shared/courseOrder.ts'
import { moveSentence } from '../web/src/sortRules.ts'

// learning A + practice A1, A2; learning B + practice B1; learning C
const items = [
  { lessonId: 'A', practice: [{ lessonId: 'A1' }, { lessonId: 'A2' }] },
  { lessonId: 'B', practice: [{ lessonId: 'B1' }] },
  { lessonId: 'C', practice: [] },
]
const st = (order, finished, started = [], early = []) => Object.fromEntries(orderStatuses(items, order, new Set(finished), new Set(started), new Set(early)))

test('one after another: practice A locked until A is finished, B until practice A is finished', () => {
  assert.deepEqual(st('oneByOne', []), { A: 'open', A1: 'locked', A2: 'locked', B: 'locked', B1: 'locked', C: 'locked' })
  assert.deepEqual(st('oneByOne', ['A']), { A: 'done', A1: 'open', A2: 'locked', B: 'locked', B1: 'locked', C: 'locked' })
  assert.equal(st('oneByOne', ['A', 'A1', 'A2']).B, 'open')
})

test('paired: finishing A opens its practice and B; finishing B opens C even if practice A is not done', () => {
  assert.deepEqual(st('paired', ['A']), { A: 'done', A1: 'open', A2: 'open', B: 'open', B1: 'locked', C: 'locked' })
  const r = st('paired', ['A', 'B'])
  assert.equal(r.C, 'open')
  assert.equal(r.A1, 'open')
  assert.equal(r.B1, 'open')
})

test('any order: everything open', () => {
  assert.ok(Object.values(st('any', [])).every((s) => s === 'open'))
})

test('started and opened-early lessons are open in every order (REQ-5.20)', () => {
  assert.equal(st('oneByOne', [], ['B']).B, 'open')
  assert.equal(st('paired', [], [], ['C']).C, 'open')
})

test('a selection of lessons groups practice lessons under the teaching lesson before them', () => {
  const g = groupLessons([{ lessonId: 'p0', type: 'practice' }, { lessonId: 'T', type: 'teaching' }, { lessonId: 'p1', type: 'practice' }, { lessonId: 'T2', type: 'teaching' }])
  assert.deepEqual(g.map((i) => [i.lessonId, i.practice.map((p) => p.lessonId)]), [['p0', []], ['T', ['p1']], ['T2', []]])
})

test('due dates: extensions per student, late, reduce and lock (REQ-5.9)', () => {
  const rule = { due: 1000, afterDue: 'reduce', reduceBy: 10, extensions: { s2: 5000 } }
  assert.equal(dueFor(rule, 's1'), 1000)
  assert.equal(dueFor(rule, 's2'), 5000)
  assert.equal(isLate(1000, 900, 2000), false)
  assert.equal(isLate(1000, 1100, 2000), true)
  assert.equal(isLate(1000, null, 2000), true)
  assert.equal(isLate(null, null, 2000), false)
  assert.equal(lateGrade(80, rule, 1000, 1100), 70, 'finished late: 10 points off')
  assert.equal(lateGrade(5, rule, 1000, 1100), 0)
  assert.equal(lateGrade(80, rule, 1000, 900), 80, 'on time')
  assert.equal(lateGrade(80, { ...rule, afterDue: 'lock' }, 1000, 1100), 80)
  const lock = { due: 1000, afterDue: 'lock', reduceBy: 0 }
  assert.equal(lockedByDue(lock, 1000, false, 2000), true)
  assert.equal(lockedByDue(lock, 1000, true, 2000), false, 'a finished lesson can still be opened')
  assert.equal(lockedByDue(lock, 5000, false, 2000), false, 'extended')
})

test('a lesson skipped for the student\'s level is left out of the course order (REQ-4.32)', () => {
  const ids = (list) => list.map((it) => [it.lessonId, it.practice.map((p) => p.lessonId)])
  assert.deepEqual(ids(withoutSkipped(items, new Set(['B']))), [['A', ['A1', 'A2', 'B1']], ['C', []]])
  assert.deepEqual(ids(withoutSkipped(items, new Set(['A2', 'C']))), [['A', ['A1']], ['B', ['B1']]])
  assert.deepEqual(ids(withoutSkipped(items, new Set(['A']))), [['A1', []], ['A2', []], ['B', ['B1']], ['C', []]])
  assert.equal(withoutSkipped(items, new Set()), items)
  // A level 2 student goes from the lesson before a skipped one straight to the lesson after it.
  const statuses = orderStatuses(withoutSkipped(items, new Set(['B', 'B1'])), 'oneByOne', new Set(['A', 'A1', 'A2']), new Set())
  assert.equal(statuses.get('C'), 'open')
  assert.equal(statuses.has('B'), false)
})
test('moving a sentence up moves the ones in between down a line; locked sentences stay (REQ-4.34)', () => {
  const none = [false, false, false, false]
  assert.deepEqual(moveSentence(['a', 'b', 'c', 'd'], none, 3, 0), ['d', 'a', 'b', 'c'])
  assert.deepEqual(moveSentence(['a', 'b', 'c', 'd'], none, 0, 2), ['b', 'c', 'a', 'd'])
  // 'b' is locked in place 2: it doesn't move, and moving 'd' to the top passes over it.
  const fixed = [false, true, false, false]
  assert.deepEqual(moveSentence(['a', 'b', 'c', 'd'], fixed, 3, 0), ['d', 'b', 'a', 'c'])
  assert.deepEqual(moveSentence(['a', 'b', 'c', 'd'], fixed, 1, 0), ['a', 'b', 'c', 'd'])
  assert.deepEqual(moveSentence(['a', 'b', 'c', 'd'], fixed, 0, 1), ['a', 'b', 'c', 'd'])
})
test('a summary opens when its teaching lesson is finished and never holds back the next lesson (REQ-4.36, D-113)', () => {
  const items = [
    { lessonId: 'T1', practice: [{ lessonId: 'S1', type: 'summary' }, { lessonId: 'P1', type: 'practice' }] },
    { lessonId: 'T2', practice: [] },
  ]
  const none = orderStatuses(items, 'oneByOne', new Set(), new Set())
  assert.equal(none.get('S1'), 'locked')
  const afterTeaching = orderStatuses(items, 'oneByOne', new Set(['T1']), new Set())
  assert.equal(afterTeaching.get('S1'), 'open')
  assert.equal(afterTeaching.get('P1'), 'open')
  const afterPractice = orderStatuses(items, 'oneByOne', new Set(['T1', 'P1']), new Set())
  assert.equal(afterPractice.get('T2'), 'open', 'the summary not read does not hold back the next lesson')
  assert.equal(orderStatuses(items, 'paired', new Set(['T1']), new Set()).get('S1'), 'open')
  const grouped = groupLessons([{ lessonId: 'T', type: 'teaching' }, { lessonId: 'S', type: 'summary' }])
  assert.deepEqual(grouped[0].practice, [{ lessonId: 'S', type: 'summary' }])
})

test('teaching materials open when the teaching lesson is finished, last under it, and never hold back the next lesson (REQ-4.37, D-118)', () => {
  const items = [
    { lessonId: 'T1', practice: [{ lessonId: 'P1', type: 'practice' }, { lessonId: 'M1', type: 'materials' }] },
    { lessonId: 'T2', practice: [] },
  ]
  assert.equal(orderStatuses(items, 'oneByOne', new Set(), new Set()).get('M1'), 'locked')
  assert.equal(orderStatuses(items, 'oneByOne', new Set(['T1']), new Set()).get('M1'), 'open')
  assert.equal(orderStatuses(items, 'oneByOne', new Set(['T1', 'P1']), new Set()).get('T2'), 'open', 'materials not opened do not hold back the next lesson')
  const grouped = groupLessons([{ lessonId: 'T', type: 'teaching' }, { lessonId: 'P', type: 'practice' }, { lessonId: 'M', type: 'materials' }])
  assert.deepEqual(grouped[0].practice.map((p) => p.lessonId), ['P', 'M'])
})

test('level 3 lessons are optional: the next lesson opens at the same time (REQ-4.32, D-120)', () => {
  // T1 with practice P1 (level 3), then T2 (level 3) with practice P2 (level 3), then T3.
  const items = [
    { lessonId: 'T1', practice: [{ lessonId: 'P1', type: 'practice' }] },
    { lessonId: 'T2', practice: [{ lessonId: 'P2', type: 'practice' }] },
    { lessonId: 'T3', practice: [] },
  ]
  const optional = new Set(['P1', 'T2', 'P2'])
  const one = (done) => orderStatuses(items, 'oneByOne', new Set(done), new Set(), new Set(), optional)
  assert.equal(one([]).get('P1'), 'locked')
  assert.equal(one(['T1']).get('P1'), 'open', 'a level 3 practice lesson opens when the lesson before it is finished')
  assert.equal(one(['T1']).get('T2'), 'open', 'the next lesson opens at the same time')
  assert.equal(one(['T1']).get('T3'), 'open', 'a skipped level 3 teaching lesson holds nothing back')
  assert.equal(one(['T1']).get('P2'), 'locked', 'the level 3 practice of a level 3 teaching lesson waits for it')
  assert.equal(one(['T1', 'T2']).get('P2'), 'open')
  const paired = (done) => orderStatuses(items, 'paired', new Set(done), new Set(), new Set(), optional)
  assert.equal(paired(['T1']).get('T2'), 'open')
  assert.equal(paired(['T1']).get('T3'), 'open', 'in paired order too, the next teaching lesson opens with the level 3 one')
  assert.equal(paired(['T1']).get('P2'), 'locked')
  // A required practice lesson under a level 3 teaching lesson opens with it, so nothing is held back.
  const mixed = [{ lessonId: 'T1', practice: [] }, { lessonId: 'T2', practice: [{ lessonId: 'R2', type: 'practice' }] }, { lessonId: 'T3', practice: [] }]
  const m1 = orderStatuses(mixed, 'oneByOne', new Set(['T1']), new Set(), new Set(), new Set(['T2']))
  assert.equal(m1.get('R2'), 'open')
  assert.equal(m1.get('T3'), 'locked', 'the required practice lesson still comes before the next one')
  assert.equal(orderStatuses(mixed, 'paired', new Set(['T1']), new Set(), new Set(), new Set(['T2'])).get('R2'), 'open')
  // Without optional lessons nothing changes.
  assert.deepEqual(Object.fromEntries(orderStatuses(items, 'oneByOne', new Set(['T1']), new Set())), { T1: 'done', P1: 'open', T2: 'locked', P2: 'locked', T3: 'locked' })
  assert.deepEqual(requiredLessons(items, optional), ['T1', 'T3'])
  assert.deepEqual(requiredLessons([{ lessonId: 'A', practice: [{ lessonId: 'S', type: 'summary' }, { lessonId: 'B', type: 'practice' }] }]), ['A', 'B'])
})

// Optional lines of a course (REQ-5.38, D-131).
test('an optional line is open from the start, with everything under it, and holds nothing back', async () => {
  const { optionalLineLessons } = await import('./shared/courseOrder.ts')
  const course = [
    { lessonId: 'A', practice: [{ lessonId: 'A1' }] },
    { lessonId: 'B', practice: [{ lessonId: 'Bs', type: 'summary' }, { lessonId: 'B1' }, { lessonId: 'Bm', type: 'materials' }], optional: true },
    { lessonId: 'C', practice: [] },
  ]
  const free = optionalLineLessons(course)
  assert.deepEqual([...free], ['B', 'Bs', 'B1', 'Bm'])
  for (const order of ['oneByOne', 'paired']) {
    const s = Object.fromEntries(orderStatuses(course, order, new Set(), new Set(), new Set(), new Set(), free))
    assert.equal(s.B, 'open', order)
    assert.equal(s.Bs, 'open', order)
    assert.equal(s.B1, 'open', order)
    assert.equal(s.Bm, 'open', order)
    assert.equal(s.C, 'locked', order)
  }
  // One after another: C opens when A1 is finished, B not needed.
  const s1 = Object.fromEntries(orderStatuses(course, 'oneByOne', new Set(['A', 'A1']), new Set(), new Set(), new Set(), free))
  assert.equal(s1.C, 'open')
  // Paired: C opens when A is finished.
  const s2 = Object.fromEntries(orderStatuses(course, 'paired', new Set(['A']), new Set(), new Set(), new Set(), free))
  assert.equal(s2.C, 'open')
  // Not required for the course.
  assert.deepEqual(requiredLessons(course, free), ['A', 'A1', 'C'])
})

test('the teacher\'s choice of optional lines replaces the course\'s own', async () => {
  const web = await import('./shared/courseOrder.ts')
  const server = await import('./courses.js')
  const course = [
    { lessonId: 'A', practice: [{ lessonId: 'A1' }], optional: true },
    { lessonId: 'E', practice: [] },
  ]
  for (const f of [web.optionalLineLessons, server.optionalLineLessons]) {
    assert.deepEqual([...f(course)], ['A', 'A1'])
    assert.deepEqual([...f(course, null)], ['A', 'A1'])
    assert.deepEqual([...f(course, [])], [])
    assert.deepEqual([...f(course, ['E'])], ['E'])
  }
})
