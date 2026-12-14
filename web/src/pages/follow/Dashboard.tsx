// The class dashboard with the progress map (REQ-5.10, 5.24), red flags (REQ-5.19) and level suggestions (REQ-5.18).

import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { navigate } from '../../router'
import { BackButton } from '../../components/BackButton'
import { ClassTabs } from '../../components/ClassTabs'
import { LevelControl, Loading, NotYours, OpenFlags, WithLessonSide, type SideLesson, ProgressMap, SentBackWarning, StatusBadge, call, reasonText, useOverview, when, type LevelReason, type StudentRow } from './shared'

const STATUS_ORDER = { red: 0, orange: 1, yellow: 2, green: 3 }

// The class dashboard (REQ-5.10) with the progress map (REQ-5.24). Sortable by every column.
export function ClassDashboard({ classId }: { classId: string }) {
  const { t, i18n } = useTranslation()
  const { data, failed, reload } = useOverview(classId)
  const [sort, setSort] = useState<{ key: string; up: boolean }>({ key: 'status', up: true })
  const [side, setSide] = useState<SideLesson | null>(null)

  const rows = useMemo(() => {
    if (!data) return []
    const value = (s: StudentRow): string | number => {
      if (sort.key === 'status') return STATUS_ORDER[s.status] * 10 + (s.star ? 0 : 1)
      if (sort.key === 'name') return s.name
      if (sort.key === 'level') return s.level
      if (sort.key === 'average') return s.average ?? -1
      if (sort.key === 'flags') return -s.openFlags
      if (sort.key === 'last') return -(s.lastWorked || 0)
      if (sort.key.startsWith('course:')) return -(s.positions[sort.key.slice(7)]?.done ?? -1)
      return 0
    }
    return [...data.students].sort((a, b) => {
      const x = value(a)
      const y = value(b)
      const c = typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number)
      return (sort.up ? c : -c) || a.name.localeCompare(b.name)
    })
  }, [data, sort])

  if (failed) return <NotYours />
  if (!data) {
    return (
      <main className="page">
        <BackButton />
        <Loading />
      </main>
    )
  }

  const Head = ({ k, children }: { k: string; children: ReactNode }) => (
    <th aria-sort={sort.key === k ? (sort.up ? 'ascending' : 'descending') : undefined}>
      <button type="button" className="sort-button" onClick={() => setSort((s) => ({ key: k, up: s.key === k ? !s.up : true }))}>
        {children}
        <span aria-hidden="true">{sort.key === k ? (sort.up ? ' ▲' : ' ▼') : ''}</span>
      </button>
    </th>
  )

  return (
    <WithLessonSide classId={classId} side={side} onClose={() => setSide(null)}>
    <main className="page">
      <BackButton />
      <ClassTabs classId={classId} name={data.name} color={data.color} element={data.element} active="dashboard" />
      {data.students.length === 0 ? (
        <p className="card message-card">{t('teacher.noStudents')}</p>
      ) : (
        <section className="card list-card">
          <table className="data-table dashboard-table">
            <thead>
              <tr>
                <Head k="status">{t('follow.statusTitle')}</Head>
                <Head k="name">{t('follow.student')}</Head>
                <Head k="level">{t('follow.level')}</Head>
                {data.courses.filter((c) => !c.archived).map((c) => (
                  <Head key={c.courseId} k={`course:${c.courseId}`}>
                    <span dir="auto">{c.title}</span>
                  </Head>
                ))}
                <Head k="average">{t('follow.average')}</Head>
                <Head k="flags">{t('follow.openFlags')}</Head>
                <Head k="last">{t('follow.lastWorked')}</Head>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td>
                    <StatusBadge status={s.status} star={s.star} />
                  </td>
                  <td>
                    <button type="button" className="link-button" dir="auto" onClick={() => navigate(`/teacher/class/${classId}/student/${s.id}`)}>
                      {s.name}
                    </button>
                    {(s.awayLessons?.length ?? 0) > 0 && <AwaySign titles={s.awayLessons!.map((l) => data.lessons[l]?.title || l)} />}
                  </td>
                  <td>
                    <LevelControl classId={classId} studentId={s.id} level={s.level} name={s.name} onChange={reload} />
                    {s.suggestion && <Suggestion classId={classId} studentId={s.id} level={s.suggestion} reasons={s.suggestionReasons || []} onAccepted={reload} />}
                  </td>
                  {data.courses.filter((c) => !c.archived).map((c) => (
                    <td key={c.courseId}>
                      {s.courseIds.includes(c.courseId) ? <ProgressMap course={c} student={s} lessons={data.lessons} /> : <span className="muted">—</span>}
                      {s.sentBackWarnings?.includes(c.courseId) && <SentBackWarning n={s.sentBackTotals?.[c.courseId] ?? 0} />}
                    </td>
                  ))}
                  <td>{s.average == null ? '—' : `${s.average}%`}</td>
                  <td>{s.openFlags ? <strong className="flag-count">{s.openFlags}</strong> : '0'}</td>
                  <td className="muted nowrap">{when(s.lastWorked, i18n.language)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <p className="muted small-note">{t('follow.statusExplain')}</p>
      <OpenFlags classId={classId} flags={data.flags.filter((f) => f.open)} onCleared={reload} onShow={setSide} />
    </main>
    </WithLessonSide>
  )
}

// "Away a lot" (REQ-5.33, D-73): a sign and words next to the student's name.
function AwaySign({ titles }: { titles: string[] }) {
  const { t } = useTranslation()
  return (
    <span className="away-sign" role="note" title={titles.join(' · ')}>
      <span aria-hidden="true">⏸</span> {t('follow.awayALot')}
    </span>
  )
}

// A suggested level (REQ-5.18): accepted with one click, or simply ignored.
function Suggestion({ classId, studentId, level, reasons, onAccepted }: { classId: string; studentId: string; level: number; reasons: LevelReason[]; onAccepted: () => Promise<void> }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  return (
    <span className="suggestion">
      {t('follow.suggested', { level })}{' '}
      <button
        type="button"
        className="link-button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await call('setLevel', { classId, studentId, level })
            await onAccepted()
          } finally {
            setBusy(false)
          }
        }}
      >
        {t('follow.accept')}
      </button>
      {reasons.length > 0 && (
        <span className="muted small-note suggestion-why">
          {t('follow.why')} {reasons.map((r) => reasonText(r, t)).join('; ')}
        </span>
      )}
    </span>
  )
}
