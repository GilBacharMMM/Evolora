// The teacher's corrections of a written answer, as words (D-143). Pure rules with no imports, used
// by the checking service to write the student a message when an answer gets full marks with
// corrections. Tested in functions/corrections.test.js.
//
// The grading page saves track changes letter by letter (D-64, web/src/markup.ts):
// "v2:" + JSON rows of [kind, text, highlighted], kind 's' (the student's), 'r' (the student's,
// deleted by the teacher) or 'a' (added by the teacher).

export interface Correction {
  from: string
  to: string
}

interface Letter {
  ch: string
  kind: 's' | 'r' | 'a'
}

function lettersOf(markup: string): Letter[] | null {
  if (typeof markup !== 'string' || !markup.startsWith('v2:')) return null
  try {
    const rows = JSON.parse(markup.slice(3)) as [string, string, number][]
    const out: Letter[] = []
    for (const [k, text] of rows) {
      const kind = k === 'r' ? 'r' : k === 'a' ? 'a' : 's'
      for (const ch of Array.from(String(text))) out.push({ ch, kind })
    }
    return out
  } catch {
    return null
  }
}

const isSpace = (ch: string) => /\s/.test(ch)

// Each change, widened to the whole words around it, as the student's words and the teacher's.
// Changes that touch the same words are one correction.
export function correctionsOf(markup: string): Correction[] {
  const letters = lettersOf(markup)
  if (!letters) return []
  const out: Correction[] = []
  let i = 0
  while (i < letters.length) {
    if (letters[i].kind === 's') {
      i++
      continue
    }
    // Back to the start of the word (a space the student wrote and the teacher kept ends it).
    let start = i
    while (start > 0 && !(letters[start - 1].kind === 's' && isSpace(letters[start - 1].ch))) start--
    // On to the end of the word, taking in any further changes in the same word.
    let end = i
    while (end < letters.length && !(letters[end].kind === 's' && isSpace(letters[end].ch))) end++
    const part = letters.slice(start, end)
    // Whole words left the same at either end are not part of the correction ("hot" → "hot now"
    // is the word "now" missing).
    const a = part.filter((l) => l.kind !== 'a').map((l) => l.ch).join('').split(/\s+/).filter(Boolean)
    const b = part.filter((l) => l.kind !== 'r').map((l) => l.ch).join('').split(/\s+/).filter(Boolean)
    while (a.length && b.length && a[0] === b[0]) a.shift(), b.shift()
    while (a.length && b.length && a[a.length - 1] === b[b.length - 1]) a.pop(), b.pop()
    // Punctuation both keep at either end isn't part of it either ("קבה." → "כבה." is קבה → כבה).
    let from = a.join(' ')
    let to = b.join(' ')
    while (from && to && /\p{P}/u.test(from.slice(-1)) && from.slice(-1) === to.slice(-1)) (from = from.slice(0, -1)), (to = to.slice(0, -1))
    while (from && to && /\p{P}/u.test(from[0]) && from[0] === to[0]) (from = from.slice(1)), (to = to.slice(1))
    if (from || to) out.push({ from, to })
    i = end
  }
  return out
}

const TEXTS: Record<string, { opening: string; checked: string; recorded: string; question: (title: string, n: number) => string; instead: (a: string, b: string) => string; missing: (b: string) => string; remove: (a: string) => string; comment: string }> = {
  he: {
    opening: 'המורה בדק/ה את השאלה ואישר/ה את תשובתך, אך יש הערה:',
    checked: 'המורה בדק/ה את תשובתך והוסיף/ה הערה:',
    recorded: 'יש הערה מוקלטת. אפשר לשמוע אותה בשיעור, ליד השאלה.',
    question: (title, n) => `${title}, שאלה ${n}`,
    instead: (a, b) => `במקום «${a}»: «${b}»`,
    missing: (b) => `חסר: «${b}»`,
    remove: (a) => `למחוק: «${a}»`,
    comment: 'הערה:',
  },
  ar: {
    opening: 'صحّح/ت المعلم/ة السؤال ووافق/ت على إجابتك، لكن هناك ملاحظة:',
    checked: 'صحّح/ت المعلم/ة إجابتك وأضاف/ت ملاحظة:',
    recorded: 'هناك ملاحظة مسجّلة. يمكنك سماعها في الدرس، بجانب السؤال.',
    question: (title, n) => `${title}، السؤال ${n}`,
    instead: (a, b) => `بدلاً من «${a}»: «${b}»`,
    missing: (b) => `ينقص: «${b}»`,
    remove: (a) => `يُحذف: «${a}»`,
    comment: 'ملاحظة:',
  },
  en: {
    opening: 'Your teacher checked this question and approved your answer, but there is a note:',
    checked: 'Your teacher checked your answer and added a comment:',
    recorded: 'There is a recorded comment. You can listen to it in the lesson, next to the question.',
    question: (title, n) => `${title}, question ${n}`,
    instead: (a, b) => `Instead of "${a}": "${b}"`,
    missing: (b) => `Missing: "${b}"`,
    remove: (a) => `To delete: "${a}"`,
    comment: 'Note:',
  },
}

// The message to the student (D-143, D-149), in the lesson's language; null when there is nothing to
// say. With full marks, corrections alone are enough; with a lower grade, only a written or recorded
// comment sends one, and the opening doesn't say the answer was approved. The grade isn't mentioned.
export function gradeNoteText(
  language: string,
  title: string,
  questionNumber: number,
  corrections: Correction[],
  comment: string,
  { fullMarks = true, recorded = false }: { fullMarks?: boolean; recorded?: boolean } = {},
): string | null {
  const note = (comment || '').trim()
  if (!note && !recorded && !(fullMarks && corrections.length)) return null
  const t = TEXTS[language] || TEXTS.he
  const lines = [fullMarks ? t.opening : t.checked, t.question(title, questionNumber)]
  for (const c of corrections) lines.push('• ' + (c.from && c.to ? t.instead(c.from, c.to) : c.to ? t.missing(c.to) : t.remove(c.from)))
  if (note) lines.push((corrections.length ? t.comment + ' ' : '') + note)
  if (recorded) lines.push(t.recorded)
  return lines.join('\n')
}
