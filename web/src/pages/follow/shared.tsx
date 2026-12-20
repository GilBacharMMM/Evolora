// Parts shared by the teacher's screens for following a class (system-design 2.7): the types of what
// the checking service sends, and pieces several screens use.

import { useCallback, useEffect, useState } from 'react'
import type { Element } from '../../elements'
import { useTranslation } from 'react-i18next'
import { groupFlags } from '../../../../functions/shared/flagGroups.ts'
import { navigate } from '../../router'
import { BackButton } from '../../components/BackButton'
import type { LessonType } from '../../lesson/types'
import { call } from '../../api'

// The teacher's screens for following a class (stage 1, part 4, system-design 2.7):
// class dashboard with the progress map (REQ-5.10, 5.24), grade table with CSV (REQ-5.11),
// student page (REQ-5.28, 5.25, 5.19), one lesson's results with changing scores and sending back
// (REQ-5.15, 5.14), and the grading page (REQ-5.12, 5.13).


// 'optionalNotDone' and 'excused': a level 3 lesson not finished (D-120), or one the student was
// excused from (D-121; hidden: taken off the student's pages).
export type Cell = { kind: 'notDone' | 'pending' | 'grade' | 'doneNoGrade' | 'notForLevel' | 'summaryDone' | 'summaryNotDone' | 'optionalNotDone' | 'excused'; hidden?: boolean; noAverage?: boolean; percent: number | null; started: boolean; waiting: number; tips: number; sentBack?: 'review' | 'corrections' | null; sentBackCount?: number; time?: LessonTime | null; due?: number | null; late?: boolean }

// Time on a lesson (REQ-5.33).
export type LessonTime = { totalMs: number; netMs: number; awayCount: number; awayMs: number }

interface CourseInfo {
  courseId: string
  title: string
  language: string
  order: string[]
  middle: number
  archived?: boolean
  items: { lessonId: string; title: string; type: LessonType; practice: { lessonId: string; title: string; type: LessonType }[] }[]
}

interface StudentRow {
  id: string
  name: string
  email: string
  level: number
  courseIds: string[]
  lessonIds: string[]
  cells: Record<string, Cell>
  positions: Record<string, { done: number; current: string | null; working: boolean; total?: number }>
  average: number | null
  openFlags: number
  // Answers sent back for corrections, per course, and the courses where it reached the class's number (REQ-5.34).
  sentBackTotals?: Record<string, number>
  sentBackWarnings?: string[]
  // Lessons in which the student was away a lot (REQ-5.33).
  awayLessons?: string[]
  lastWorked: number | null
  status: 'red' | 'orange' | 'yellow' | 'green'
  star: boolean
  // A suggested level (REQ-5.18), or null, with the reasons for it (D-98).
  suggestion?: number | null
  suggestionReasons?: LevelReason[] | null
}

// Why Evolora suggests a level change (REQ-5.18, D-98).
export type LevelReason = { why: 'gradesTop' | 'gradesBottom' | 'ahead' | 'behind' | 'flags'; average?: number; courseId?: string; courseTitle?: string; by?: number; count?: number }

export function reasonText(r: LevelReason, t: (k: string, o?: Record<string, unknown>) => string) {
  if (r.why === 'gradesTop') return t('follow.reasonTop', { average: r.average })
  if (r.why === 'gradesBottom') return t('follow.reasonBottom', { average: r.average })
  if (r.why === 'ahead') return t('follow.reasonAhead', { by: r.by, course: r.courseTitle || r.courseId })
  if (r.why === 'behind') return t('follow.reasonBehind', { by: r.by, course: r.courseTitle || r.courseId })
  return t('follow.reasonFlags', { count: r.count })
}

export interface Flag {
  id: string
  uid: string
  studentName: string
  lessonId: string | null
  lessonTitle: string | null
  questionId: string
  topicName: string | null
  kind: 'checkAgainWrong' | 'minimumNotReached' | 'examWrong' | 'awayALot' | 'dragWrong' | 'blanksWrong' | 'matchWrong' | 'sortWrong' | 'levelMixed' | 'level3Skipped'
  // For 'level3Skipped' (D-120): whether the teacher excused the student when clearing it (D-121).
  excused?: 'open' | 'hide' | null
  awayCount?: number | null
  // For 'levelMixed': the reasons that disagree (D-98).
  reasons?: LevelReason[] | null
  alsoMinimum: boolean
  open: boolean
  createdAt: number | null
  clearedAt: number | null
  clearNote: string | null
}

export interface Overview {
  name: string
  color: string
  element?: Element | null
  teacherNames: string[]
  sentBackWarnAt?: number
  awayWarnAt?: number
  courses: CourseInfo[]
  lessons: Record<string, { title: string; type: LessonType; language: string; level?: number }>
  columns: string[]
  openings: { id: string; lessonId: string; everyone: boolean; studentIds: string[] }[]
  students: StudentRow[]
  // Removed students (REQ-5.4): their page and work stay open to the teacher.
  removedStudents?: StudentRow[]
  flags: Flag[]
  csv: string
}

function useOverview(classId: string) {
  const [data, setData] = useState<Overview | null>(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(async () => {
    try {
      setData(await call<Overview>('classOverview', { classId }))
    } catch {
      setFailed(true)
    }
  }, [classId])
  useEffect(() => {
    void load()
  }, [load])
  return { data, failed, reload: load }
}

function Loading() {
  const { t } = useTranslation()
  return <p className="loading">{t('common.loading')}</p>
}

function NotYours() {
  const { t } = useTranslation()
  return (
    <main className="page narrow">
      <BackButton />
      <div className="card message-card">
        <p>{t('teacher.classNotYours')}</p>
      </div>
    </main>
  )
}

export function StatusBadge({ status, star }: { status: StudentRow['status']; star?: boolean }) {
  const { t } = useTranslation()
  const icon =
    status === 'red' ? (
      <path d="M6 3v18 M6 4h11l-2.5 4L17 12H6" />
    ) : status === 'orange' ? (
      <path d="M12 5v10 M7 11l5 5 5-5" />
    ) : status === 'yellow' ? (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v5l3 2" />
      </>
    ) : (
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    )
  return (
    <span className="status-cell">
      <span className={`badge badge-${status}`}>
        <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          {icon}
        </svg>
        {t(`follow.status.${status}`)}
      </span>
      {star && (
        <span className="star" title={t('follow.ahead')}>
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1-4.5-4.2 6.1-.8z" fill="currentColor" />
          </svg>
          <span className="visually-hidden">{t('follow.ahead')}</span>
        </span>
      )}
    </span>
  )
}

function when(ms: number | null, lang: string) {
  if (!ms) return '—'
  return new Date(ms).toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

// Many answers sent back for corrections in a course (REQ-5.34, D-75): a sign and words, not only a colour.
function SentBackWarning({ n }: { n: number }) {
  const { t } = useTranslation()
  return (
    <span className="sent-back-warning" role="note">
      <span aria-hidden="true">⚠</span> {t('follow.sentBackWarning', { count: n })}
    </span>
  )
}

// Where the student is in a course (REQ-5.24): a mark for every lesson (done, working on, not yet)
// and the title of the current lesson.
function ProgressMap({ course, student, lessons }: { course: CourseInfo; student: StudentRow; lessons: Overview['lessons'] }) {
  const { t } = useTranslation()
  const pos = student.positions[course.courseId]
  return (
    <div className="progress-map">
      <div className="map-marks" aria-hidden="true">
        {/* Summaries, teaching materials and level 3 lessons are not required, so they are not on the map (REQ-4.36, 4.37, D-120). */}
        {course.order.filter((l) => student.cells[l]?.kind !== 'notForLevel' && lessons[l]?.type !== 'summary' && lessons[l]?.type !== 'materials' && lessons[l]?.level !== 3 && !student.cells[l]?.noAverage).map((l) => {
          const c = student.cells[l]
          const state = c && c.kind !== 'notDone' ? 'done' : l === pos.current && pos.working ? 'working' : 'ahead'
          return <span key={l} className={`map-mark map-${state}`} title={lessons[l]?.title} />
        })}
      </div>
      <span className="map-text">
        {t('follow.lessonsOf', { done: pos.done, total: pos.total ?? course.order.length })}
        {pos.current && (
          <>
            {' · '}
            {pos.working ? t('follow.workingOn') : t('follow.next')} <bdi>{lessons[pos.current]?.title}</bdi>
          </>
        )}
      </span>
    </div>
  )
}

// The student's level with − and + (REQ-5.10, 5.18); the change is saved at once.
export function LevelControl({ classId, studentId, level, name, onChange }: { classId: string; studentId: string; level: number; name: string; onChange: () => Promise<void> }) {
  const { t } = useTranslation()
  const [value, setValue] = useState(level)
  const [busy, setBusy] = useState(false)
  useEffect(() => setValue(level), [level])
  const change = async (next: number) => {
    if (next < 1 || next > 3 || busy) return
    setBusy(true)
    setValue(next)
    try {
      await call('setLevel', { classId, studentId, level: next })
      await onChange()
    } catch {
      setValue(level)
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className="level-control">
      <button type="button" className="level-button" aria-label={t('follow.levelDown', { name })} disabled={busy || value <= 1} onClick={() => void change(value - 1)}>
        −
      </button>
      <span className="level-value">{value}</span>
      <button type="button" className="level-button" aria-label={t('follow.levelUp', { name })} disabled={busy || value >= 3} onClick={() => void change(value + 1)}>
        +
      </button>
    </span>
  )
}

function flagText(f: Flag, t: (k: string, o?: Record<string, unknown>) => string) {
  if (f.kind === 'examWrong') return t('follow.flagExam', { question: f.questionId })
  if (f.kind === 'blanksWrong') return t('follow.flagBlanks', { question: f.questionId })
  if (f.kind === 'dragWrong') return t('follow.flagDrag', { question: f.questionId })
  if (f.kind === 'matchWrong') return t('follow.flagMatch', { question: f.questionId })
  if (f.kind === 'sortWrong') return t('follow.flagSort', { question: f.questionId })
  if (f.kind === 'awayALot') return t('follow.flagAway', { count: f.awayCount ?? 0 })
  if (f.kind === 'level3Skipped') return t('follow.flagLevel3')
  if (f.kind === 'levelMixed') return t('follow.flagLevelMixed', { reasons: (f.reasons || []).map((r) => reasonText(r, t)).join('; ') })
  return f.kind === 'checkAgainWrong' ? t('follow.flagCheckAgain', { question: f.questionId }) : t('follow.flagMinimum', { topic: f.topicName || '' })
}

// Open red flags, each saying which question or topic caused it, with "Clear" and a note (REQ-5.19).
// Red flags about one question, which can be opened next to the lesson (REQ-5.40).
const QUESTION_FLAGS = new Set<Flag['kind']>(['checkAgainWrong', 'examWrong', 'dragWrong', 'blanksWrong', 'matchWrong', 'sortWrong'])
export const showsQuestion = (f: Flag) => !!f.lessonId && !!f.questionId && QUESTION_FLAGS.has(f.kind)

export interface SideLesson {
  lessonId: string
  questionId: string
}

// The lesson opened next to the red flags (REQ-5.40, Gil 2026-12-14): the teacher presses a red-flagged
// question and the lesson shows beside the page, at that question. Closing it brings the page back to full width.
export function WithLessonSide({ classId, side, onClose, children }: { classId: string; side: SideLesson | null; onClose: () => void; children: React.ReactNode }) {
  const { t } = useTranslation()
  if (!side) return <>{children}</>
  return (
    <div className="lesson-side-by-side">
      {children}
      <aside className="lesson-side" aria-label={t('follow.lessonSide')}>
        <button type="button" className="button secondary small lesson-side-close" onClick={onClose}>
          {t('follow.closeLessonSide')}
        </button>
        <iframe key={`${side.lessonId}-${side.questionId}`} title={t('follow.lessonSide')} src={`/lesson/${encodeURIComponent(side.lessonId)}?class=${encodeURIComponent(classId)}#question-${encodeURIComponent(side.questionId)}`} />
      </aside>
    </div>
  )
}

// Open red flags by importance (REQ-5.42, D-147): hard-question cards first, then one line per
// student and lesson. Each line or card has one Clear. `cards: false` (the student page) shows only
// lines; `inCards` marks the student's flags that are also in a class hard-question card.
export function OpenFlags({ classId, flags, onCleared, showStudent = true, onShow, cards = true, inCards }: { classId: string; flags: Flag[]; onCleared: () => Promise<void>; showStudent?: boolean; onShow?: (s: SideLesson) => void; cards?: boolean; inCards?: Set<string> }) {
  const { t, i18n } = useTranslation()
  const groups = groupFlags(flags, { cards })
  const Problem = ({ f }: { f: Flag }) => (
    <span className="flag-problem">
      {onShow && showsQuestion(f) ? (
        <button type="button" className="link-button flag-question" dir="auto" title={t('follow.showInLesson')} onClick={() => onShow({ lessonId: f.lessonId!, questionId: f.questionId })}>
          {flagText(f, t)}
        </button>
      ) : (
        flagText(f, t)
      )}
      {inCards?.has(f.id) && <span className="muted small-note"> ({t('follow.alsoHardQuestion')})</span>}
    </span>
  )
  return (
    <section className="card list-card-padded" aria-labelledby="flags-title">
      <h2 id="flags-title" className="section-title">
        {t('follow.openFlagsTitle')} ({groups.length})
      </h2>
      {groups.length === 0 && <p className="muted">{t('follow.noFlags')}</p>}
      <ul className="flag-list">
        {groups.map((g) =>
          g.type === 'question' ? (
            <li key={g.key} className="hard-question">
              <span className="badge badge-red">{t('follow.hardQuestion')}</span>
              <span className="flag-text">
                <span>
                  {g.lessonTitle && (
                    <>
                      <bdi>{g.lessonTitle}</bdi>:{' '}
                    </>
                  )}
                  {onShow ? (
                    <button type="button" className="link-button flag-question" dir="auto" title={t('follow.showInLesson')} onClick={() => onShow({ lessonId: g.lessonId, questionId: g.questionId })}>
                      {t('follow.hardQuestionText', { question: g.questionId, n: g.students })}
                    </button>
                  ) : (
                    t('follow.hardQuestionText', { question: g.questionId, n: g.students })
                  )}
                </span>
                <span className="muted small-note" dir="auto">
                  {[...new Map(g.flags.map((f) => [f.uid, f.studentName])).values()].join(', ')}
                </span>
              </span>
              <ClearFlag flagIds={g.flags.map((f) => f.id)} onCleared={onCleared} />
            </li>
          ) : (
            <li key={g.key}>
              <span className="badge badge-red">{t('follow.status.red')}</span>
              <span className="flag-text">
                {showStudent && (
                  <button type="button" className="link-button" dir="auto" onClick={() => navigate(`/teacher/class/${classId}/student/${g.uid}`)}>
                    {g.studentName}
                  </button>
                )}
                <span>
                  {g.lessonTitle && (
                    <>
                      <bdi>{g.lessonTitle}</bdi>:{' '}
                    </>
                  )}
                  {g.flags.map((f, i) => (
                    <span key={f.id}>
                      {i > 0 && '; '}
                      <Problem f={f} />
                    </span>
                  ))}
                </span>
                <span className="muted small-note">{when(g.at, i18n.language)}</span>
              </span>
              <ClearFlag flagIds={g.flags.map((f) => f.id)} onCleared={onCleared} excusable={g.flags.length === 1 && g.flags[0].kind === 'level3Skipped'} />
            </li>
          ),
        )}
      </ul>
    </section>
  )
}

// excusable: the red flag of a level 3 lesson not finished by its due date (D-120); clearing it can
// also excuse the student from the lesson, which stays open for them or disappears (D-121).
function ClearFlag({ flagId, flagIds, onCleared, excusable = false }: { flagId?: string; flagIds?: string[]; onCleared: () => Promise<void>; excusable?: boolean }) {
  const ids = flagIds ?? (flagId ? [flagId] : [])
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [excuse, setExcuse] = useState<'none' | 'open' | 'hide'>('none')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!open) {
    return (
      <button type="button" className="button secondary small" onClick={() => setOpen(true)}>
        {t('follow.clear')}
      </button>
    )
  }
  return (
    <form
      className="clear-form"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setFailed(false)
        try {
          // One flag: as before, with the level 3 excuse; a line or card: all its flags, one note (REQ-5.42).
          if (ids.length === 1) await call('clearFlag', { flagId: ids[0], note, excuse: excuse === 'none' ? null : excuse })
          else await call('clearFlags', { flagIds: ids, note })
          await onCleared()
        } catch {
          setFailed(true)
          setBusy(false)
        }
      }}
    >
      <label>
        <span>{t('follow.clearNote')}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} dir="auto" />
      </label>
      {excusable && (
        <fieldset className="excuse-choice">
          <legend>{t('follow.excuseTitle')}</legend>
          {(['none', 'open', 'hide'] as const).map((v) => (
            <label key={v} className="radio-line">
              <input type="radio" name={`excuse-${ids[0]}`} value={v} checked={excuse === v} onChange={() => setExcuse(v)} />
              <span>{t(`follow.excuse.${v}`)}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="button-row">
        <button type="submit" className="button primary" disabled={busy}>
          {t('follow.clearNow')}
        </button>
        <button type="button" className="button secondary" onClick={() => setOpen(false)}>
          {t('teacher.cancel')}
        </button>
      </div>
      {failed && <p className="notice" role="alert">{t('teacher.actionFailed')}</p>}
    </form>
  )
}

export function GradeCell({ cell }: { cell: Cell | undefined }) {
  const { t } = useTranslation()
  if (!cell) return <span className="muted">—</span>
  if (cell.kind === 'notForLevel') return <span className="grade-chip not-for-level">{t('follow.notForLevel')}</span>
  if (cell.kind === 'notDone') return <span className="grade-chip notdone">{t('follow.notDone')}</span>
  if (cell.kind === 'pending') return <span className="grade-chip pending">{t('follow.pending')}</span>
  if (cell.kind === 'doneNoGrade' || cell.kind === 'summaryDone') return <span className="grade-chip done">{t('status.done')}</span>
  // A summary not read: no grade, and not counted (REQ-4.36, D-113).
  if (cell.kind === 'summaryNotDone') return <span className="grade-chip summary-notdone">{t('follow.notDone')}</span>
  // A level 3 lesson not finished: no number, not counted (D-120); or the student was excused (D-121).
  if (cell.kind === 'optionalNotDone') return <span className="grade-chip summary-notdone">{t('follow.notDone')}</span>
  if (cell.kind === 'excused') return <span className="grade-chip summary-notdone">{t(cell.hidden ? 'follow.excusedHidden' : 'follow.excused')}</span>
  return (
    <span className="grade-chip graded" title={cell.noAverage ? t('follow.notInAverage') : undefined}>
      {cell.percent}%{cell.late ? ` (${t('status.late')})` : ''}
      {/* An optional line's grade isn't in the average (REQ-5.38, D-131). */}
      {cell.noAverage ? ` (${t('status.optional')})` : ''}
    </span>
  )
}

interface QuestionInfo {
  id: string
  kind: 'choice' | 'number' | 'open' | 'audio'
  prompt: string
  extra: boolean
  level: number | null
  topic: number
  topicName: string | null
  gradingInstructions: string | null
  image?: { file: string; caption: string; source: string; storagePath: string | null } | null
  choices: { id: string; text: string }[]
  unit: string | null
}

interface AnswerState {
  attempts: unknown[]
  result: string | null
  score: number | null
  graded: boolean
  changedByTeacher: boolean
  teacherComment: string | null
  markup?: string | null
  teacherAudio?: string | null
  audioUrl?: string | null
  checkAgain: { result: string | null } | null
}

interface Results {
  lessonId: string
  title: string
  language: string
  type: LessonType
  isExam?: boolean
  questions: QuestionInfo[]
  // The lesson's level, and the students who don't get it because of theirs (REQ-4.32).
  level?: number
  notForLevel?: { id: string; name: string; level: number }[]
  students: {
    id: string
    name: string
    cell: Cell
    states: Record<string, AnswerState>
    sentBack: { mode: 'review' | 'corrections'; questionIds: string[]; done: boolean } | null
    submitted?: boolean
    released?: boolean
    earlier: Record<string, number>
    // The last answer before it was sent back for corrections (D-77)
    previous?: Record<string, { answer: string; markup: string | null; teacherComment: string | null; teacherAudio: string | null; audioUrl: string | null; score: number | null }>
  }[]
}

function useResults(classId: string, lessonId: string) {
  const [data, setData] = useState<Results | null>(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(async () => {
    try {
      setData(await call<Results>('lessonResults', { classId, lessonId }))
    } catch {
      setFailed(true)
    }
  }, [classId, lessonId])
  useEffect(() => {
    void load()
  }, [load])
  return { data, failed, reload: load, setData }
}

export { call, useOverview, Loading, NotYours, when, SentBackWarning, ProgressMap, flagText, ClearFlag, useResults }

export type { CourseInfo, StudentRow, QuestionInfo, AnswerState, Results }
