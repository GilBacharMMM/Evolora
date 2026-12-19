// Reading long passages aloud (REQ-6.18, D-137). Pure rules with no imports, used by both the
// website (which shows the buttons) and the checking service (which makes the sound), so both agree
// on which passages are long and what is read. Tested in functions/readAloud.test.js.

// About 5 lines of a lesson (Gil, 2026-12-14).
export const READ_ALOUD_MIN = 400

// The blocks that can be read aloud: lesson text, notes and solved examples. Questions, answers,
// hints and feedback never are.
const READ_TYPES = new Set(['text', 'note', 'solvedExample'])

interface PassageBlock {
  type: string
  markdown?: string
}

// The words of a passage, without the marks of the lesson file: explained words keep only the word,
// links their text, pictures are left out, formulas keep their letters and numbers.
export function readAloudText(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[\[([^[\]|]+)\|[^[\]]+\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\$\$?([^$]+)\$\$?/g, (_m: string, f: string) => f.replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}^_\\]/g, ' '))
    // Arrows (מוצק ⬅ נוזל) become a short pause rather than being skipped or read as "arrow".
    .replace(/\s*[⬅➡←→⇐⇒⟵⟶]\uFE0F?\s*/g, ', ')
    .replace(/^\s*#+\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/[*_`>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// The passage's place in its topic: its number among the topic's blocks that are not questions.
// Students get the lesson without some questions (D-106), so counting only the other blocks gives
// the same place on the website and in the checking service.
export function passageKeys(blocks: PassageBlock[], topicNumber: number): (string | null)[] {
  let k = 0
  return blocks.map((b) => (b.type === 'question' ? null : `${topicNumber}-t${k++}`))
}

// Is this block long enough, and of a kind, to be read aloud?
export function readsAloud(block: PassageBlock): boolean {
  return READ_TYPES.has(block.type) && typeof block.markdown === 'string' && readAloudText(block.markdown).length >= READ_ALOUD_MIN
}

// The passage's paragraphs (D-145): split where the lesson has an empty line, and at each line of a
// list, each with the marks of the lesson file taken out. The voice pauses between them.
export function readAloudParagraphs(markdown: string): string[] {
  return markdown
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n|\n(?=\s*(?:[-*+]|\d+[.)])\s)/)
    .map((p) => readAloudText(p))
    .filter(Boolean)
}

// The paragraphs of the passage at a place, or null when there is none to read.
export function passageParagraphsAt(topics: { number: number; blocks: PassageBlock[] }[], key: string): string[] | null {
  for (const t of topics) {
    const keys = passageKeys(t.blocks, t.number)
    const i = keys.indexOf(key)
    if (i >= 0) return readsAloud(t.blocks[i]) ? readAloudParagraphs(t.blocks[i].markdown!) : null
  }
  return null
}

// The pause between paragraphs, in milliseconds (Gil, 2026-12-20, D-145).
export const PARAGRAPH_PAUSE_MS = 750

// The passage at a place, in a lesson version's topics, or null when there is none to read.
export function passageAt(topics: { number: number; blocks: PassageBlock[] }[], key: string): string | null {
  for (const t of topics) {
    const keys = passageKeys(t.blocks, t.number)
    const i = keys.indexOf(key)
    if (i >= 0) return readsAloud(t.blocks[i]) ? readAloudText(t.blocks[i].markdown!) : null
  }
  return null
}

// The word list (D-141): Hebrew words the voice reads wrong, with the spelling it should read
// (vowel marks). A word is replaced only where it stands whole, so "נדבר" is not touched by "דבר".
// Gil or a teacher reports a wrong word in one line; each spelling here was checked by ear.
export const SPOKEN_WORDS: Record<string, Record<string, string>> = {
  he: {
    'כגולות': 'כְּגוּלוֹת',
    'העדר': 'הֶעְדֵּר',
    'חום': 'חוֹם', 'חנקות': 'חנְקות',
  },
}

// Is this letter part of a Hebrew or Arabic word (letters and vowel marks)?
const WORD_CHARS = '\u0590-\u05FF\u0600-\u06FF'

// The text sent to the voice (D-141): brackets read like commas, and words on the list read with
// their listed spelling. Only the sound changes; the lesson's text is untouched.
export function spokenText(text: string, language: string): string {
  let t = text
    .replace(/\s*\(\s*/g, ', ')
    .replace(/\s*\)\s*/g, ', ')
    .replace(/,\s*([.,:;?!])/g, '$1')
    .replace(/^,\s*/, '')
    .replace(/,\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  for (const [word, say] of Object.entries(SPOKEN_WORDS[language] || {})) {
    t = t.replace(new RegExp(`(?<![${WORD_CHARS}])${word}(?![${WORD_CHARS}])`, 'g'), say)
  }
  return t
}

// Google's speech service takes at most 5,000 bytes at a time: longer passages are cut at the end of
// a sentence into pieces that fit, and the pieces' sound is joined.
export function speechPieces(text: string, maxBytes = 4500): string[] {
  const bytes = (s: string) => new TextEncoder().encode(s).length
  const sentences = text.match(/[^.!?؟]+[.!?؟]*\s*/g) || [text]
  const out: string[] = []
  let cur = ''
  for (const s of sentences) {
    if (cur && bytes(cur + s) > maxBytes) {
      out.push(cur.trim())
      cur = ''
    }
    if (bytes(s) > maxBytes) {
      // A very long sentence: cut it between words.
      for (const w of s.split(' ')) {
        if (cur && bytes(cur + ' ' + w) > maxBytes) {
          out.push(cur.trim())
          cur = ''
        }
        cur += (cur ? ' ' : '') + w
      }
    } else cur += s
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}
