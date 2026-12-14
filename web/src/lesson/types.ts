// The shape of a lesson as the loading program saves it (tools/lib/lesson-parser.mjs).
// Correct answers, hints and solutions are not here: students can never read them (D-17).

export type LessonType = 'teaching' | 'practice' | 'exam' | 'summary' | 'materials'

export interface LessonDetails {
  title: string
  language: 'he' | 'ar' | 'en'
  subject: string
  grade: number
  creator: string
  licence: string
  type: LessonType
  minimumPerTopic: number | null
  // For finding the lesson in the course editor (REQ-4.39).
  description?: string
  tags?: string[]
  // Long passages get a Read aloud button (REQ-6.18, D-137).
  readAloud?: boolean
}

export interface Tip {
  title: string
  text: string
}

export type Block =
  | { type: 'text' | 'note' | 'table' | 'solvedExample' | 'linkList'; markdown: string }
  | { type: 'formula'; latex: string[]; words: string[] }
  | { type: 'quote'; markdown: string; source: string }
  | { type: 'image'; file: string; caption: string; source: string; storagePath: string | null }
  | { type: 'video'; youtubeId: string | null; link: string; title: string; source: string; start: number | null; end: number | null; subtitles?: string | null }
  | { type: 'audio'; link: string | null; file: string | null; title: string; intro: string }
  | { type: 'simulation'; link: string; title: string; instructions: string }
  | Question

export interface Question {
  type: 'question'
  id: string
  kind: 'choice' | 'number' | 'open' | 'audio' | 'drag' | 'blanks' | 'match' | 'sort'
  level: number | null
  extra: boolean
  prompt: string
  choices: { id: string; text: string }[]
  multipleCorrect: boolean
  unit: string | null
  tips: Tip[]
  // The question's picture (D-82), or for drag and drop (REQ-4.12, D-70) the board; spots on it (in percent), and the cards to place.
  image?: { file: string; caption: string; source: string; storagePath: string | null } | null
  spots?: { x: number; y: number }[]
  cards?: { id: string; text: string }[]
  // Fill in the blanks (REQ-4.30, D-78): the kind, and per blank the words to choose from (dropdown).
  blanksKind?: 'typed' | 'choice' | 'words'
  blanks?: { options?: { id: string; text: string }[] }[]
  // Matching two lists (REQ-4.33, D-110): the first list, and the second (matches and extra items).
  left?: MatchItem[]
  right?: MatchItem[]
  // Sorting sentences (REQ-4.34, D-111): the sentences, and where this student's start (from the service).
  items?: { id: string; text: string }[]
  start?: string[]
}

// An item of a matching question: text (with formulas), or a small picture with its description.
export interface MatchItem {
  id: string
  text?: string
  image?: { file: string; caption: string; source: string; storagePath: string | null }
}

export interface Topic {
  number: number
  name: string | null
  blocks: Block[]
}

export interface LessonVersion {
  version: number
  lessonId: string
  details: LessonDetails
  topics: Topic[]
  imagesState: 'uploaded' | 'missing' | 'none'
}

export interface LessonSummary extends LessonDetails {
  id: string
  currentVersion: number
  counts?: { topics: number; questions: number; images: number }
}

export interface CourseEntry {
  lessonId: string
  title: string
  type: LessonType
}

export interface Course {
  id: string
  title: string
  language: 'he' | 'ar' | 'en'
  description?: string
  // A practice lesson or exam may stand on a line of its own (REQ-4.38).
  // An optional line (REQ-5.38, D-131): open from the start, not required.
  items: (CourseEntry & { kind: 'teaching' | 'exam' | 'practice'; practice: CourseEntry[]; optional?: boolean })[]
}
