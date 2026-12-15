import { test } from 'node:test'
import assert from 'node:assert/strict'
import { START_LEVEL, studentLevelOf, givenByName, isOptionalLevel, lessonLevelOf, level3DueFlags, notForLevel, optionalCell, orderWithout, questionLevel } from './levels.js'

test('a lesson with no level written is level 1 (REQ-4.32, D-109)', () => {
  assert.equal(lessonLevelOf(undefined), 1)
  assert.equal(lessonLevelOf({}), 1)
  assert.equal(lessonLevelOf({ level: 7 }), 1)
  assert.equal(lessonLevelOf({ level: 2 }), 2)
  assert.equal(lessonLevelOf({ level: 3 }), 3)
})

test('a lesson above the student\'s level is skipped, unless given by name or started (REQ-4.32)', () => {
  const base = { lessonLevel: 2, studentLevel: 1, byName: false, started: false }
  assert.equal(notForLevel(base), true)
  assert.equal(notForLevel({ ...base, studentLevel: 2 }), false)
  assert.equal(notForLevel({ ...base, studentLevel: 3 }), false)
  assert.equal(notForLevel({ ...base, byName: true }), false)
  assert.equal(notForLevel({ ...base, started: true }), false)
  assert.equal(notForLevel({ ...base, lessonLevel: 1 }), false)
  assert.equal(notForLevel({ lessonLevel: 3, studentLevel: 2, byName: false, started: false }), true)
})

test('only single lessons given to chosen students count as given by name (D-109)', () => {
  const byName = { kind: 'lessons', everyone: false, studentIds: ['s1'], lessonIds: ['L'] }
  assert.equal(givenByName([byName], 's1', 'L'), true)
  assert.equal(givenByName([byName], 's2', 'L'), false)
  assert.equal(givenByName([byName], 's1', 'M'), false)
  assert.equal(givenByName([{ ...byName, everyone: true, studentIds: [] }], 's1', 'L'), false)
  assert.equal(givenByName([{ ...byName, kind: 'course' }], 's1', 'L'), false)
})

test('inside a harder lesson given by name, questions follow the lesson\'s level (REQ-6.10)', () => {
  assert.equal(questionLevel(1, 2), 2)
  assert.equal(questionLevel(3, 2), 3)
  assert.equal(questionLevel(2, 1), 2)
  assert.equal(questionLevel(2, undefined), 2)
})

test('a course goes on as if a skipped lesson weren\'t there (REQ-5.8)', () => {
  assert.deepEqual(orderWithout(['a', 'b', 'c'], new Set(['b'])), ['a', 'c'])
  assert.deepEqual(orderWithout(['a', 'b'], new Set()), ['a', 'b'])
  assert.deepEqual(orderWithout(['a', 'b'], undefined), ['a', 'b'])
})

test('level 3 lessons are optional: cells and red flags at the due date (D-120, D-121)', () => {
  assert.equal(isOptionalLevel(3), true)
  assert.equal(isOptionalLevel(2), false)
  assert.equal(isOptionalLevel(undefined), false)
  assert.deepEqual(optionalCell({ kind: 'notDone', percent: 0 }, null), { kind: 'optionalNotDone', percent: null })
  assert.deepEqual(optionalCell({ kind: 'notDone', percent: 0 }, { hide: true }), { kind: 'excused', percent: null, hidden: true })
  assert.deepEqual(optionalCell({ kind: 'grade', percent: 80 }, { hide: false }), { kind: 'grade', percent: 80 }, 'done anyway: the grade shows')
  const base = { uid: 'u', lessonId: 'L', due: 1000, finished: false, skipped: false, excused: false }
  const none = () => false
  assert.equal(level3DueFlags([base], none, 2000).length, 1)
  assert.equal(level3DueFlags([base], none, 500).length, 0, 'not before the due date')
  assert.equal(level3DueFlags([{ ...base, due: null }], none, 2000).length, 0, 'no due date, no flag')
  assert.equal(level3DueFlags([{ ...base, finished: true }], none, 2000).length, 0)
  assert.equal(level3DueFlags([{ ...base, skipped: true }], none, 2000).length, 0)
  assert.equal(level3DueFlags([{ ...base, excused: true }], none, 2000).length, 0)
  assert.equal(level3DueFlags([base], () => true, 2000).length, 0, 'one flag per student and lesson, ever')
})

test('a student whose level a teacher never set is level 2, not 1 (REQ-5.18)', () => {
  assert.equal(START_LEVEL, 2)
  assert.equal(studentLevelOf(null), 2)
  assert.equal(studentLevelOf({}), 2)
  assert.equal(studentLevelOf({ level: 7 }), 2)
  assert.equal(studentLevelOf({ level: 1 }), 1)
  assert.equal(studentLevelOf({ level: 3 }), 3)
})
