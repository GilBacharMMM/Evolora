import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { httpsCallable } from 'firebase/functions'
import { withRetryId } from './retryId'
import { functions } from '../site'
import { Markdown } from './Rich'
import { QuestionImage, Ui } from './Blocks'
import type { Question } from './types'
import { isFinished, looksLikeNumber, type CheckAgainState, type QuestionState } from './answers'
import { useDraft } from '../drafts'

export type { QuestionState }

// A question in the lesson player, checked by the checking service in the cloud (D-17):
// 2 attempts, a hint after the 1st wrong answer, the full solution after the 2nd, then a
// check-again question (REQ-4.16, 4.17, 4.22, 6.3). Open questions are saved for the teacher.

type Problem = 'notNumber' | 'chooseOne' | 'offline' | 'failed' | 'emptyAnswer' | 'locked' | 'checkedMeanwhile' | null

function problemOf(e: unknown): Problem {
  const code = (e as { code?: string }).code || ''
  if (code === 'functions/invalid-argument') return 'notNumber'
  // The lesson was locked after this page opened, for example by an exam (D-133).
  if (code === 'functions/failed-precondition' && /^locked/.test((e as { message?: string }).message || '')) return 'locked'
  if (code === 'functions/unavailable' || code === 'functions/deadline-exceeded' || code === 'functions/internal' || !navigator.onLine) return 'offline'
  return 'failed'
}

// The id lets the answer box point to its error message, so screen readers read it with the box (REQ-12.9).
function ProblemLine({ problem, id }: { problem: Problem; id?: string }) {
  const { t } = useTranslation()
  if (!problem) return null
  return (
    <p role="alert" className="answer-problem" id={id}>
      <Ui>{t(`q.problem.${problem}`)}</Ui>
    </p>
  )
}

// Choices or a number box, with a "Check" button.
function AnswerForm({
  kind,
  choices,
  multiple,
  unit,
  name,
  finished,
  lastAnswer,
  correctChoices,
  onSubmit,
  draftKey,
}: {
  kind: 'choice' | 'number'
  choices: { id: string; text: string }[]
  multiple: boolean
  unit: string | null
  name: string
  finished: boolean
  lastAnswer: unknown
  correctChoices: string[] | null
  onSubmit: (value: unknown) => Promise<void>
  // Where a half-typed number is kept (REQ-3.5, drafts.ts).
  draftKey: string
}) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<string[]>([])
  const [typed, setTyped, clearTyped] = useDraft(kind === 'number' && !finished ? draftKey : null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem>(null)
  const shownPicked = finished && Array.isArray(lastAnswer) ? (lastAnswer as string[]) : picked

  async function submit(e: FormEvent) {
    e.preventDefault()
    setProblem(null)
    let value: unknown
    if (kind === 'choice') {
      if (picked.length === 0) return setProblem('chooseOne')
      value = picked
    } else {
      if (!looksLikeNumber(typed)) return setProblem('notNumber')
      value = typed.trim()
    }
    setBusy(true)
    try {
      await onSubmit(value)
      setPicked([])
      clearTyped()
    } catch (err) {
      setProblem(problemOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="answer-form" onSubmit={submit}>
      {kind === 'choice' ? (
        <fieldset className="choices" disabled={finished || busy} aria-label={t('lesson.chooseAnswer')}>
          <legend className="visually-hidden">{t('lesson.chooseAnswer')}</legend>
          {multiple && (
            <p className="hint-line">
              <Ui>{t('lesson.chooseAll')}</Ui>
            </p>
          )}
          {choices.map((c) => {
            const isRight = correctChoices?.includes(c.id)
            return (
              <label key={c.id} className={`choice${isRight ? ' right' : ''}`}>
                <input
                  type={multiple ? 'checkbox' : 'radio'}
                  name={name}
                  value={c.id}
                  checked={shownPicked.includes(c.id)}
                  onChange={(e) => {
                    setProblem(null)
                    if (multiple) setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))
                    else setPicked([c.id])
                  }}
                />
                <Markdown text={c.text} inline />
                {isRight && (
                  <span className="right-mark">
                    <Ui>{t('q.rightAnswer')}</Ui>
                  </span>
                )}
              </label>
            )
          })}
        </fieldset>
      ) : (
        <label className="number-answer">
          <Ui>{t('lesson.yourAnswer')}</Ui>
          <span className="number-row">
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              autoComplete="off"
              disabled={finished || busy}
              value={finished ? String(lastAnswer ?? '') : typed}
              aria-invalid={problem === 'notNumber' || undefined}
              aria-describedby={problem ? `${name}-problem` : undefined}
              onChange={(e) => {
                setProblem(null)
                setTyped(e.target.value)
              }}
            />
            {unit && <span>{unit}</span>}
          </span>
        </label>
      )}
      <ProblemLine problem={problem} id={`${name}-problem`} />
      {!finished && (
        <button type="submit" className="button primary check-button" disabled={busy}>
          <Ui>{busy ? t('q.checking') : t('q.check')}</Ui>
        </button>
      )}
    </form>
  )
}

function correctText(kind: 'choice' | 'number', correct: QuestionState['correct'], choices: { id: string; text: string }[], unit: string | null) {
  if (!correct) return ''
  if (kind === 'number') return `${correct.number}${unit ? ` ${unit}` : ''}`
  return (correct.choices || []).map((id) => choices.find((c) => c.id === id)?.text || '').join(' · ')
}

export function QuestionCard({
  q,
  state,
  lessonId,
  onState,
  label,
  trying = false,
  beforeAnswer = null,
}: {
  q: Question
  state: QuestionState | undefined
  lessonId: string
  onState: (s: QuestionState) => void
  label: string
  // A teacher trying the lesson (REQ-5.32): checked the same way, nothing saved.
  trying?: boolean
  // Shown between the question and the answer box: the last answer sent back for corrections (D-77).
  beforeAnswer?: ReactNode
}) {
  const { t } = useTranslation()
  const [tipsOpen, setTipsOpen] = useState(false)
  const [openTip, setOpenTip] = useState<number | null>(null)
  // A half-typed open answer is kept as a draft (REQ-3.5, REQ-12.2).
  const [openText, setOpenText, clearOpenText] = useDraft(q.kind === 'open' && !state?.result ? `${lessonId}.${q.id}.open` : null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem>(null)
  const answer = httpsCallable<{ lessonId: string; questionId: string; value: unknown; checkAgain?: boolean; before?: QuestionState; requestId?: string }, { state: QuestionState }>(
    functions,
    trying ? 'tryAnswer' : 'answer',
  )
  const tip = httpsCallable(functions, 'openTip')
  // Editing a written answer until the teacher checks it (Gil, 2026-12-15, D-140).
  const [editing, setEditing] = useState<string | null>(null)
  const checkedByTeacher = (s: QuestionState | undefined) => {
    const x = s as (QuestionState & { graded?: boolean; markup?: string | null; teacherComment?: string | null; teacherAudio?: string | null }) | undefined
    return !!(x?.graded || x?.markup || x?.teacherComment || x?.teacherAudio)
  }

  const st = state
  const result = st?.result ?? null
  const mainFinished = Boolean(result)
  const lastMain = st?.attempts?.[st.attempts.length - 1]
  const ca = st?.checkAgain

  async function send(value: unknown, checkAgain = false) {
    const r = trying
      ? await answer({ lessonId, questionId: q.id, value, checkAgain, before: state })
      : await withRetryId(`${lessonId}/${q.id}/${checkAgain}`, value, (requestId) => answer({ lessonId, questionId: q.id, value, checkAgain, requestId }))
    if (r.data.state) onState(r.data.state)
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault()
    setProblem(null)
    if (!editing?.trim()) return setProblem('emptyAnswer')
    setBusy(true)
    try {
      const r = await httpsCallable<{ lessonId: string; questionId: string; value: string }, { state: QuestionState }>(functions, 'editAnswer')({ lessonId, questionId: q.id, value: editing })
      onState({ ...(state as QuestionState), ...r.data.state })
      setEditing(null)
    } catch (err) {
      const message = (err as { message?: string }).message || ''
      // The teacher checked the answer meanwhile (D-140): it can't be edited any more.
      if (/^checked/.test(message)) {
        setEditing(null)
        return setProblem('checkedMeanwhile')
      }
      if (/^invalid-answer/.test(message)) return setProblem('emptyAnswer')
      setProblem(problemOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function sendOpen(e: FormEvent) {
    e.preventDefault()
    if (editing !== null) return saveEdit(e)
    setProblem(null)
    if (!openText.trim()) return setProblem('emptyAnswer')
    setBusy(true)
    try {
      await send(openText)
      clearOpenText()
    } catch (err) {
      setProblem(problemOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={`block-question${isFinished(st) ? ' answered' : ''}`} aria-label={label}>
      <Ui className="block-label">{label}</Ui>
      <Markdown text={q.prompt} className="question-prompt" />
      <QuestionImage q={q} />
      {beforeAnswer}

      {(q.kind === 'choice' || q.kind === 'number') && (
        <AnswerForm
          kind={q.kind}
          choices={q.choices}
          multiple={q.multipleCorrect}
          unit={q.unit}
          name={q.id}
          finished={mainFinished}
          lastAnswer={lastMain}
          correctChoices={q.kind === 'choice' ? (result === 'correct1' || result === 'correct2' ? (lastMain as string[]) : st?.correct?.choices || null) : null}
          onSubmit={(v) => send(v)}
          draftKey={`${lessonId}.${q.id}.main`}
        />
      )}

      {q.kind === 'open' && (
        <form className="open-answer" onSubmit={sendOpen}>
          <label>
            <Ui>{t('lesson.yourAnswer')}</Ui>
            <textarea
              rows={4}
              dir="auto"
              disabled={(mainFinished && editing === null) || busy}
              value={editing !== null ? editing : mainFinished ? String(lastMain ?? '') : openText}
              onChange={(e) => (editing !== null ? setEditing(e.target.value) : setOpenText(e.target.value))}
              aria-invalid={problem === 'emptyAnswer' || undefined}
              aria-describedby={problem ? `${q.id}-open-problem` : undefined}
            />
          </label>
          <ProblemLine problem={problem} id={`${q.id}-open-problem`} />
          {!mainFinished && (
            <button type="submit" className="button primary check-button" disabled={busy}>
              <Ui>{t('q.send')}</Ui>
            </button>
          )}
          {/* Until the teacher checks it, the student can edit the answer as often as they like (D-140). */}
          {!trying && result === 'pending' && !checkedByTeacher(st) && (
            <div className="button-row">
              {editing === null ? (
                // key: a different button from "Save the answer", so this press doesn't also send the form.
                <button key="edit" type="button" className="button secondary edit-answer" onClick={(e) => { e.preventDefault(); setEditing(String(lastMain ?? '')) }}>
                  <Ui>{t('q.editAnswer')}</Ui>
                </button>
              ) : (
                <>
                  <button key="save" type="submit" className="button primary save-edit" disabled={busy}>
                    <Ui>{t('q.saveEdit')}</Ui>
                  </button>
                  <button key="cancel" type="button" className="button secondary" disabled={busy} onClick={() => { setEditing(null); setProblem(null) }}>
                    <Ui>{t('q.cancelEdit')}</Ui>
                  </button>
                </>
              )}
            </div>
          )}
        </form>
      )}

      {q.kind === 'audio' && (
        <p className="hint-line">
          <Ui>{t('lesson.audioLater')}</Ui>
        </p>
      )}

      {/* Feedback on the answer (design language: no red for mistakes) */}
      {(result === 'correct1' || result === 'correct2') && (
        <div className="feedback correct" role="status">
          <Ui className="feedback-title">{result === 'correct1' ? t('q.correct') : t('q.correctSecond')}</Ui>
          {/* Why it's right; without it, the full solution (REQ-4.28) */}
          {st?.whyRight ? (
            <Markdown text={st.whyRight} className="why-right" />
          ) : st?.solution ? (
            <>
              <Ui className="feedback-subtitle">{t('q.fullSolution')}</Ui>
              <Markdown text={st.solution} className="why-right" />
            </>
          ) : null}
        </div>
      )}
      {/* Once the teacher has graded the answer, "your teacher will check it" goes away (REQ-5.12). */}
      {result === 'pending' && !(st as { graded?: boolean } | undefined)?.graded && (
        <p className="feedback saved" role="status">
          <Ui>{t('q.savedForTeacher')}</Ui>
        </p>
      )}
      {!result && st?.hint !== undefined && (st?.attempts?.length ?? 0) === 1 && (
        <div className="feedback hint" role="status">
          <Ui className="feedback-title">{t('q.tryAgain')}</Ui>
          {st.hint && <Markdown text={st.hint} />}
        </div>
      )}
      {result === 'wrong' && (
        <div className="feedback solution" role="status">
          <Ui className="feedback-title">{t('q.fullSolution')}</Ui>
          {st?.solution && <Markdown text={st.solution} />}
          {q.kind === 'number' && st?.correct && (
            <p className="correct-line">
              <Ui>{t('q.theCorrectAnswer')}</Ui> <bdi dir="ltr">{correctText('number', st.correct, q.choices, q.unit)}</bdi>
            </p>
          )}
        </div>
      )}

      {ca && <CheckAgainCard ca={ca} onSubmit={(v) => send(v, true)} fallbackHint={st?.hint ?? null} draftKey={`${lessonId}.${q.id}.again`} />}

      {q.tips.length > 0 && (
        <div className="tips">
          <button type="button" className="link-button" onClick={() => setTipsOpen((v) => !v)} aria-expanded={tipsOpen}>
            <Ui>{t('lesson.tipsLink')}</Ui>
          </button>
          {tipsOpen && (
            <div className="tips-box">
              {q.tips.map((tp, i) => (
                <div key={i} className="tip">
                  <button
                    type="button"
                    className="tip-title"
                    aria-expanded={openTip === i}
                    onClick={() => {
                      const opening = openTip !== i
                      setOpenTip(opening ? i : null)
                      // Noted for the teacher (REQ-6.15); never changes the grade.
                      if (opening && !trying) void tip({ lessonId, questionId: q.id, tip: i }).catch(() => {})
                    }}
                  >
                    {tp.title}
                  </button>
                  {openTip === i && <Markdown text={tp.text} className="tip-text" />}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function CheckAgainCard({ ca, onSubmit, fallbackHint, draftKey }: { ca: CheckAgainState; onSubmit: (v: unknown) => Promise<void>; fallbackHint: string | null; draftKey: string }) {
  const { t } = useTranslation()
  const q = ca.question
  const last = ca.attempts[ca.attempts.length - 1]
  const finished = Boolean(ca.result)
  const correctChoices = q.kind === 'choice' ? (ca.result === 'correct1' || ca.result === 'correct2' ? (last as string[]) : ca.correct?.choices || null) : null
  return (
    <section className="check-again">
      <Ui className="block-label">{t('q.checkAgain')}</Ui>
      <p className="hint-line">
        <Ui>{t('q.checkAgainExplain')}</Ui>
      </p>
      <Markdown text={q.prompt} className="question-prompt" />
      <AnswerForm kind={q.kind} choices={q.choices} multiple={q.multipleCorrect} unit={q.unit} name={q.id} finished={finished} lastAnswer={last} correctChoices={correctChoices} onSubmit={onSubmit} draftKey={draftKey} />
      {(ca.result === 'correct1' || ca.result === 'correct2') && (
        <div className="feedback correct" role="status">
          <Ui className="feedback-title">{t('q.correct')}</Ui>
          {/* Its own explanation, or else only its correct answer (REQ-4.28) */}
          {ca.whyRight ? (
            <Markdown text={ca.whyRight} className="why-right" />
          ) : ca.correct ? (
            <p className="correct-line">
              <Ui>{t('q.theCorrectAnswer')}</Ui>{' '}
              {q.kind === 'number' ? <bdi dir="ltr">{correctText('number', ca.correct, q.choices, q.unit)}</bdi> : <bdi>{correctText('choice', ca.correct, q.choices, q.unit)}</bdi>}
            </p>
          ) : null}
        </div>
      )}
      {!ca.result && ca.attempts.length === 1 && (
        <div className="feedback hint" role="status">
          <Ui className="feedback-title">{t('q.tryAgain')}</Ui>
          {(ca.hint || fallbackHint) && <Markdown text={(ca.hint || fallbackHint) as string} />}
        </div>
      )}
      {ca.result === 'wrong' && (
        <>
          <div className="feedback solution" role="status">
            {q.kind === 'number' && ca.correct && (
              <p className="correct-line">
                <Ui>{t('q.theCorrectAnswer')}</Ui> <bdi dir="ltr">{correctText('number', ca.correct, q.choices, q.unit)}</bdi>
              </p>
            )}
            {ca.solution && <Markdown text={ca.solution} />}
          </div>
          <p className="feedback teacher" role="status">
            <Ui>{t('q.teacherTold')}</Ui>
          </p>
        </>
      )}
    </section>
  )
}
