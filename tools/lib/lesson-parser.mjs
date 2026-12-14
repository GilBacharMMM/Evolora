// Reads a lesson file (lessons/<name>/lesson.md) or a course file (courses/<name>.md)
// and turns it into the data the loading program saves (REQ-4.24, system-design 2.2).
//
// It follows the same reading rules as tools/check-lesson.mjs, which always runs first.
// Notes for Gil and Claude (lines starting with ">", headings that are not topics,
// and "[NEW: ...]" tags) are never shown to students, so they are left out here.
//
// The result is split in two:
// - "content": what a student may see (text, media, questions without their answers)
// - "secret": correct answers, hints, solutions, "why it's right" explanations (REQ-4.28),
//   check-again questions and grading
//   instructions, saved where students can never read them (D-17).

// Explanations of words (REQ-4.29): "[[word|explanation]]" stays inside the text as written; the
// lesson player shows it. The lesson check (tools/check-lesson.mjs) makes sure it is well formed.
import { blanksKind, choiceOptions, readBlanks, typedAnswers, wordList } from './blanks.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const FIELD = /^- (Hint|Solution|Why it['’]s right|Answer|Unit|Grading instructions|Tip|Spot|Extra card|Pair|Extra item|Sentence|Words|Extra words|file|caption|source|link|title|start|end|subtitles|intro text|instructions for the student):\s*(.*)$/i
const LATEX = /\\[a-zA-Z]+|\^|_\{/
const WORDS = /[֐-׿؀-ۿA-Za-z]{2,}/
const TYPE_KEYS = {
  'teaching lesson': 'teaching',
  'practice lesson': 'practice',
  exam: 'exam',
  'summary lesson': 'summary',
  'teaching materials': 'materials',
}
const QUESTION_KINDS = {
  'QUESTION: multiple choice': 'choice',
  'QUESTION: number': 'number',
  'QUESTION: open': 'open',
  'QUESTION: audio': 'audio',
  'QUESTION: drag and drop': 'drag',
  'QUESTION: fill in the blanks': 'blanks',
  'QUESTION: matching': 'match',
  'QUESTION: sorting': 'sort',
}

// An item of a matching question (REQ-4.33): text (with formulas), or a small picture written as
// "picture: file.png (what it shows)", the description being read by screen readers.
export function matchItem(raw) {
  const m = String(raw).trim().match(/^picture:\s*(\S+)\s*\((.+)\)\s*$/i)
  return m ? { picture: m[1], alt: m[2].trim() } : { text: String(raw).trim() }
}

const stripNew = (s) => s.replace(/\[NEW[^\]]*\]\s*/g, '').trim()
const isNote = (s) => s.trim().startsWith('>')

function readMeta(lines) {
  const meta = {}
  let i = 0
  if ((lines[0] || '').trim() === '---') {
    for (i = 1; i < lines.length && lines[i].trim() !== '---'; i++) {
      const m = lines[i].match(/^([^:]+):\s*(.*)$/)
      if (m) meta[m[1].trim().toLowerCase()] = m[2].trim()
    }
    i++
  }
  return { meta, next: i }
}

// "tags: a, b , c" becomes ['a', 'b', 'c'] (REQ-4.39).
export function splitTags(text) {
  return (text || '').split(/[,،]/).map((t) => t.trim()).filter(Boolean)
}

// The file without its tags and description lines (in the details at the top), as it was before
// they existed, so a lesson's fingerprint doesn't change when only they change (REQ-4.39, D-123).
function withoutFindingLines(lines, next) {
  return lines.filter((l, i) => !(i > 0 && i < next - 1 && /^(tags|description)\s*:/i.test(l))).join('\n')
}

function headingTags(line) {
  return [...line.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].trim())
}

// Splits block lines into: free text, choices, fields (with indented continuation lines) and tips.
function readBody(lines) {
  const text = []
  const choices = []
  const fields = {}
  const tips = []
  // Drag-and-drop questions (REQ-4.12, D-70): spots on the image, and extra cards that fit nowhere.
  const spots = []
  const extraCards = []
  // Matching questions (REQ-4.33): pairs, and extra items in the second list that match nothing.
  const pairs = []
  const extraItems = []
  // Sorting questions (REQ-4.34): the sentences, in the right order.
  const sentences = []
  let lastField = null
  let seenFieldOrChoice = false
  for (const raw of lines) {
    if (isNote(raw)) continue
    const line = raw.trim()
    if (line === '---') { lastField = null; continue }
    const f = line.match(FIELD)
    if (f) {
      const key = f[1].toLowerCase().replace('’', "'")
      const value = stripNew(f[2])
      if (key === 'spot') {
        // - Spot: 30% 45% | the card that belongs here
        const m = value.match(/^\s*([\d.]+)%?\s+([\d.]+)%?\s*\|\s*(.+)$/)
        spots.push(m ? { x: Number(m[1]), y: Number(m[2]), card: m[3].trim() } : { x: NaN, y: NaN, card: value.trim(), bad: true })
        lastField = null
      } else if (key === 'extra card') {
        extraCards.push(value.trim())
        lastField = null
      } else if (key === 'pair') {
        // - Pair: first item | its match
        const [a, ...rest] = value.split('|')
        pairs.push({ left: a.trim(), right: rest.join('|').trim() })
        lastField = null
      } else if (key === 'extra item') {
        extraItems.push(value.trim())
        lastField = null
      } else if (key === 'sentence') {
        sentences.push(value.trim())
        lastField = null
      } else if (key === 'tip') {
        const [title, ...rest] = value.split('|')
        tips.push({ title: title.trim(), text: rest.join('|').trim() })
        lastField = null
      } else {
        fields[key] = value
        lastField = key
      }
      seenFieldOrChoice = true
      continue
    }
    // An indented line right after a field continues that field (for example, simulation instructions).
    if (lastField && /^\s+\S/.test(raw)) {
      fields[lastField] = (fields[lastField] ? fields[lastField] + '\n' : '') + stripNew(raw.replace(/^\s{1,3}/, ''))
      continue
    }
    if (/^- /.test(line) && !fields.hint && !fields.solution && tips.length === 0) {
      const correct = line.startsWith('- (✔)')
      choices.push({ text: stripNew(line.replace(/^- (\(✔\)\s*)?/, '')), correct })
      seenFieldOrChoice = true
      lastField = null
      continue
    }
    lastField = null
    if (!seenFieldOrChoice) text.push(stripNew(raw))
  }
  return { text: tidy(text.join('\n')), choices, fields, tips, spots, extraCards, pairs, extraItems, sentences }
}

// Removes extra blank lines at the start and end, and runs of blank lines.
function tidy(s) {
  return s.replace(/\n{3,}/g, '\n\n').trim()
}

function seconds(value) {
  if (!value || value.startsWith('(')) return null
  const parts = value.split(':').map(Number)
  if (parts.some((n) => Number.isNaN(n))) return null
  return parts.reduce((total, n) => total * 60 + n, 0)
}

function youtubeId(link) {
  const m = link.match(/youtu\.be\/([\w-]{6,})/) || link.match(/[?&]v=([\w-]{6,})/)
  return m ? m[1] : null
}

function linkListMarkdown(body) {
  return body
    .split('\n')
    .map((l) => {
      const m = l.match(/^(\s*-\s+)(.+?):\s*(https?:\/\/\S+)\s*$/)
      return m ? `${m[1]}[${m[2]}](${m[3]})` : l
    })
    .join('\n')
}

function numberValue(s) {
  return Number(String(s).replace(/,/g, ''))
}

export function parseLesson(target) {
  let file = target
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) file = path.join(target, 'lesson.md')
  const dir = path.dirname(file)
  const id = path.basename(dir)
  const source = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
  const lines = source.split('\n')
  const { meta, next } = readMeta(lines)

  const details = {
    title: meta.title,
    language: meta.language,
    subject: meta.subject,
    grade: Number(meta.grade),
    creator: meta.creator,
    licence: meta.licence,
    type: TYPE_KEYS[meta.type] || meta.type,
    minimumPerTopic: parseInt(meta['minimum questions per topic'] || '', 10) || null,
    // For finding the lesson in the course editor (REQ-4.39, D-123).
    description: meta.description || '',
    tags: splitTags(meta.tags),
    // Long passages get a Read aloud button (REQ-6.18, D-137); only saved when on, so other lessons
    // don't change version.
    ...(/^(yes|כן|نعم)$/i.test((meta['read aloud'] || '').trim()) ? { readAloud: true } : {}),
  }
  // The lesson's level (REQ-4.32, D-109): 2 or 3, otherwise 1. Kept out of the details, which
  // students can read; the loading program saves it apart, in lessonLevels.
  const lessonLevel = [2, 3].includes(Number(meta.level)) ? Number(meta.level) : 1

  // Group lines into topics and blocks.
  const topics = []
  let topic = null
  let block = null
  let inNotes = false
  const rawBlocks = []
  for (let i = next; i < lines.length; i++) {
    const text = lines[i]
    if (/^# /.test(text)) {
      const t = text.match(/^# \[TOPIC\s*(\d+)\s*:\s*(.+)\]\s*$/)
      if (t) {
        topic = { number: Number(t[1]), name: stripNew(t[2]), blocks: [] }
        topics.push(topic)
        inNotes = false
      } else inNotes = true
      block = null
      continue
    }
    if (/^## /.test(text)) {
      inNotes = false
      const tags = headingTags(text)
      if (!topic) {
        topic = { number: 1, name: null, blocks: [] }
        topics.push(topic)
      }
      block = { type: tags[0], tags, lines: [], checkAgain: [] }
      topic.blocks.push(block)
      rawBlocks.push(block)
      continue
    }
    if (inNotes || !block) continue
    if (/^### Check-again question/.test(text)) {
      block.checkAgain.push({ tags: headingTags(text), lines: [] })
      continue
    }
    const into = block.checkAgain.length ? block.checkAgain[block.checkAgain.length - 1].lines : block.lines
    into.push(text)
  }

  const images = []
  const secret = {}
  let questionNumber = 0

  const contentTopics = topics.map((t) => ({
    number: t.number,
    name: t.name,
    blocks: t.blocks.map((b) => {
      const body = readBody(b.lines)
      const allText = tidy(b.lines.filter((l) => !isNote(l)).map(stripNew).join('\n')).replace(/(^|\n)---\s*$/, '').trim()
      switch (b.type) {
        case 'TEXT':
          return { type: 'text', markdown: allText }
        case 'NOTE BOX':
          return { type: 'note', markdown: allText }
        case 'TABLE':
          return { type: 'table', markdown: allText }
        case 'QUOTE':
          // A quotation (for example from the Bible), shown in a classic Hebrew font (D-54)
          return { type: 'quote', markdown: body.text, source: body.fields.source || '' }
        case 'SOLVED EXAMPLE':
          return { type: 'solvedExample', markdown: allText }
        case 'LINK LIST':
          return { type: 'linkList', markdown: linkListMarkdown(allText) }
        case 'FORMULA': {
          const content = b.lines.filter((l) => l.trim() && !isNote(l)).map((l) => stripNew(l))
          const latex = content.filter((l) => LATEX.test(l))
          // Lines in words (for example "צפיפות = מסה ÷ נפח") are shown as text. A plain-symbol
          // line is left out when the same formula is also written in LaTeX.
          const words = content.filter((l) => !LATEX.test(l) && (WORDS.test(l.replace(/[A-Za-z](?![A-Za-z])/g, '')) || latex.length === 0))
          return { type: 'formula', latex, words }
        }
        case 'IMAGE': {
          const image = { type: 'image', file: body.fields.file, caption: body.fields.caption || '', source: body.fields.source || '', storagePath: null }
          images.push({ block: image, localPath: path.join(dir, body.fields.file) })
          return image
        }
        case 'VIDEO':
          return {
            type: 'video',
            youtubeId: youtubeId(body.fields.link || ''),
            link: body.fields.link,
            title: body.fields.title || '',
            source: body.fields.source || '',
            start: seconds(body.fields.start),
            end: seconds(body.fields.end),
            subtitles: body.fields.subtitles || null,
          }
        case 'AUDIO':
          return { type: 'audio', link: body.fields.link || null, file: body.fields.file || null, title: body.fields.title || '', intro: body.fields['intro text'] || '' }
        case 'SIMULATION':
          return { type: 'simulation', link: body.fields.link, title: body.fields.title || '', instructions: body.fields['instructions for the student'] || '' }
        default: {
          const kind = QUESTION_KINDS[b.type]
          if (!kind) throw new Error(`Unknown block type "${b.type}"`)
          questionNumber++
          const id = `q${questionNumber}`
          const levelTag = b.tags.find((tag) => /^LEVEL\s*\d$/.test(tag))
          const level = levelTag ? Number(levelTag.replace(/\D/g, '')) : null
          const choices = kind === 'choice' ? body.choices.map((c, n) => ({ id: `c${n + 1}`, text: c.text, correct: c.correct })) : []
          // Drag and drop (D-70): the cards in alphabetical order (so their order gives nothing away);
          // the right card for each spot is kept with the secret answers.
          const cardTexts = kind === 'drag' ? [...new Set([...body.spots.map((sp) => sp.card), ...body.extraCards])].sort((a, b) => a.localeCompare(b)) : []
          const cards = cardTexts.map((text, n) => ({ id: `k${n + 1}`, text }))
          // Fill in the blanks (REQ-4.30, D-78): the blanks in the text, and their kind. The words to choose
          // from and the word cards are in alphabetical order; the right ones are kept with the secret answers.
          const bl = kind === 'blanks' ? readBlanks(body.text) : null
          const words = kind === 'blanks' ? wordList(body.fields.words) : []
          const bKind = bl ? blanksKind(bl.brackets, words).kind : null
          const blankOptions = bKind === 'choice' ? bl.brackets.map((b, i) => choiceOptions(b).map((o) => o.text).sort((x, y) => x.localeCompare(y)).map((text, n) => ({ id: `o${i + 1}-${n + 1}`, text }))) : null
          const wordCards = bKind === 'words' ? [...words, ...wordList(body.fields['extra words'])].sort((x, y) => x.localeCompare(y)).map((text, n) => ({ id: `k${n + 1}`, text })) : null
          // The drag-and-drop board, or a picture that belongs to the question (D-82): shown with the
          // question, and left out with it when the question is above the student's level.
          // Matching (REQ-4.33, D-110): the first list in the file's order; the second list (the
          // matches and the extra items) in alphabetical order, so its order gives nothing away.
          // Students see both lists shuffled. The right match of each first-list item is secret.
          const toItem = (raw, id) => {
            const it = matchItem(raw)
            if (!it.picture) return { id, text: it.text }
            const image = { type: 'image', file: it.picture, caption: it.alt, source: body.fields.source || '', storagePath: null }
            images.push({ block: image, localPath: path.join(dir, it.picture) })
            return { id, image }
          }
          const sortKey = (raw) => (matchItem(raw).text ?? matchItem(raw).alt).toLowerCase()
          const leftItems = kind === 'match' ? body.pairs.map((p, n) => toItem(p.left, `a${n + 1}`)) : []
          const rightRaw = kind === 'match' ? [...new Set([...body.pairs.map((p) => p.right), ...body.extraItems])].sort((x, y) => sortKey(x).localeCompare(sortKey(y))) : []
          const rightItems = rightRaw.map((raw, n) => toItem(raw, `b${n + 1}`))
          // Sorting (REQ-4.34): numbered in alphabetical order, so the saved lesson doesn't give the order away.
          const sortItems = kind === 'sort' ? [...new Set(body.sentences)].sort((x, y) => x.localeCompare(y)).map((text, n) => ({ id: `s${n + 1}`, text })) : []
          const qImage = kind !== 'match' && body.fields.file ? { type: 'image', file: body.fields.file, caption: body.fields.caption || '', source: body.fields.source || '', storagePath: null } : null
          if (qImage) images.push({ block: qImage, localPath: path.join(dir, body.fields.file) })
          const q = {
            type: 'question',
            id,
            kind,
            level,
            extra: b.tags.includes('EXTRA'),
            prompt: bl ? bl.text : body.text,
            choices: choices.map(({ id: cid, text }) => ({ id: cid, text })),
            multipleCorrect: choices.filter((c) => c.correct).length > 1,
            unit: body.fields.unit || null,
            tips: body.tips,
            ...(qImage ? { image: qImage } : {}),
            ...(kind === 'drag' ? { spots: body.spots.map((sp) => ({ x: sp.x, y: sp.y })), cards } : {}),
            ...(kind === 'match' ? { left: leftItems, right: rightItems } : {}),
            ...(kind === 'sort' ? { items: sortItems } : {}),
            ...(kind === 'blanks' ? { blanksKind: bKind, blanks: bl.brackets.map((_, i) => (blankOptions ? { options: blankOptions[i] } : {})), ...(wordCards ? { cards: wordCards } : {}) } : {}),
          }
          secret[id] = {
            correct:
              kind === 'sort'
                ? body.sentences.map((t) => sortItems.find((it) => it.text === t)?.id)
                : kind === 'match'
                ? body.pairs.map((p) => rightItems[rightRaw.indexOf(p.right)]?.id)
                : kind === 'drag'
                ? body.spots.map((sp) => cards.find((c) => c.text === sp.card)?.id)
                : kind === 'blanks'
                  ? bKind === 'typed'
                    ? bl.brackets.map((b) => typedAnswers(b).join('|')) // one text per blank: right answers joined by |
                    : bKind === 'choice'
                      ? bl.brackets.map((b, i) => blankOptions[i].find((o) => o.text === choiceOptions(b).find((c) => c.correct).text).id)
                      : words
                  : choices.filter((c) => c.correct).map((c) => c.id),
            answer: kind === 'number' ? numberValue(body.fields.answer) : null,
            hint: body.fields.hint || null,
            solution: body.fields.solution || null,
            whyRight: body.fields["why it's right"] || null,
            gradingInstructions: body.fields['grading instructions'] || null,
            checkAgain: b.checkAgain.map((ca, n) => {
              const cab = readBody(ca.lines)
              const caKind = cab.fields.answer ? 'number' : 'choice'
              const caChoices = cab.choices.map((c, k) => ({ id: `c${k + 1}`, text: c.text, correct: c.correct }))
              return {
                id: `${id}-check${n + 1}`,
                kind: caKind,
                prompt: cab.text,
                choices: caChoices.map(({ id: cid, text }) => ({ id: cid, text })),
                multipleCorrect: caChoices.filter((c) => c.correct).length > 1,
                correct: caChoices.filter((c) => c.correct).map((c) => c.id),
                answer: caKind === 'number' ? numberValue(cab.fields.answer) : null,
                unit: cab.fields.unit || null,
                hint: cab.fields.hint || null,
                solution: cab.fields.solution || null,
                whyRight: cab.fields["why it's right"] || null,
              }
            }),
          }
          return q
        }
      }
    }),
  }))

  // The tags and description lines are left out of the fingerprint: changing only them doesn't
  // make a new version of the lesson (REQ-4.39, D-123); the loading program updates them in place.
  const fingerprint = crypto.createHash('sha256').update(withoutFindingLines(lines, next))
  for (const img of images) if (fs.existsSync(img.localPath)) fingerprint.update(fs.readFileSync(img.localPath))

  return {
    id,
    details,
    level: lessonLevel,
    content: { topics: contentTopics },
    secret: { questions: secret },
    images,
    fingerprint: fingerprint.digest('hex'),
    counts: { topics: contentTopics.length, blocks: rawBlocks.length, questions: questionNumber, images: images.length },
  }
}

export function parseCourse(file) {
  const source = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
  const lines = source.split('\n')
  const { meta, next } = readMeta(lines)
  const items = []
  for (let i = next; i < lines.length; i++) {
    const text = lines[i]
    if (!text.trim() || isNote(text)) continue
    // An optional line (REQ-5.38, D-131) has [OPTIONAL] after its kind.
    const top = text.match(/^\d+\.\s*\[(TEACHING|EXAM|PRACTICE)\]\s*(\[OPTIONAL\]\s*)?(\S+)\s*$/)
    // Practice and summary lessons and teaching materials go under their teaching lesson (REQ-4.36, 4.37).
    const sub = text.match(/^\s+-\s*\[(?:PRACTICE|SUMMARY|MATERIALS)\]\s*(\S+)\s*$/)
    // A practice lesson or exam may stand on a line of its own (REQ-4.38, D-123).
    if (top) items.push({ kind: top[1].toLowerCase(), lessonId: top[3], practice: [], ...(top[2] ? { optional: true } : {}) })
    else if (sub && items.length && items[items.length - 1].kind === 'teaching') items[items.length - 1].practice.push(sub[1])
  }
  return {
    id: path.basename(file, '.md'),
    details: {
      title: meta.title,
      language: meta.language,
      subject: meta.subject,
      grade: Number(meta.grade),
      creator: meta.creator,
      licence: meta.licence,
      // A short description, and whether the course is public (REQ-4.38): private unless "public: yes".
      description: meta.description || '',
      public: /^(yes|true)$/i.test(meta.public || ''),
    },
    items,
    lessonIds: items.flatMap((it) => [it.lessonId, ...it.practice]),
  }
}
