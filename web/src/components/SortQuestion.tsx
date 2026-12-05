import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { httpsCallable } from 'firebase/functions'
import { withRetryId } from '../lesson/retryId'
import { functions } from '../site'
import { Ui } from '../lesson/Blocks'
import { Markdown } from '../lesson/Rich'
import { shuffle } from '../shuffle'
import { moveSentence } from '../sortRules'
import type { QuestionState } from '../lesson/answers'
import type { Question } from '../lesson/types'

type SortState = Omit<QuestionState, 'result'> & {
  result: QuestionState['result'] | 'correct3'
  correct?: { order?: string[] }
  // After each attempt (as drag and drop, D-70): which places were right, the sentences that stay
  // in their places, and how many attempts there are.
  marks?: boolean[]
  locked?: (string | null)[]
  attemptsAllowed?: number
}

// Where the sentences start: the order the service gave this student (never the right one), or for
// a teacher trying the lesson, a shuffle of their own.
export function sortStartOrder(q: Question, uid: string): string[] {
  const ids = (q.items || []).map((it) => it.id)
  if (q.start && q.start.length === ids.length && q.start.every((id) => ids.includes(id))) return q.start
  return shuffle(ids, `${uid}:${q.id}`)
}

// The list of sentences, one below the other (REQ-4.34, D-111): a sentence is dragged up or down by
// its handle (with a mouse or a finger), or moved with its arrow buttons (keyboard and screen
// readers too). Used in lessons and in exams.
export function SortList({ q, order, fixed = [], marks = [], disabled = false, onChange }: { q: Question; order: string[]; fixed?: boolean[]; marks?: (boolean | null)[]; disabled?: boolean; onChange: (order: string[]) => void }) {
  const { t } = useTranslation()
  const [dragging, setDragging] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  const text = (id: string) => (q.items || []).find((it) => it.id === id)?.text || ''
  const nextFree = (i: number, step: number) => {
    for (let k = i + step; k >= 0 && k < order.length; k += step) if (!fixed[k]) return k
    return -1
  }
  const move = (from: number, to: number, announce = false) => {
    const next = moveSentence(order, fixed, from, to)
    if (next === order) return
    onChange(next)
    if (announce) setSaid(t('sort.moved', { place: to + 1, count: order.length }))
  }
  // Dragging with pointer events works with a mouse and on touch screens alike.
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-sort-place]') as HTMLElement | null
    if (!row) return
    const to = Number(row.dataset.sortPlace)
    const from = order.indexOf(dragging)
    if (to !== from) move(from, to)
  }
  return (
    <>
      <ol className="sort-list">
        {order.map((id, i) => {
          const locked = !!fixed[i]
          const mark = marks[i] === true ? ' right' : marks[i] === false ? ' wrong' : ''
          return (
            <li key={id} data-sort-place={i} className={`sort-row${locked ? ' right locked' : mark}${dragging === id ? ' dragging' : ''}`}>
              <span
                className="sort-handle"
                role="presentation"
                title={disabled || locked ? undefined : t('sort.handle', { sentence: text(id) })}
                onPointerDown={(e) => {
                  if (disabled || locked) return
                  e.preventDefault()
                  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
                  setDragging(id)
                }}
                onPointerMove={onPointerMove}
                onPointerUp={() => setDragging(null)}
                onPointerCancel={() => setDragging(null)}
              >
                {disabled || locked ? '' : '⠿'}
              </span>
              <span className="sort-number" aria-hidden="true">
                {i + 1}
              </span>
              <span className="sort-text">
                <span className="visually-hidden">{t('sort.place', { place: i + 1 })}: </span>
                <Markdown text={text(id)} inline />
              </span>
              {!disabled && !locked && (
                <span className="sort-arrows">
                  <button type="button" className="sort-arrow" aria-label={t('sort.up', { sentence: text(id) })} disabled={nextFree(i, -1) < 0} onClick={() => move(i, nextFree(i, -1), true)}>
                    ▲
                  </button>
                  <button type="button" className="sort-arrow" aria-label={t('sort.down', { sentence: text(id) })} disabled={nextFree(i, 1) < 0} onClick={() => move(i, nextFree(i, 1), true)}>
                    ▼
                  </button>
                </span>
              )}
            </li>
          )
        })}
      </ol>
      <p className="visually-hidden" aria-live="polite">
        {said}
      </p>
    </>
  )
}

// A sorting question in a lesson (REQ-4.34, D-111), checked like drag and drop (D-70): after each
// attempt, sentences in their right place turn green and stay; the others can be moved again.
export function SortQuestion({ q, state: rawState, lessonId, label, uid, trying, onState }: { q: Question; state: QuestionState | undefined; lessonId: string; label: string; uid: string; trying: boolean; onState: (s: QuestionState) => void }) {
  const { t } = useTranslation()
  const state = rawState as SortState | undefined
  const attemptsMade = state?.attempts?.length ?? 0
  const last = (state?.attempts?.[attemptsMade - 1] as string[] | undefined) || null
  const finished = !!state?.result
  const allowed = state?.attemptsAllowed ?? Math.max(2, (q.items || []).length - 2)
  const startKey = JSON.stringify(last)
  const [order, setOrder] = useState<string[]>(() => last || sortStartOrder(q, uid))
  // After an attempt, the sentences stay where the student put them; the wrong places stay red
  // until the student moves something.
  const [moved, setMoved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false
      return
    }
    setOrder(last || sortStartOrder(q, uid))
    setMoved(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startKey])

  const fixed = order.map((id, i) => !finished && !!state?.locked && state.locked[i] === id)
  const marks = finished ? (state?.marks || []) : !moved && state?.marks ? state.marks : []
  const text = (id: string) => (q.items || []).find((it) => it.id === id)?.text || ''

  async function check() {
    setProblem(null)
    setBusy(true)
    try {
      const call = httpsCallable<unknown, { state: QuestionState }>(functions, trying ? 'tryAnswer' : 'answer')
      const r = trying ? await call({ lessonId, questionId: q.id, value: order, before: rawState }) : await withRetryId(`${lessonId}/${q.id}`, order, (requestId) => call({ lessonId, questionId: q.id, value: order, requestId }))
      onState(r.data.state)
    } catch {
      setProblem(t('q.problem.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={`block-question${finished ? ' answered' : ''}`}>
      <span className="block-label">
        <Ui>{label}</Ui>
      </span>
      <Markdown text={q.prompt} />
      <SortList
        q={q}
        order={finished && last ? last : order}
        fixed={fixed}
        marks={marks}
        disabled={finished || busy}
        onChange={(o) => {
          setOrder(o)
          setMoved(true)
          setProblem(null)
        }}
      />
      {!finished && (
        <>
          <p className="muted small-note">
            <Ui>{t('sort.howTo')}</Ui> <Ui>{t('drag.attemptsLeft', { count: allowed - attemptsMade })}</Ui>
          </p>
          {attemptsMade > 0 && state?.marks && (
            <div className="feedback hint">
              <span className="feedback-title">
                <Ui>{t('sort.someWrong', { count: state.marks.filter((m) => !m).length })}</Ui>
              </span>
              {state.hint && <Markdown text={state.hint} />}
            </div>
          )}
          <button type="button" className="button primary check-button" disabled={busy} onClick={() => void check()}>
            <Ui>{busy ? t('q.checking') : t('q.check')}</Ui>
          </button>
          {problem && (
            <p className="answer-problem" role="alert">
              <Ui>{problem}</Ui>
            </p>
          )}
        </>
      )}
      {finished && (
        <div className={`feedback ${state?.result === 'wrong' ? 'solution' : 'correct'}`}>
          <span className="feedback-title">
            <Ui>
              {state?.result === 'correct1'
                ? t('q.correct')
                : state?.result === 'correct2'
                  ? t('q.correctSecond')
                  : state?.result === 'correct3'
                    ? t('drag.correctLater')
                    : t('q.fullSolution')}
            </Ui>
          </span>
          {state?.result === 'wrong' && state.correct?.order && (
            <div className="correct-line">
              <Ui>{t('sort.theRightOrder')}</Ui>
              <ol className="sort-solution">
                {state.correct.order.map((id) => (
                  <li key={id}>
                    <Markdown text={text(id)} inline />
                  </li>
                ))}
              </ol>
            </div>
          )}
          {state?.whyRight && <Markdown text={state.whyRight} />}
          {state?.solution && <Markdown text={state.solution} />}
        </div>
      )}
    </section>
  )
}
