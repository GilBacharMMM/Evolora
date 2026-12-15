// Editing a written answer until the teacher checks it (Gil, 2026-12-15, D-140).
import test from 'node:test'
import assert from 'node:assert/strict'
import { canEditOpen, editOpen } from './check.js'

const waiting = { attempts: ['first'], result: 'pending', score: null }

test('a written answer waiting for the teacher can be edited, as often as the student likes', () => {
  const once = editOpen(waiting, ' second ')
  assert.deepEqual(once.state.attempts, ['second'], 'the new text replaces the old; no versions kept')
  assert.equal(once.state.result, 'pending')
  const twice = editOpen(once.state, 'third')
  assert.deepEqual(twice.state.attempts, ['third'])
  assert.deepEqual(waiting.attempts, ['first'], 'the saved state is not changed in place')
})

test('an empty edit is refused', () => {
  assert.equal(editOpen(waiting, '   ').invalid, true)
})

test('once the teacher has checked it, it is locked', () => {
  for (const touched of [{ graded: true, score: 1 }, { markup: 'v2:[]' }, { teacherComment: 'Good' }, { teacherAudio: 'https://x' }]) {
    const st = { ...waiting, ...touched }
    assert.equal(canEditOpen(st), false, JSON.stringify(touched))
    assert.equal(editOpen(st, 'new').locked, true)
  }
  assert.equal(editOpen(undefined, 'new').locked, true, 'nothing to edit')
  assert.equal(editOpen({ attempts: ['a'], result: 'correct1' }, 'new').locked, true, 'not a written answer waiting')
})

test('a grade is refused when the student changed the answer since the teacher saw it', async () => {
  const { answerChanged } = await import('./check.js')
  assert.equal(answerChanged({ attempts: ['A'] }, 'A'), false)
  assert.equal(answerChanged({ attempts: ['B'] }, 'A'), true)
  assert.equal(answerChanged({ attempts: ['B'] }, undefined), false, 'older pages send nothing: no check')
  assert.equal(answerChanged(undefined, 'A'), false)
})
