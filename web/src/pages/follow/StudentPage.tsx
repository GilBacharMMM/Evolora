// The student page (REQ-5.28, 5.25, 5.19): status, level, grades, red flags, notes and messages.

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { groupFlags } from '../../../../functions/shared/flagGroups.ts'
import { navigate } from '../../router'
import { BackButton } from '../../components/BackButton'
import { LangChip, TypeChip } from '../../components/TypeChip'
import { Messages } from '../../components/Messages'
import { useDraft } from '../../drafts'
import { ClearFlag, GradeCell, LevelControl, Loading, NotYours, OpenFlags, ProgressMap, SentBackWarning, StatusBadge, WithLessonSide, call, flagText, useOverview, when, type LessonTime, type SideLesson } from './shared'

// Minutes, or hours and minutes.
function duration(ms: number, t: (k: string, o?: Record<string, unknown>) => string): string {
  const minutes = Math.round(ms / 60000)
  if (minutes < 60) return t('follow.minutes', { count: minutes })
  return t('follow.hoursMinutes', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
}

// Time on one lesson (REQ-5.33): total, net, times away and time away.
function TimeLine({ time, awayALot }: { time: LessonTime; awayALot: boolean }) {
  const { t } = useTranslation()
  return (
    <span className="muted time-line">
      {t('follow.timeTotal', { time: duration(time.totalMs, t) })} · {t('follow.timeNet', { time: duration(time.netMs, t) })} ·{' '}
      {t('follow.timesAway', { count: time.awayCount })} · {t('follow.timeAway', { time: duration(time.awayMs, t) })}
      {awayALot && (
        <>
          {' '}
          <span className="away-sign">
            <span aria-hidden="true">⏸</span> {t('follow.awayALot')}
          </span>
        </>
      )}
    </span>
  )
}

// Takes back an excuse from a level 3 lesson (D-121): it is "not done" again, with no new red flag.
function TakeBackExcuse({ classId, studentId, lessonId, title, onDone }: { classId: string; studentId: string; lessonId: string; title: string; onDone: () => Promise<void> }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <>
      <button
        type="button"
        className="link-button"
        disabled={busy}
        aria-label={t('follow.takeBackExcuseFor', { title })}
        onClick={async () => {
          setBusy(true)
          setFailed(false)
          try {
            await call('takeBackExcuse', { classId, studentId, lessonId })
            await onDone()
          } catch {
            setFailed(true)
          } finally {
            setBusy(false)
          }
        }}
      >
        {t('follow.takeBackExcuse')}
      </button>
      {failed && <span className="notice" role="alert">{t('teacher.actionFailed')}</span>}
    </>
  )
}

interface Details {
  notMastered: { lessonId: string; lessonTitle: string; questionId: string; number: number; prompt: string; flagId: string | null }[]
  notes: { id: string; text: string; byName: string; createdAt: number | null }[]
}

// The student page (REQ-5.28): status, level, average, help tips, progress in each course, grades,
// the "not yet mastered" list (REQ-5.25) and red flags to clear (REQ-5.19), cleared flags with their
// date and note, and private teacher notes. Messages come with REQ-5.16.
export function StudentPage({ classId, studentId }: { classId: string; studentId: string }) {
  const { t, i18n } = useTranslation()
  const { data, failed, reload } = useOverview(classId)
  const [details, setDetails] = useState<Details | null>(null)
  const [side, setSide] = useState<SideLesson | null>(null)
  const loadDetails = useCallback(async () => {
    try {
      setDetails(await call<Details>('studentDetails', { classId, studentId }))
    } catch {
      setDetails({ notMastered: [], notes: [] })
    }
  }, [classId, studentId])
  useEffect(() => {
    void loadDetails()
  }, [loadDetails])
  const reloadAll = async () => {
    await Promise.all([reload(), loadDetails()])
  }

  if (failed) return <NotYours />
  if (!data) {
    return (
      <main className="page narrow">
        <BackButton to={`/teacher/class/${classId}`} />
        <Loading />
      </main>
    )
  }
  const removed = !data.students.some((x) => x.id === studentId)
  const s = data.students.find((x) => x.id === studentId) ?? data.removedStudents?.find((x) => x.id === studentId)
  const flags = data.flags.filter((f) => f.uid === studentId)
  if (!s) {
    return (
      <main className="page narrow">
        <BackButton to={`/teacher/class/${classId}`} />
        <p className="card message-card">{t('follow.studentNotHere')}</p>
      </main>
    )
  }
  const tips = Object.values(s.cells).reduce((n, c) => n + c.tips, 0)
  const cleared = flags.filter((f) => !f.open)
  const inCourses = new Set(data.courses.flatMap((c) => c.order))
  const singles = s.lessonIds.filter((l) => !inCourses.has(l))
  const LessonLine = ({ l }: { l: string }) => (
    <li>
      <TypeChip type={data.lessons[l].type} />
      <LangChip language={data.lessons[l].language} />
      <button type="button" className="link-button given-title" dir="auto" onClick={() => navigate(`/teacher/class/${classId}/lesson/${l}`)}>
        {data.lessons[l].title}
      </button>
      <span className="given-to">
        {s.cells[l]?.sentBack && <span className="notes-chip">{t(`follow.sentBack.${s.cells[l].sentBack}`)}</span>}{' '}
        {(s.cells[l]?.sentBackCount ?? 0) > 0 && <span className="muted sent-back-count">{t('follow.sentBackTimes', { count: s.cells[l].sentBackCount })}</span>} <GradeCell cell={s.cells[l]} />
        {s.cells[l]?.kind === 'excused' && !removed && <TakeBackExcuse classId={classId} studentId={s.id} lessonId={l} title={data.lessons[l].title} onDone={reloadAll} />}
      </span>
      {s.cells[l]?.time && <TimeLine time={s.cells[l].time!} awayALot={s.awayLessons?.includes(l) ?? false} />}
    </li>
  )
  return (
    <WithLessonSide classId={classId} side={side} onClose={() => setSide(null)}>
    <main className="page narrow">
      <BackButton to={`/teacher/class/${classId}`} />
      <section className="card list-card-padded">
        <p className="muted course-class" dir="auto">
          {data.name}
        </p>
        <h1 className="page-title" dir="auto">
          {s.name}
        </h1>
        {removed && <p className="notice" role="status">{t('follow.removedStudent')}</p>}
        <div className="student-facts">
          <StatusBadge status={s.status} star={s.star} />
          <span>
            {t('follow.level')}: <LevelControl classId={classId} studentId={s.id} level={s.level} name={s.name} onChange={reload} />
          </span>
          <span>
            {t('follow.average')}: <strong>{s.average == null ? '—' : `${s.average}%`}</strong>
          </span>
          <span>{t('follow.tipsOpened', { n: tips })}</span>
        </div>
        {!removed && <LanguageChange classId={classId} studentId={s.id} />}
      </section>

      <section className="card list-card-padded" aria-labelledby="mastered-title">
        <h2 id="mastered-title" className="section-title">
          {t('follow.notMastered')}
        </h2>
        <p className="muted small-note">{t('follow.notMasteredExplain')}</p>
        {details === null && <Loading />}
        {details?.notMastered.length === 0 && <p className="muted">{t('follow.allMastered')}</p>}
        <ul className="flag-list">
          {details?.notMastered.map((q) => (
            <li key={`${q.lessonId}-${q.questionId}`}>
              {q.flagId && <span className="badge badge-red">{t('follow.status.red')}</span>}
              <span className="flag-text">
                <button type="button" className="link-button" dir="auto" onClick={() => navigate(`/teacher/class/${classId}/lesson/${q.lessonId}`)}>
                  {q.lessonTitle}
                </button>
                <button type="button" className="link-button flag-question" dir="auto" title={t('follow.showInLesson')} onClick={() => setSide({ lessonId: q.lessonId, questionId: q.questionId })}>
                  {t('q.questionNumber', { number: q.number })}: <bdi className="muted">{q.prompt.replace(/\[\[([^[\]|]+)\|[^[\]]+\]\]/g, '$1').replace(/[*_#$`]/g, '').slice(0, 140)}</bdi>
                </button>
              </span>
              {q.flagId && <ClearFlag flagId={q.flagId} onCleared={reloadAll} />}
            </li>
          ))}
        </ul>
      </section>

      <OpenFlags classId={classId} flags={flags.filter((f) => f.open)} onCleared={reloadAll} showStudent={false} onShow={setSide} cards={false} inCards={new Set(groupFlags(data.flags.filter((f) => f.open)).flatMap((g) => (g.type === 'question' ? g.flags.map((f) => f.id) : [])))} />

      <section className="card list-card-padded">
        <h2 className="section-title">{t('follow.progressAndGrades')}</h2>
        {data.courses
          .filter((c) => s.courseIds.includes(c.courseId))
          .map((c) => (
            <div key={c.courseId} className="student-course">
              <h3 dir="auto">{c.title}</h3>
              <ProgressMap course={c} student={s} lessons={data.lessons} />
              <p className="muted small-note">
                {t('follow.sentBackCourse', { count: s.sentBackTotals?.[c.courseId] ?? 0 })}
                {s.sentBackWarnings?.includes(c.courseId) && (
                  <>
                    {' '}
                    <SentBackWarning n={s.sentBackTotals?.[c.courseId] ?? 0} />
                  </>
                )}
              </p>
              <ul className="given-list">
                {c.order.filter((l) => s.lessonIds.includes(l)).map((l) => (
                  <LessonLine key={l} l={l} />
                ))}
              </ul>
            </div>
          ))}
        {singles.length > 0 && (
          <div className="student-course">
            <h3>{t('follow.singleLessons')}</h3>
            <ul className="given-list">
              {singles.map((l) => (
                <LessonLine key={l} l={l} />
              ))}
            </ul>
          </div>
        )}
      </section>

      {!removed && <Messages classId={classId} studentId={studentId} asTeacher />}

      <TeacherNotes classId={classId} studentId={studentId} notes={details?.notes || []} onAdded={loadDetails} />

      <section className="card list-card-padded">
        <h2 className="section-title">{t('follow.history')}</h2>
        {cleared.length === 0 && <p className="muted">{t('follow.noHistory')}</p>}
        <ul className="flag-list">
          {cleared.map((f) => (
            <li key={f.id}>
              <span className="badge badge-cleared">{t('follow.cleared')}</span>
              <span className="flag-text">
                <span>
                  {f.lessonTitle && (
                  <>
                    <bdi>{f.lessonTitle}</bdi>:{' '}
                  </>
                )}
                {flagText(f, t)}
                </span>
                <span className="muted small-note">
                  {t('follow.clearedOn', { date: when(f.clearedAt, i18n.language) })}
                  {f.clearNote ? ` · ${f.clearNote}` : ''}
                  {f.excused ? ` · ${t(f.excused === 'hide' ? 'follow.excusedHidden' : 'follow.excused')}` : ''}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
    </WithLessonSide>
  )
}

// The teacher changes the student's interface language; it applies next time they open Evolora (REQ-9.6).
function LanguageChange({ classId, studentId }: { classId: string; studentId: string }) {
  const { t } = useTranslation()
  const [lang, setLang] = useState('')
  const [done, setDone] = useState<string | null>(null)
  return (
    <div className="language-change">
      <label>
        <span>{t('follow.studentLanguage')} </span>
        <select value={lang} onChange={(e) => setLang(e.target.value)}>
          <option value="">{t('follow.chooseLanguage')}</option>
          {(['he', 'ar', 'en'] as const).map((l) => (
            <option key={l} value={l}>
              {t(`library.lang.${l}`)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="button secondary small"
        disabled={!lang}
        onClick={async () => {
          try {
            await call('setStudentLanguage', { classId, studentId, language: lang })
            setDone(t('follow.languageSet'))
          } catch {
            setDone(t('teacher.actionFailed'))
          }
        }}
      >
        {t('follow.save')}
      </button>
      {done && <span className="muted small-note">{done}</span>}
    </div>
  )
}

// Private teacher notes about a student: only the class's teachers see them (REQ-5.28).
function TeacherNotes({ classId, studentId, notes, onAdded }: { classId: string; studentId: string; notes: Details['notes']; onAdded: () => Promise<void> }) {
  const { t, i18n } = useTranslation()
  // A half-written note is kept as a draft (REQ-3.5).
  const [text, setText, clearText] = useDraft(`note.${classId}.${studentId}`)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <section className="card list-card-padded" aria-labelledby="notes-title">
      <h2 id="notes-title" className="section-title">
        {t('follow.notesTitle')}
      </h2>
      <p className="muted small-note">{t('follow.notesExplain')}</p>
      <form
        className="comment-box"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!text.trim()) return
          setBusy(true)
          setFailed(false)
          try {
            await call('addNote', { classId, studentId, text })
            clearText()
            await onAdded()
          } catch {
            setFailed(true)
          } finally {
            setBusy(false)
          }
        }}
      >
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} dir="auto" maxLength={5000} aria-label={t('follow.notesTitle')} />
        <button type="submit" className="button primary" disabled={busy || !text.trim()}>
          {t('follow.addNote')}
        </button>
        {failed && <p className="notice" role="alert">{t('teacher.actionFailed')}</p>}
      </form>
      <ul className="flag-list">
        {notes.map((n) => (
          <li key={n.id}>
            <span className="flag-text">
              <span dir="auto" className="note-text">
                {n.text}
              </span>
              <span className="muted small-note">
                <bdi>{n.byName}</bdi> · {when(n.createdAt, i18n.language)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
