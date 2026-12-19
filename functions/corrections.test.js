import { test } from 'node:test'
import assert from 'node:assert/strict'
import { approvedNoteText, correctionsOf } from './shared/corrections.ts'

// Builds the grading page's saved track changes (D-64): rows of [kind, text, highlighted].
const v2 = (...rows) => 'v2:' + JSON.stringify(rows.map(([k, t, h]) => [k, t, h ? 1 : 0]))

test('corrections as whole words: a spelling fix inside a word (D-143)', () => {
  const m = v2(['s', 'החלקיקים נמצ'], ['r', 'ע'], ['a', 'א'], ['s', 'ים בתנועה'])
  assert.deepEqual(correctionsOf(m), [{ from: 'נמצעים', to: 'נמצאים' }])
})

test('several corrections, a word added and a word deleted', () => {
  const m = v2(['s', 'the gas '], ['r', 'are'], ['a', 'is'], ['s', ' hot'], ['a', ' now'], ['s', ' and '], ['r', 'very '], ['s', 'fast'])
  assert.deepEqual(correctionsOf(m), [
    { from: 'are', to: 'is' },
    { from: '', to: 'now' },
    { from: 'very', to: '' },
  ])
})

test('punctuation kept by both is left out of the correction', () => {
  assert.deepEqual(correctionsOf(v2(['s', 'ולכן הנר '], ['r', 'ק'], ['a', 'כ'], ['s', 'בה.'])), [{ from: 'קבה', to: 'כבה' }])
  assert.deepEqual(correctionsOf(v2(['s', '("'], ['r', 'goed'], ['a', 'went'], ['s', '")'])), [{ from: 'goed', to: 'went' }])
  assert.deepEqual(correctionsOf(v2(['s', 'end'], ['r', '.'], ['a', '!'])), [{ from: 'end.', to: 'end!' }])
})

test('highlights alone, no marks, or an older kind of marks give no corrections', () => {
  assert.deepEqual(correctionsOf(v2(['s', 'אין '], ['s', 'שינוי', true])), [])
  assert.deepEqual(correctionsOf(''), [])
  assert.deepEqual(correctionsOf('plain old marked text'), [])
  assert.deepEqual(correctionsOf('v2:not json'), [])
})

test('the message: Gil\'s sentence, the lesson and question, the corrections and the comment', () => {
  const text = approvedNoteText('he', 'מודל החלקיקים', 3, [{ from: 'נמצעים', to: 'נמצאים' }, { from: '', to: 'מאוד' }, { from: 'גם', to: '' }], 'כל הכבוד')
  assert.equal(text, ['המורה בדק/ה את השאלה ואישר/ה את תשובתך, אך יש הערה:', 'מודל החלקיקים, שאלה 3', '• במקום «נמצעים»: «נמצאים»', '• חסר: «מאוד»', '• למחוק: «גם»', 'הערה: כל הכבוד'].join('\n'))
  assert.equal(approvedNoteText('he', 'x', 1, [], '  '), null, 'nothing to say')
  assert.equal(approvedNoteText('he', 'x', 1, [], 'רק הערה'), 'המורה בדק/ה את השאלה ואישר/ה את תשובתך, אך יש הערה:\nx, שאלה 1\nרק הערה')
  assert.match(approvedNoteText('en', 'Tenses', 2, [{ from: 'goed', to: 'went' }], ''), /^Your teacher checked .*\nTenses, question 2\n• Instead of "goed": "went"$/)
})
