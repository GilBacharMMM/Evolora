// The grading page (REQ-5.12, 5.13): one open answer at a time, with marks, grade and comment.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BackButton } from '../../components/BackButton'
import { Markdown } from '../../lesson/Rich'
import { QuestionImage } from '../../lesson/Blocks'
import { TrackChangesBox } from '../../components/TrackChangesBox'
import { MarkedAnswer } from '../../components/MarkedAnswer'
import { Recorder, blobToBase64 } from '../../components/Recorder'
import { useBeforeSignOut } from '../../drafts'
import { hasMarkup } from '../../markup'
import { Loading, NotYours, call, useResults, type AnswerState } from './shared'

// The last answer before it was sent back for corrections, with its marks and comment; it can't be
// changed any more (REQ-5.14, D-77). The new answer below is the one to mark up and grade.
function PreviousOnGrading({ prev }: { prev: { answer: string; markup: string | null; teacherComment: string | null; teacherAudio: string | null; audioUrl: string | null; score: number | null } }) {
  const { t } = useTranslation()
  return (
    <div className="previous-answer">
      <span className="feedback-subtitle">
        {t('follow.previousAnswer')}
        {prev.score != null ? ` · ${Math.round(prev.score * 100)}%` : ''}
      </span>
      {prev.audioUrl ? (
        <audio controls src={prev.audioUrl} aria-label={t('follow.previousAnswer')} />
      ) : prev.markup ? (
        <MarkedAnswer original={prev.answer} markup={prev.markup} />
      ) : (
        <div className="marked-answer" dir="auto">
          {prev.answer}
        </div>
      )}
      {prev.teacherAudio && <audio controls src={prev.teacherAudio} aria-label={t('audio.teacherComment')} />}
      {prev.teacherComment && <p className="muted" dir="auto">{t('follow.previousComment')}: {prev.teacherComment}</p>}
      <span className="feedback-subtitle">{t('follow.newAnswer')}</span>
    </div>
  )
}

// The student changed the answer after this page loaded it (D-140).
const changedMeanwhile = (e: unknown) => /^answer-changed/.test((e as { message?: string })?.message || '')

// The grading page (REQ-5.12, 5.13 written comments): one open answer at a time, with the
// question and grading instructions above it. Sideways = same question, next or previous student
// (following the reading direction); up and down = next or previous question. Alt + arrows too.
export function GradingPage({ classId, lessonId }: { classId: string; lessonId: string }) {
  const { t, i18n } = useTranslation()
  const { data, failed, setData, reload } = useResults(classId, lessonId)
  const [pos, setPos] = useState<{ q: number; s: number } | null>(null)
  const [score, setScore] = useState<string>('')
  const [comment, setComment] = useState('')
  const [markup, setMarkup] = useState('')
  // A recorded comment (REQ-5.13, D-67): a new recording, or removing the saved one.
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null)
  const [removeAudio, setRemoveAudio] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ good: boolean; text: string } | null>(null)
  const [mustReturn, setMustReturn] = useState(true)
  // Graded answers are skipped unless the teacher asks to see them, to change a grade (Gil, 2026-12-19).
  const [showChecked, setShowChecked] = useState(false)
  // Where "Undo all changes" shows: between the question buttons (Gil, 2026-12-15).
  const [undoSlot, setUndoSlot] = useState<HTMLSpanElement | null>(null)
  const rtl = i18n.dir() === 'rtl'

  // Written and recorded answers are graded here (REQ-5.12, 6.6).
  const questions = useMemo(() => (data ? data.questions.filter((q) => q.kind === 'open' || q.kind === 'audio') : []), [data])
  const students = useMemo(() => data?.students || [], [data])
  const answered = useCallback((q: number, s: number) => students[s]?.states[questions[q]?.id]?.result === 'pending', [students, questions])
  const all = useMemo(() => {
    const out: { q: number; s: number }[] = []
    questions.forEach((_, q) => students.forEach((__, s) => answered(q, s) && out.push({ q, s })))
    return out
  }, [questions, students, answered])
  const isGraded = (p: { q: number; s: number }) => !!students[p.s]?.states[questions[p.q].id]?.graded
  const gradedCount = all.filter(isGraded).length
  // The answers the arrows and buttons go to: only those still to check, unless "Show checked
  // answers too" is ticked (REQ-5.12, Gil 2026-12-19).
  const reachable = useCallback(
    (q: number, s: number) => answered(q, s) && (showChecked || !students[s]?.states[questions[q]?.id]?.graded),
    [answered, showChecked, students, questions],
  )
  const allChecked = !showChecked && all.length > 0 && gradedCount === all.length

  // Start at the first answer not yet graded; from "Open questions to grade" (REQ-5.41), the first
  // one to that question.
  useEffect(() => {
    if (pos || !all.length) return
    const wanted = window.location.hash.match(/^#question-([\w-]+)$/)?.[1]
    setPos((wanted && all.find((p) => !isGraded(p) && questions[p.q].id === wanted)) || all.find((p) => !isGraded(p)) || all[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, pos])

  const current = pos ? students[pos.s]?.states[questions[pos.q]?.id] : undefined
  useEffect(() => {
    setScore(current?.graded && current.score != null ? String(Math.round(current.score * 100)) : '')
    setComment(current?.teacherComment || '')
    setMarkup(current?.markup || '')
    setAudioBlob(null)
    setRemoveAudio(false)
    setMessage(null)
    // Only when moving to another answer, not after saving this one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos?.q, pos?.s, current === undefined])

  // Is there another answer in that direction?
  const canMove = (dq: number, ds: number) => {
    if (!pos) return false
    for (let q = pos.q + dq, s = pos.s + ds; q >= 0 && q < questions.length && s >= 0 && s < students.length; q += dq, s += ds) if (reachable(q, s)) return true
    return false
  }

  // Saving: from "Save the grade", and by itself when moving to another student or question with
  // something changed (Gil, D-68). A comment without a grade is saved too; a grade that isn't a
  // number from 0 to 100 stops the move and says so.
  // The answer was changed by the student meanwhile: load it again, drop the marks made on the old
  // text, and say so (D-140). The grade and comment typed so far stay.
  const reloadChanged = useCallback(async () => {
    setMarkup('')
    await reload()
    setMessage({ good: false, text: t('follow.answerChanged') })
  }, [reload, t])
  const latest = useRef({ pos, students, questions, score, comment, markup, audioBlob, removeAudio })
  latest.current = { pos, students, questions, score, comment, markup, audioBlob, removeAudio }
  const persist = useCallback(
    async (onlyIfChanged: boolean): Promise<boolean> => {
      const L = latest.current
      if (!L.pos) return true
      const q = L.questions[L.pos.q]
      const student = L.students[L.pos.s]
      const st = student?.states[q?.id]
      if (!q || !student || !st) return true
      const answer = String(st.attempts?.[0] ?? '')
      const startScore = st.graded && st.score != null ? String(Math.round(st.score * 100)) : ''
      const markupNow = L.markup && hasMarkup(answer, L.markup) ? L.markup : ''
      const changed = L.score !== startScore || L.comment !== (st.teacherComment || '') || markupNow !== (st.markup || '') || !!L.audioBlob || L.removeAudio
      if (onlyIfChanged && !changed) return true
      let score: number | null = null
      if (L.score.trim() !== '') {
        const n = Number(L.score.replace(',', '.'))
        if (!Number.isFinite(n) || n < 0 || n > 100) {
          setMessage({ good: false, text: t('follow.scoreRange') })
          return false
        }
        score = n / 100
      } else if (!onlyIfChanged) {
        setMessage({ good: false, text: t('follow.scoreRange') })
        return false
      }
      setSaving(true)
      try {
        const r = await call<{ state: AnswerState & { score: number; markup?: string }; noteSent?: boolean }>('gradeAnswer', {
          classId,
          lessonId,
          studentId: student.id,
          questionId: q.id,
          score,
          comment: L.comment,
          markup: markupNow,
          audioData: L.audioBlob ? await blobToBase64(L.audioBlob) : L.removeAudio ? '' : undefined,
          // The text the teacher saw: refused if the student changed it meanwhile (D-140).
          seen: q.kind === 'open' ? answer : undefined,
        })
        setData((d) =>
          d && {
            ...d,
            students: d.students.map((s) =>
              s.id === student.id
                ? { ...s, states: { ...s.states, [q.id]: { ...s.states[q.id], graded: !!r.state.graded, score: r.state.score, teacherComment: r.state.teacherComment || null, markup: r.state.markup || null, teacherAudio: (r.state as AnswerState).teacherAudio || null } } }
                : s,
            ),
          },
        )
        // A comment, or full marks with corrections, also sent the student a message (D-143, D-149).
        setMessage({ good: true, text: r.noteSent ? t('follow.savedNoteSent') : t('follow.saved') })
        return true
      } catch (e) {
        if (changedMeanwhile(e)) {
          await reloadChanged()
          return false
        }
        setMessage({ good: false, text: t('teacher.actionFailed') })
        return false
      } finally {
        setSaving(false)
      }
    },
    [classId, lessonId, setData, t, reloadChanged],
  )
  // Before an automatic sign-out, a grade or comment being written is saved (REQ-3.5).
  useBeforeSignOut(() => persist(true))

  const move = useCallback(
    async (dq: number, ds: number) => {
      if (!pos) return
      // Unsaved changes are saved first; if they can't be, the page stays on this answer.
      if (!(await persist(true))) return
      // Find the next answered (q, s) in that direction.
      let { q, s } = pos
      for (let i = 0; i < students.length * questions.length; i++) {
        q += dq
        s += ds
        if (q < 0 || q >= questions.length || s < 0 || s >= students.length) return
        if (reachable(q, s)) return setPos({ q, s })
      }
    },
    [pos, students.length, questions.length, reachable, persist],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.('textarea, input')
      if (typing && !e.altKey) return
      if (e.key === 'ArrowUp') move(-1, 0)
      else if (e.key === 'ArrowDown') move(1, 0)
      else if (e.key === 'ArrowLeft') move(0, rtl ? 1 : -1)
      else if (e.key === 'ArrowRight') move(0, rtl ? -1 : 1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [move, rtl])

  if (failed) return <NotYours />
  if (!data) {
    return (
      <main className="page narrow">
        <BackButton to={`/teacher/class/${classId}/lesson/${lessonId}`} />
        <Loading />
      </main>
    )
  }
  if (!pos || !all.length) {
    return (
      <main className="page narrow">
        <BackButton to={`/teacher/class/${classId}/lesson/${lessonId}`} />
        <p className="card message-card">{t('follow.nothingToGrade')}</p>
      </main>
    )
  }
  const showCheckedBox = (
    <label className="check-line small-note grading-show-checked">
      <input type="checkbox" checked={showChecked} onChange={(e) => setShowChecked(e.target.checked)} />
      {t('follow.showChecked')}
    </label>
  )
  if (allChecked) {
    return (
      <main className="page narrow">
        <BackButton to={`/teacher/class/${classId}/lesson/${lessonId}`} />
        <div className="card message-card">
          <p>{t('follow.allChecked', { total: all.length })}</p>
          {showCheckedBox}
        </div>
      </main>
    )
  }

  const q = questions[pos.q]
  const student = students[pos.s]
  const answer = String(current?.attempts?.[0] ?? '')

  // After "Save the grade" or "Send back for corrections" succeeds, the confirmation shows briefly
  // and the page moves on to the next answer not yet graded (Gil, 2026-12-15).
  const from = pos
  const nextToCheck = () => {
    const i = all.findIndex((p) => p.q === from.q && p.s === from.s)
    return [...all.slice(i + 1), ...all.slice(0, Math.max(i, 0))].find((p) => !isGraded(p)) || null
  }
  const stillHere = () => latest.current.pos?.q === from.q && latest.current.pos?.s === from.s
  const CONFIRM_MS = 900

  async function save() {
    const next = nextToCheck()
    if (!(await persist(false)) || !next) return
    window.setTimeout(() => stillHere() && setPos(next), CONFIRM_MS)
  }

  // Send this answer back for corrections, with the comment as the note (REQ-5.12, 5.14).
  async function sendBackThis() {
    if (!window.confirm(t('follow.sendBackThisConfirm', { name: student.name }))) return
    setSaving(true)
    try {
      // The teacher's marks, written comment and recorded comment go with the answer, so the student
      // sees them above the new box (D-77, D-139). The comment also goes as the note of the sending back.
      const markupNow = markup && hasMarkup(answer, markup) ? markup : ''
      if (markupNow || audioBlob) {
        await call('gradeAnswer', {
          classId,
          lessonId,
          studentId: student.id,
          questionId: q.id,
          score: null,
          markup: markupNow || undefined,
          audioData: audioBlob ? await blobToBase64(audioBlob) : undefined,
          seen: q.kind === 'open' ? answer : undefined,
        })
      }
      // The comment is saved with the answer in the same step (D-139); a deleted one is gone.
      await call('sendBack', { classId, lessonId, studentId: student.id, mode: 'corrections', questionIds: [q.id], note: comment, mustReturn, questionComment: true, seen: q.kind === 'open' ? answer : undefined })
      const next = nextToCheck()
      setMessage({ good: true, text: t('follow.sentBack.corrections') + '.' })
      await new Promise((ok) => window.setTimeout(ok, CONFIRM_MS))
      // The answer leaves the list: it waits for the student's new answer.
      setData((d) => d && { ...d, students: d.students.map((s) => (s.id === student.id ? { ...s, states: Object.fromEntries(Object.entries(s.states).filter(([id]) => id !== q.id)) } : s)) })
      setPos(next)
      setMessage(null)
    } catch (e) {
      if (changedMeanwhile(e)) {
        await reloadChanged()
        return
      }
      setMessage({ good: false, text: t('teacher.actionFailed') })
    } finally {
      setSaving(false)
    }
  }

  const nextUngraded = async () => {
    if (!(await persist(true))) return
    const i = all.findIndex((p) => p.q === pos.q && p.s === pos.s)
    const after = [...all.slice(i + 1), ...all.slice(0, i)].find((p) => !isGraded(p))
    if (after) setPos(after)
  }

  const sideBack = rtl ? '→' : '←'
  const sideNext = rtl ? '←' : '→'
  return (
    <main className="page narrow">
      <BackButton to={`/teacher/class/${classId}/lesson/${lessonId}`} />
      <div className="grading-top">
        <span className="grading-count" aria-live="polite">
          {t('follow.gradedOf', { graded: gradedCount, total: all.length })}
        </span>
        <button type="button" className="button secondary" onClick={nextUngraded} disabled={gradedCount === all.length}>
          {t('follow.nextUngraded')}
        </button>
        {showCheckedBox}
      </div>
      <section className="card grading-question" lang={data.language} dir={data.language === 'en' ? 'ltr' : 'rtl'}>
        <p className="muted small-note">
          <bdi>{data.title}</bdi> · {t('q.questionNumber', { number: data.questions.findIndex((x) => x.id === q.id) + 1 })}
        </p>
        <Markdown text={q.prompt} />
        <QuestionImage q={q} />
        {q.gradingInstructions && (
          <div className="grading-instructions">
            <span className="feedback-subtitle">{t('follow.instructions')}</span>
            <Markdown text={q.gradingInstructions} />
          </div>
        )}
      </section>
      <section className="card grading-answer">
        <div className="grading-nav">
          <button type="button" className="button secondary small" onClick={() => move(0, -1)} disabled={!canMove(0, -1)} title={t('follow.prevStudent')}>
            <span aria-hidden="true">{sideBack}</span> {t('follow.prevStudent')}
          </button>
          <strong dir="auto">{student.name}</strong>
          <button type="button" className="button secondary small" onClick={() => move(0, 1)} disabled={!canMove(0, 1)} title={t('follow.nextStudent')}>
            {t('follow.nextStudent')} <span aria-hidden="true">{sideNext}</span>
          </button>
        </div>
        {students[pos.s]?.previous?.[q.id] && <PreviousOnGrading prev={students[pos.s].previous![q.id]} />}
        {q.kind === 'audio' ? (
          current?.audioUrl ? <audio key={current.audioUrl} controls src={current.audioUrl} aria-label={t('audio.studentAnswer')} /> : <p className="muted">—</p>
        ) : (
          q.kind === 'open' && answer ? (
            // The answer itself is where the teacher marks, with track changes (REQ-5.12, D-64).
            <TrackChangesBox key={`${student.id}-${q.id}-${answer}`} original={answer} value={markup} onChange={setMarkup} undoInto={undoSlot} moreHelp={t('follow.keysHint')} />
          ) : (
            <div className="student-answer" dir="auto">
              {answer}
            </div>
          )
        )}
        <div className="grading-nav">
          <button type="button" className="button secondary small" onClick={() => move(-1, 0)} disabled={!canMove(-1, 0)}>
            ↑ {t('follow.prevQuestion')}
          </button>
          <span className="undo-slot" ref={setUndoSlot} />
          <button type="button" className="button secondary small" onClick={() => move(1, 0)} disabled={!canMove(1, 0)}>
            ↓ {t('follow.nextQuestion')}
          </button>
        </div>
        {/* The keyboard keys are in the how-to circle when the answer can be marked up (Gil, 2026-12-15). */}
        {!(q.kind === 'open' && answer) && <p className="muted small-note">{t('follow.keysHint')}</p>}
      </section>
      <section className="card grading-form">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          {/* The grade, with the save and send-back buttons beside it (Gil, 2026-12-15). */}
          <div className="grading-top-row">
          <div className="score-line">
            <span className="feedback-subtitle">{t('follow.grade')}</span>
            {[
              ['full', 100],
              ['half', 50],
              ['zero', 0],
            ].map(([k, v]) => (
              <button key={k} type="button" className={`button secondary small${score === String(v) ? ' chosen' : ''}`} onClick={() => setScore(String(v))}>
                {t(`follow.${k}`)}
              </button>
            ))}
            <label className="score-input">
              <input value={score} onChange={(e) => setScore(e.target.value)} inputMode="decimal" dir="ltr" aria-label={t('follow.scoreLabel')} />
              <span>%</span>
            </label>
          </div>
          <div className="grading-actions">
            <button type="submit" className="button primary" disabled={saving}>
              {saving ? t('follow.saving') : current?.graded ? t('follow.saveChange') : t('follow.save')}
            </button>
            <button type="button" className="button secondary" disabled={saving} onClick={() => void sendBackThis()}>
              {t('follow.sendBackThis')}
            </button>
          </div>
          </div>
          <div className="comment-box">
            <div className="grading-comment-head">
              <label htmlFor="grading-comment" className="feedback-subtitle">
                {t('follow.comment')}
              </label>
              <label className="check-line small-note">
                <input type="checkbox" checked={mustReturn} onChange={(e) => setMustReturn(e.target.checked)} />
                {t('follow.whenMustShort')}
              </label>
            </div>
            <textarea id="grading-comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={4} dir="auto" maxLength={5000} />
          </div>
          <div className="markup-box">
            <span className="feedback-subtitle">{t('audio.commentTitle')}</span>
            {current?.teacherAudio && !removeAudio && !audioBlob && (
              <>
                <audio key={current.teacherAudio} controls src={current.teacherAudio} aria-label={t('audio.commentTitle')} />
                <button type="button" className="link-button small-note" onClick={() => setRemoveAudio(true)}>
                  {t('audio.removeComment')}
                </button>
              </>
            )}
            <Recorder key={`${pos.q}-${pos.s}`} onReady={setAudioBlob} />
          </div>
          {message && (
            <p role="status" className={message.good ? 'notice good' : 'notice'}>
              {message.text}
            </p>
          )}
        </form>
      </section>
    </main>
  )
}
