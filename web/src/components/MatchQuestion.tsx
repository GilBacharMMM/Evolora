import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getDownloadURL, ref } from 'firebase/storage'
import { httpsCallable } from 'firebase/functions'
import { withRetryId } from '../lesson/retryId'
import { functions, storage } from '../site'
import { Ui } from '../lesson/Blocks'
import { Markdown } from '../lesson/Rich'
import { shuffle } from '../shuffle'
import type { QuestionState } from '../lesson/answers'
import type { MatchItem, Question } from '../lesson/types'

type MatchState = Omit<QuestionState, 'result'> & {
  result: QuestionState['result'] | 'correct3'
  correct?: { pairs?: string[] }
  // After each attempt (as drag and drop, D-70): which lines were right, the right ones that stay,
  // and how many attempts there are.
  marks?: boolean[]
  locked?: (string | null)[]
  attemptsAllowed?: number
}

type Line = { x1: number; y1: number; x2: number; y2: number; kind: 'mine' | 'right' | 'wrong' | 'solution' }

// A matching question (REQ-4.33, D-110): the student connects each item of the first list to its
// match in the second, by dragging a line from one to the other, or by clicking one and then the
// other (which also works with the keyboard and on touch screens). Both lists are shuffled for each
// student. In Hebrew and Arabic the first list is on the right (the page's direction does this).
// Checked like drag and drop: right lines turn green and stay, wrong ones turn red and go.
export function MatchQuestion({ q, state: rawState, lessonId, label, uid, trying, onState }: { q: Question; state: QuestionState | undefined; lessonId: string; label: string; uid: string; trying: boolean; onState: (s: QuestionState) => void }) {
  const { t } = useTranslation()
  const state = rawState as MatchState | undefined
  const left = q.left || []
  const right = q.right || []
  const leftShown = shuffle(left, `${uid}:${q.id}:first`)
  const rightShown = shuffle(right, `${uid}:${q.id}`)
  const locked = state?.locked || left.map(() => null)
  const [placed, setPlaced] = useState<(string | null)[]>(() => [...locked])
  const [picked, setPicked] = useState<{ side: 'left'; i: number } | { side: 'right'; id: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const finished = !!state?.result
  const attemptsMade = state?.attempts?.length ?? 0
  const allowed = state?.attemptsAllowed ?? Math.max(2, right.length - 2)
  const last = (state?.attempts?.[attemptsMade - 1] as string[] | undefined) || null
  const rightPairs = state?.correct?.pairs || null

  const lockedKey = JSON.stringify(state?.locked || null)
  useEffect(() => {
    setPlaced(state?.locked ? [...state.locked] : left.map(() => null))
    setPicked(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedKey])

  const indexOf = (id: string) => left.findIndex((x) => x.id === id)
  const itemText = (it: MatchItem | undefined) => (it ? it.text ?? it.image?.caption ?? '' : '')
  const rightItem = (id: string | null | undefined) => right.find((x) => x.id === id)

  // Connects first-list item i to the second-list item `id` (null removes its line). A second-list
  // item has one line only, so it leaves any other item it was connected to.
  const put = (i: number, id: string | null) => {
    if (finished || locked[i]) return
    if (id && locked.includes(id)) return
    setPlaced((p) => p.map((c, k) => (k === i ? id : id && c === id ? null : c)))
    setPicked(null)
    setProblem(null)
  }
  const clickLeft = (i: number) => {
    if (finished || locked[i]) return
    if (picked?.side === 'right') return put(i, picked.id)
    if (placed[i]) put(i, null)
    setPicked(picked?.side === 'left' && picked.i === i ? null : { side: 'left', i })
  }
  const clickRight = (id: string) => {
    if (finished || locked.includes(id)) return
    if (picked?.side === 'left') return put(picked.i, id)
    setPicked(picked?.side === 'right' && picked.id === id ? null : { side: 'right', id })
  }

  async function check() {
    setProblem(null)
    if (placed.some((c) => !c)) return setProblem(t('match.fillAll'))
    setBusy(true)
    try {
      const call = httpsCallable<unknown, { state: QuestionState }>(functions, trying ? 'tryAnswer' : 'answer')
      const r = trying ? await call({ lessonId, questionId: q.id, value: placed, before: rawState }) : await withRetryId(`${lessonId}/${q.id}`, placed, (requestId) => call({ lessonId, questionId: q.id, value: placed, requestId }))
      onState(r.data.state)
    } catch {
      setProblem(t('q.problem.failed'))
    } finally {
      setBusy(false)
    }
  }

  // The lines to draw, for each first-list item: what the student connected, the right ones that
  // stay, the wrong ones of the last attempt (until connected again), and when every attempt
  // failed, the right pairs.
  const pairs: { i: number; id: string; kind: Line['kind'] }[] = []
  left.forEach((_, i) => {
    if (finished) {
      if (state?.result === 'wrong' && rightPairs) pairs.push({ i, id: rightPairs[i], kind: last?.[i] === rightPairs[i] ? 'right' : 'solution' })
      else if (last?.[i]) pairs.push({ i, id: last[i], kind: 'right' })
      return
    }
    if (locked[i]) pairs.push({ i, id: locked[i]!, kind: 'right' })
    else if (placed[i]) pairs.push({ i, id: placed[i]!, kind: 'mine' })
    else if (state?.marks && last && state.marks[i] === false) pairs.push({ i, id: last[i], kind: 'wrong' })
  })
  const pairsKey = JSON.stringify(pairs)

  // Measuring where the items are, to draw the lines between their facing edges.
  const box = useRef<HTMLDivElement>(null)
  const leftEls = useRef<Record<number, HTMLElement | null>>({})
  const rightEls = useRef<Record<string, HTMLElement | null>>({})
  const [lines, setLines] = useState<Line[]>([])
  const measure = useCallback(() => {
    const root = box.current?.getBoundingClientRect()
    if (!root || !box.current) return
    // The lesson's text size zooms the whole lesson (REQ-6.17): the screen positions are zoomed, but
    // the lines are drawn inside the zoom, so the positions are scaled back (Gil, 2026-12-14).
    const scale = box.current.offsetWidth ? root.width / box.current.offsetWidth : 1
    const out: Line[] = []
    for (const p of JSON.parse(pairsKey) as typeof pairs) {
      const a = leftEls.current[p.i]?.getBoundingClientRect()
      const b = rightEls.current[p.id]?.getBoundingClientRect()
      if (!a || !b) continue
      const aFirst = a.left < b.left
      out.push({ x1: ((aFirst ? a.right : a.left) - root.left) / scale, y1: (a.top + a.height / 2 - root.top) / scale, x2: ((aFirst ? b.left : b.right) - root.left) / scale, y2: (b.top + b.height / 2 - root.top) / scale, kind: p.kind })
    }
    setLines(out)
  }, [pairsKey])
  useLayoutEffect(() => {
    measure()
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => measure())
    ro.observe(el)
    // The items too: a new text size can move them while the board keeps its size.
    for (const item of el.querySelectorAll('.match-item')) ro.observe(item)
    return () => ro.disconnect()
  }, [measure])

  const leftLabel = (it: MatchItem, i: number) => {
    const id = finished ? pairs.find((p) => p.i === i)?.id : locked[i] || placed[i]
    return id ? t('match.itemWith', { item: itemText(it), match: itemText(rightItem(id)) }) : t('match.itemEmpty', { item: itemText(it) })
  }

  return (
    <section className={`block-question${finished ? ' answered' : ''}`}>
      <span className="block-label">
        <Ui>{label}</Ui>
      </span>
      <Markdown text={q.prompt} />
      <div className="match-board" ref={box}>
        <svg className="match-lines" aria-hidden="true">
          {lines.map((l, k) => (
            <line key={k} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} className={`match-line ${l.kind}`} />
          ))}
        </svg>
        <ul className="match-list">
          {leftShown.map((it) => {
            const i = indexOf(it.id)
            const isLocked = !finished && !!locked[i]
            const mark = finished ? (pairs.find((p) => p.i === i)?.kind === 'solution' ? 'wrong' : 'right') : isLocked ? 'right' : ''
            return (
              <li key={it.id}>
                <button
                  type="button"
                  ref={(el) => {
                    leftEls.current[i] = el
                  }}
                  className={`match-item${picked?.side === 'left' && picked.i === i ? ' picked' : ''}${mark ? ` ${mark}` : ''}${placed[i] || isLocked ? ' connected' : ''}`}
                  aria-pressed={picked?.side === 'left' && picked.i === i}
                  aria-label={leftLabel(it, i)}
                  disabled={finished || isLocked}
                  draggable={!finished && !isLocked}
                  onClick={() => clickLeft(i)}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', `first:${i}`)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    const v = e.dataTransfer.getData('text/plain')
                    if (v.startsWith('second:')) put(i, v.slice(7))
                  }}
                >
                  <ItemView item={it} />
                </button>
              </li>
            )
          })}
        </ul>
        <div className="match-gap" />
        <ul className="match-list">
          {rightShown.map((it) => {
            const isLocked = !finished && locked.includes(it.id)
            return (
              <li key={it.id}>
                <button
                  type="button"
                  ref={(el) => {
                    rightEls.current[it.id] = el
                  }}
                  className={`match-item${picked?.side === 'right' && picked.id === it.id ? ' picked' : ''}${isLocked ? ' right' : ''}${placed.includes(it.id) ? ' connected' : ''}`}
                  aria-pressed={picked?.side === 'right' && picked.id === it.id}
                  aria-label={picked?.side === 'left' ? t('match.pick', { item: itemText(left[picked.i]) }) + ': ' + itemText(it) : itemText(it)}
                  disabled={finished || isLocked}
                  draggable={!finished && !isLocked}
                  onClick={() => clickRight(it.id)}
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', `second:${it.id}`)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    const v = e.dataTransfer.getData('text/plain')
                    if (v.startsWith('first:')) put(Number(v.slice(6)), it.id)
                  }}
                >
                  <ItemView item={it} />
                </button>
              </li>
            )
          })}
        </ul>
      </div>
      {!finished && (
        <>
          <p className="muted small-note">
            <Ui>{t('match.howTo')}</Ui> <Ui>{t('drag.attemptsLeft', { count: allowed - attemptsMade })}</Ui>
          </p>
          {attemptsMade > 0 && state?.marks && (
            <div className="feedback hint">
              <span className="feedback-title">
                <Ui>{t('match.someWrong', { count: state.marks.filter((m) => !m).length })}</Ui>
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
          {state?.result === 'wrong' && rightPairs && (
            <p className="correct-line">
              <Ui>{t('match.theRightPairs')}</Ui> <bdi>{left.map((it, i) => `${itemText(it)} – ${itemText(rightItem(rightPairs[i]))}`).join(' · ')}</bdi>
            </p>
          )}
          {state?.whyRight && <Markdown text={state.whyRight} />}
          {state?.solution && <Markdown text={state.solution} />}
        </div>
      )}
    </section>
  )
}

// One item: text (with formulas), or a small picture with its description for screen readers.
function ItemView({ item }: { item: MatchItem }) {
  const [url, setUrl] = useState<string | null>(null)
  const path = item.image?.storagePath
  useEffect(() => {
    if (!path) return
    getDownloadURL(ref(storage, path)).then(setUrl).catch(() => {})
  }, [path])
  if (item.image) return url ? <img className="match-picture" src={url} alt={item.image.caption} /> : <span className="match-picture-missing">{item.image.caption}</span>
  return <Markdown text={item.text || ''} inline />
}
