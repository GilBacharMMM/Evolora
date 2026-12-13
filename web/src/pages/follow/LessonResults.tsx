// One lesson's results, with changing scores and sending back (REQ-5.15, 5.14, 5.29).

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { navigate } from '../../router'
import { BackButton } from '../../components/BackButton'
import { LevelChip } from '../../components/TypeChip'
import { GradeCell, Loading, NotYours, call, useResults, type AnswerState, type QuestionInfo, type Results } from './shared'

function AnswerMark({ st }: { st: AnswerState | undefined }) {
  const { t } = useTranslation()
  if (!st || !st.result) return <span className="muted">—</span>
  if (st.changedByTeacher) return <span className="grade-chip graded">{Math.round((st.score ?? 0) * 100)}% ✎</span>
  if (st.result === 'pending') {
    return st.graded ? <span className="grade-chip graded">{Math.round((st.score ?? 0) * 100)}%</span> : <span className="grade-chip pending">{t('follow.pending')}</span>
  }
  if (st.result === 'correct1') return <span className="answer-mark right">✓ {t('follow.right')}</span>
  if (st.result === 'correct2') return <span className="answer-mark half">½ {t('follow.secondTry')}</span>
  if (st.result === 'correct3') return <span className="answer-mark half">¼ {t('follow.laterTry')}</span>
  if (st.result === 'partial') return <span className="answer-mark half">{Math.round((st.score ?? 0) * 100)}% {t('follow.partBlanks')}</span>
  return <span className="answer-mark wrong">✗ {t('follow.wrong')}</span>
}

// Which questions are hard for the class (REQ-5.29): of the students who answered, how many got it
// right on the 1st attempt, on the 2nd, and not at all. Open answers: the average of graded ones.
function SuccessRate({ states }: { states: AnswerState[] }) {
  const { t } = useTranslation()
  if (!states.length) return <span className="muted">—</span>
  const pct = (n: number) => Math.round((n / states.length) * 100)
  if (states.every((st) => st.result === 'pending')) {
    const graded = states.filter((st) => st.graded && st.score != null)
    if (!graded.length) return <span className="muted small-note">{t('follow.pending')}</span>
    return <span className="small-note">{t('follow.rateOpen', { percent: Math.round((graded.reduce((a, st) => a + (st.score || 0), 0) / graded.length) * 100), n: graded.length })}</span>
  }
  const first = states.filter((st) => st.result === 'correct1').length
  // A drag-and-drop question answered right on a later attempt counts with the second (D-70).
  const second = states.filter((st) => st.result === 'correct2' || st.result === 'correct3').length
  return (
    <span className="rate">
      <span>{t('follow.rateFirst', { percent: pct(first) })}</span>
      <span>{t('follow.rateSecond', { percent: pct(second) })}</span>
      <span>{t('follow.rateNot', { percent: pct(states.length - first - second) })}</span>
      <span className="muted">{t('follow.rateOf', { n: states.length })}</span>
    </span>
  )
}

// Full, half, zero or any percentage, saved for one answer (REQ-5.12, 5.15).
function ScoreButtons({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation()
  return (
    <div className="score-line">
      {[
        ['full', 100],
        ['half', 50],
        ['zero', 0],
      ].map(([k, v]) => (
        <button key={k} type="button" className={`button secondary small${value === String(v) ? ' chosen' : ''}`} onClick={() => onChange(String(v))}>
          {t(`follow.${k}`)}
        </button>
      ))}
      <label className="score-input">
        <input value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" dir="ltr" aria-label={t('follow.scoreLabel')} />
        <span>%</span>
      </label>
    </div>
  )
}

function readScore(v: string): number | null {
  const n = Number(v.replace(',', '.'))
  return v.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 100 ? n / 100 : null
}

// One lesson's results: each student's result per question (REQ-5.11), "Grade open answers",
// changing any score (REQ-5.15) and sending work back (REQ-5.14).
export function LessonResultsPage({ classId, lessonId }: { classId: string; lessonId: string }) {
  const { t } = useTranslation()
  const { data, failed, reload } = useResults(classId, lessonId)
  const [editing, setEditing] = useState<{ sid: string; qid: string } | null>(null)
  const [sending, setSending] = useState<string | null>(null)
  if (failed) return <NotYours />
  if (!data) {
    return (
      <main className="page">
        <BackButton to={`/teacher/class/${classId}/grades`} />
        <Loading />
      </main>
    )
  }
  const hasOpen = data.questions.some((q) => q.kind === 'open' || q.kind === 'audio')
  const waiting = data.students.reduce((n, s) => n + Object.values(s.states).filter((st) => st.result === 'pending' && !st.graded).length, 0)
  const number = (qid: string) => data.questions.findIndex((x) => x.id === qid) + 1
  const editStudent = editing && data.students.find((s) => s.id === editing.sid)
  const sendStudent = sending && data.students.find((s) => s.id === sending)
  return (
    <main className="page">
      <BackButton to={`/teacher/class/${classId}/grades`} />
      <div className="page-head">
        <h1 className="page-title" dir="auto">
          {data.title}
        </h1>
        <button type="button" className="button secondary" onClick={() => navigate(`/lesson/${lessonId}`)}>
          {t('follow.tryLesson')}
        </button>
        {data.isExam && (
          <button
            type="button"
            className="button primary"
            disabled={!data.students.some((s) => s.submitted && !s.released)}
            onClick={async () => {
              if (!window.confirm(t('exam.releaseConfirm'))) return
              await call('releaseResults', { classId, lessonId }).catch(() => {})
              await reload()
            }}
          >
            {data.students.some((s) => s.submitted) && data.students.filter((s) => s.submitted).every((s) => s.released) ? t('exam.released') : t('exam.release')}
          </button>
        )}
        {hasOpen && (
          <button type="button" className="button primary" onClick={() => navigate(`/teacher/class/${classId}/lesson/${lessonId}/grade`)}>
            {t('follow.gradeOpen')} {waiting ? `(${waiting})` : ''}
          </button>
        )}
      </div>
      <p className="muted small-note">{t('follow.resultsExplain')}</p>
      {(data.level ?? 1) > 1 && (
        <p className="muted small-note">
          <LevelChip level={data.level} /> {data.notForLevel?.length ? t('follow.notForLevelList', { count: data.notForLevel.length, names: data.notForLevel.map((s) => s.name).join(', ') }) : t('follow.allAtLevel')}
        </p>
      )}
      {editStudent && editing && (
        <ScoreEditor
          classId={classId}
          lessonId={lessonId}
          student={editStudent}
          questionId={editing.qid}
          number={number(editing.qid)}
          onDone={async () => {
            setEditing(null)
            await reload()
          }}
        />
      )}
      {sendStudent && (
        <SendBackForm
          classId={classId}
          lessonId={lessonId}
          student={sendStudent}
          questions={data.questions}
          onDone={async () => {
            setSending(null)
            await reload()
          }}
        />
      )}
      <section className="card list-card">
        <table className="data-table grade-table">
          <thead>
            <tr>
              <th>{t('follow.student')}</th>
              <th>{t('follow.lessonGrade')}</th>
              <th>{data.isExam ? t('exam.title') : t('follow.sendBack')}</th>
              {data.questions.map((q, i) => (
                <th key={q.id} title={q.prompt}>
                  {t('q.questionNumber', { number: i + 1 })}
                  {q.kind === 'open' ? ` (${t('follow.openShort')})` : ''}
                  {q.extra ? ` (${t('follow.extraShort')})` : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.students.map((s) => (
              <tr key={s.id}>
                <td dir="auto">{s.name}</td>
                <td>
                  <GradeCell cell={{ ...s.cell, started: true, waiting: 0, tips: 0 }} />
                </td>
                <td>
                  {data.isExam ? (
                    s.submitted ? (
                      <button
                        type="button"
                        className="link-button"
                        onClick={async () => {
                          if (!window.confirm(t('exam.retakeConfirm', { name: s.name }))) return
                          await call('allowRetake', { classId, lessonId, studentId: s.id }).catch(() => {})
                          await reload()
                        }}
                      >
                        {t('exam.allowRetake')}
                      </button>
                    ) : (
                      <span className="muted small-note">{t('exam.notSubmittedYet')}</span>
                    )
                  ) : s.sentBack && !s.sentBack.done ? (
                    <span className="notes-chip">{t(`follow.sentBack.${s.sentBack.mode}`)}</span>
                  ) : (
                    <button type="button" className="link-button" disabled={!Object.keys(s.states).length} onClick={() => setSending(s.id)}>
                      {t('follow.sendBack')}
                    </button>
                  )}
                </td>
                {data.questions.map((q) => (
                  <td key={q.id}>
                    {s.states[q.id]?.result ? (
                      <button type="button" className="cell-button" title={t('follow.changeScore')} onClick={() => setEditing({ sid: s.id, qid: q.id })}>
                        <AnswerMark st={s.states[q.id]} />
                      </button>
                    ) : (
                      <AnswerMark st={s.states[q.id]} />
                    )}
                    {s.earlier[q.id] ? <span className="muted small-note"> {t('follow.corrected')}</span> : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="success-row">
              <th colSpan={3}>{t('follow.successRate')}</th>
              {data.questions.map((q) => (
                <td key={q.id}>
                  <SuccessRate states={data.students.map((s) => s.states[q.id]).filter((st): st is AnswerState => !!st?.result)} />
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </section>
    </main>
  )
}

// Changing the score of any answer (REQ-5.15, D-59); the lesson grade is recalculated.
function ScoreEditor({ classId, lessonId, student, questionId, number, onDone }: { classId: string; lessonId: string; student: Results['students'][number]; questionId: string; number: number; onDone: () => Promise<void> }) {
  const { t } = useTranslation()
  const st = student.states[questionId]
  const [value, setValue] = useState(st?.score != null ? String(Math.round(st.score * 100)) : '')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  return (
    <section className="card confirm-box score-editor" role="dialog" aria-label={t('follow.changeScore')}>
      <p>
        <strong dir="auto">{student.name}</strong> · {t('q.questionNumber', { number })} · <AnswerMark st={st} />
      </p>
      <ScoreButtons value={value} onChange={setValue} />
      <div className="button-row">
        <button
          type="button"
          className="button primary"
          disabled={busy}
          onClick={async () => {
            const score = readScore(value)
            if (score === null) return setProblem(t('follow.scoreRange'))
            setBusy(true)
            try {
              await call('gradeAnswer', { classId, lessonId, studentId: student.id, questionId, score })
              await onDone()
            } catch {
              setProblem(t('teacher.actionFailed'))
              setBusy(false)
            }
          }}
        >
          {t('follow.saveChange')}
        </button>
        <button type="button" className="button secondary" onClick={() => void onDone()}>
          {t('teacher.cancel')}
        </button>
      </div>
      {problem && <p className="notice" role="alert">{problem}</p>}
    </section>
  )
}

// Sending a lesson back for review, or chosen questions for corrections (REQ-5.14).
function SendBackForm({ classId, lessonId, student, questions, onDone }: { classId: string; lessonId: string; student: Results['students'][number]; questions: QuestionInfo[]; onDone: () => Promise<void> }) {
  const { t } = useTranslation()
  const [mode, setMode] = useState<'review' | 'corrections'>('corrections')
  const [mustReturn, setMustReturn] = useState(true)
  const [chosen, setChosen] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const answered = questions.filter((q) => student.states[q.id]?.result)
  const finished = student.cell.kind !== 'notDone' && student.cell.kind !== 'summaryNotDone'
  return (
    <section className="card list-card-padded give-form" aria-labelledby="sendback-title">
      <h2 id="sendback-title" className="section-title">
        {t('follow.sendBackTitle', { name: student.name })}
      </h2>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setProblem(null)
          if (mode === 'corrections' && !chosen.length) return setProblem(t('follow.chooseQuestions'))
          if (mode === 'review' && !finished) return setProblem(t('follow.reviewNeedsFinished'))
          setBusy(true)
          try {
            await call('sendBack', { classId, lessonId, studentId: student.id, mode, questionIds: chosen, note, mustReturn })
            await onDone()
          } catch {
            setProblem(t('teacher.actionFailed'))
            setBusy(false)
          }
        }}
      >
        <fieldset>
          <legend>{t('follow.sendBackHow')}</legend>
          <label className="radio-line">
            <input type="radio" name="sb-mode" checked={mode === 'corrections'} onChange={() => setMode('corrections')} />
            {t('follow.forCorrections')}
          </label>
          <label className="radio-line">
            <input type="radio" name="sb-mode" checked={mode === 'review'} onChange={() => setMode('review')} />
            {t('follow.forReview')}
          </label>
          {mode === 'corrections' && (
            <div className="check-list">
              {answered.map((q) => (
                <label key={q.id} className="check-line">
                  <input type="checkbox" checked={chosen.includes(q.id)} onChange={() => setChosen((v) => (v.includes(q.id) ? v.filter((x) => x !== q.id) : [...v, q.id]))} />
                  <span>{t('q.questionNumber', { number: questions.indexOf(q) + 1 })}</span> <AnswerMark st={student.states[q.id]} />
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <fieldset>
          <legend>{t('follow.whenTitle')}</legend>
          <label className="radio-line">
            <input type="radio" name="sb-when" checked={mustReturn} onChange={() => setMustReturn(true)} />
            {t('follow.whenMust')}
          </label>
          <label className="radio-line">
            <input type="radio" name="sb-when" checked={!mustReturn} onChange={() => setMustReturn(false)} />
            {t('follow.whenOwnTime')}
          </label>
        </fieldset>
        <label className="comment-box">
          <span className="feedback-subtitle">{t('follow.noteForStudent')}</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} dir="auto" maxLength={5000} />
        </label>
        <p className="muted small-note">{t('follow.sendBackExplain')}</p>
        <div className="button-row">
          <button type="submit" className="button primary" disabled={busy}>
            {t('follow.sendBackNow')}
          </button>
          <button type="button" className="button secondary" onClick={() => void onDone()}>
            {t('teacher.cancel')}
          </button>
        </div>
        {problem && <p className="notice" role="alert">{problem}</p>}
      </form>
    </section>
  )
}
