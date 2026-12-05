import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fullPlace } from './lessonplace.js'

const v = {
  topics: [
    { number: 1, blocks: [{ type: 'text' }, { type: 'question', id: 'a' }, { type: 'question', id: 'b' }, { type: 'text' }, { type: 'question', id: 'c' }] },
    { number: 2, blocks: [{ type: 'text' }] },
  ],
}

test('a place in the student\'s lesson is found in the full lesson (REQ-6.16)', () => {
  const hidden = new Set(['b'])
  assert.equal(fullPlace(v, hidden, '1-0'), '1-0')
  assert.equal(fullPlace(v, hidden, '1-1'), '1-1')
  assert.equal(fullPlace(v, hidden, '1-2'), '1-3', 'after a hidden question, positions move on by one')
  assert.equal(fullPlace(v, hidden, '1-3'), '1-4')
  assert.equal(fullPlace(v, new Set(), '1-2'), '1-2')
  assert.equal(fullPlace(v, hidden, '2-0'), '2-0')
})

test('a place that does not exist gives nothing', () => {
  assert.equal(fullPlace(v, new Set(), '1-9'), null)
  assert.equal(fullPlace(v, new Set(), '3-0'), null)
  assert.equal(fullPlace(v, new Set(), 'x'), null)
  assert.equal(fullPlace(v, new Set(), null), null)
})
