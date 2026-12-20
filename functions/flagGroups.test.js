import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupFlags } from './shared/flagGroups.ts'

let n = 0
const flag = (uid, lessonId, questionId, kind = 'matchWrong', createdAt = 1000) => ({ id: `f${++n}`, uid, studentName: uid, lessonId, lessonTitle: lessonId, questionId, kind, createdAt })

test('one line per student and lesson (REQ-5.42)', () => {
  const g = groupFlags([flag('a', 'L1', 'q1'), flag('a', 'L1', 'q2'), flag('a', 'L2', 'q1')])
  assert.equal(g.length, 2)
  assert.equal(g.find((x) => x.lessonId === 'L1').flags.length, 2)
})

test('3 students on one question make a hard-question card, first, and leave their lines', () => {
  const g = groupFlags([flag('a', 'L1', 'q1', 'checkAgainWrong'), flag('b', 'L1', 'q1'), flag('c', 'L1', 'q1'), flag('c', 'L1', 'q2'), flag('d', 'L2', 'q9', 'checkAgainWrong')])
  assert.equal(g[0].type, 'question')
  assert.equal(g[0].students, 3)
  assert.equal(g[0].flags.length, 3)
  // c keeps a line for q2 only; a and b have no line left.
  assert.deepEqual(g.filter((x) => x.type === 'student').map((x) => x.uid).sort(), ['c', 'd'])
})

test('2 students on one question: no card', () => {
  const g = groupFlags([flag('a', 'L1', 'q1'), flag('b', 'L1', 'q1')])
  assert.ok(g.every((x) => x.type === 'student'))
})

test('a check-again question counts 2 and comes before a single failed matching question', () => {
  const g = groupFlags([flag('a', 'L1', 'q1', 'matchWrong', 5000), flag('b', 'L1', 'q2', 'checkAgainWrong', 1000)])
  assert.deepEqual(g.map((x) => x.uid), ['b', 'a'])
})

test('equal weights: newest first', () => {
  const g = groupFlags([flag('a', 'L1', 'q1', 'matchWrong', 1000), flag('b', 'L1', 'q2', 'sortWrong', 9000)])
  assert.deepEqual(g.map((x) => x.uid), ['b', 'a'])
})

test('no red flag for leaving the lesson: old "away a lot" flags are left out (REQ-5.33)', () => {
  assert.deepEqual(groupFlags([flag('a', 'L1', null, 'awayALot')]), [])
})

test('a mixed level flag, about no lesson, is a line of its own', () => {
  const g = groupFlags([flag('a', null, null, 'levelMixed'), flag('a', null, null, 'levelMixed')])
  assert.equal(g.length, 2)
})

test('cards: false keeps one student\'s flags in lines', () => {
  const g = groupFlags([flag('a', 'L1', 'q1'), flag('b', 'L1', 'q1'), flag('c', 'L1', 'q1')], { cards: false })
  assert.equal(g.length, 3)
})
