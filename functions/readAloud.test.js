// Reading long passages aloud (REQ-6.18, D-137): which passages are long, what is read, and how
// long passages are cut for Google's speech service.
import test from 'node:test'
import assert from 'node:assert/strict'
import { READ_ALOUD_MIN, passageAt, passageKeys, readAloudText, readsAloud, speechPieces } from './shared/readAloud.ts'

const long = 'החלקיקים נעים כל הזמן. '.repeat(30)

test('the words of a passage, without the marks of the lesson file', () => {
  assert.equal(readAloudText('**חשוב:** [[מחזורי|חוזר על עצמו]] ראו [כאן](https://x.org) ![תמונה](a.png)'), 'חשוב: מחזורי ראו כאן')
  assert.equal(readAloudText('- אחד\n- שניים\n## כותרת'), 'אחד שניים כותרת')
  assert.equal(readAloudText('המים $H_2O$ וגם $\\frac{1}{2}$'), 'המים H 2O וגם 1 2')
  assert.equal(readAloudText('התכה: מוצק ⬅ נוזל'), 'התכה: מוצק, נוזל')
})

test('only long text, notes and solved examples are read aloud', () => {
  assert.equal(readsAloud({ type: 'text', markdown: long }), true)
  assert.equal(readsAloud({ type: 'note', markdown: long }), true)
  assert.equal(readsAloud({ type: 'text', markdown: 'קצר.' }), false)
  assert.equal(readsAloud({ type: 'table', markdown: long }), false)
  assert.equal(readsAloud({ type: 'question', prompt: long }), false)
  assert.ok(readAloudText(long).length >= READ_ALOUD_MIN)
})

test('a passage keeps its place when a student gets the lesson without some questions (D-106)', () => {
  const full = [{ type: 'text', markdown: 'א' }, { type: 'question' }, { type: 'text', markdown: long }, { type: 'question' }]
  const student = [full[0], full[2], full[3]]
  assert.deepEqual(passageKeys(full, 2), ['2-t0', null, '2-t1', null])
  assert.deepEqual(passageKeys(student, 2), ['2-t0', '2-t1', null])
  const topics = [{ number: 2, blocks: full }]
  assert.equal(passageAt(topics, '2-t1'), readAloudText(long))
  assert.equal(passageAt(topics, '2-t0'), null, 'too short')
  assert.equal(passageAt(topics, '9-t0'), null, 'no such place')
})

test('long passages are cut at the end of a sentence for the speech service', () => {
  const pieces = speechPieces(readAloudText(long.repeat(10)), 1000)
  assert.ok(pieces.length > 1)
  for (const p of pieces) assert.ok(new TextEncoder().encode(p).length <= 1000)
  assert.ok(pieces.every((p) => p.endsWith('.')))
  assert.equal(pieces.join(' ').replace(/\s+/g, ' '), readAloudText(long.repeat(10)))
  assert.deepEqual(speechPieces('משפט אחד.'), ['משפט אחד.'])
})

test('the text sent to the voice: brackets as pauses, listed words with vowel marks (D-141)', async () => {
  const { spokenText } = await import('./shared/readAloud.ts')
  assert.equal(spokenText('הגולות יישארו דבוקות במצב קבוע (מוצק). אם יש', 'he'), 'הגולות יישארו דבוקות במצב קבוע, מוצק. אם יש')
  assert.equal(spokenText('התכה (מוצק, נוזל): חימום', 'he'), 'התכה, מוצק, נוזל: חימום')
  assert.equal(spokenText('לחשוב על החלקיקים כגולות קטנות', 'he'), 'לחשוב על החלקיקים כְּגוּלוֹת קטנות')
  assert.equal(spokenText('הרִיק הוא העדר של כל חומר.', 'he'), 'הרִיק הוא הֶעְדֵּר של כל חומר.')
  assert.equal(spokenText('אנרגיית חום, וחומר חם', 'he'), 'אנרגיית חוֹם, וחומר חם')
  assert.equal(spokenText('ההעדר והחום נשארים', 'he'), 'ההעדר והחום נשארים', 'only whole words')
  assert.equal(spokenText('heat (energy) flows', 'en'), 'heat, energy, flows')
})

test('a passage read in paragraphs, with a pause between them (D-145)', async () => {
  const { readAloudParagraphs, readAloudText } = await import('./shared/readAloud.ts')
  const md = 'בשיעור הקודם למדנו על **החמצן**.\nרוב האוויר הוא חנקן.\n\nאז למה החנקן חשוב?\n\n\nהדבר המפתיע:\n- צמחים לא יכולים\n- בעלי חיים לא יכולים\n1. ראשון\n2) שני'
  assert.deepEqual(readAloudParagraphs(md), ['בשיעור הקודם למדנו על **החמצן**.\nרוב האוויר הוא חנקן.', 'אז למה החנקן חשוב?', 'הדבר המפתיע:', 'צמחים לא יכולים', 'בעלי חיים לא יכולים', '1. ראשון', '2) שני'].map((p) => readAloudText(p)))
  assert.equal(readAloudParagraphs('one paragraph only').length, 1)
  assert.deepEqual(readAloudParagraphs('a\r\n\r\nb'), ['a', 'b'])
})
