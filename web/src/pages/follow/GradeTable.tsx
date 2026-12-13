// The grade table, with CSV download (REQ-5.11).

import { useTranslation } from 'react-i18next'
import { navigate } from '../../router'
import { BackButton } from '../../components/BackButton'
import { LevelChip, TypeChip } from '../../components/TypeChip'
import { ClassTabs } from '../../components/ClassTabs'
import { GradeCell, Loading, NotYours, useOverview } from './shared'

// The grade table (REQ-5.11): students and lessons, a grade in each cell, CSV download.
export function GradeTable({ classId }: { classId: string }) {
  const { t } = useTranslation()
  const { data, failed } = useOverview(classId)
  if (failed) return <NotYours />
  if (!data) {
    return (
      <main className="page">
        <BackButton />
        <Loading />
      </main>
    )
  }
  const download = () => {
    const blob = new Blob([data.csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${data.name.replace(/[\\/:*?"<>|]/g, '')} - grades.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <main className="page">
      <BackButton />
      <ClassTabs classId={classId} name={data.name} color={data.color} element={data.element} active="grades" />
      <div className="page-head">
        <p className="muted">{t('follow.gradesExplain')}</p>
        <button type="button" className="button primary" onClick={download} disabled={data.students.length === 0}>
          {t('follow.downloadCsv')}
        </button>
      </div>
      <section className="card list-card">
        <table className="data-table grade-table">
          <thead>
            <tr>
              <th>{t('follow.student')}</th>
              <th>{t('follow.level')}</th>
              <th>{t('follow.average')}</th>
              {data.columns.map((l) => (
                <th key={l}>
                  <button type="button" className="link-button column-lesson" onClick={() => navigate(`/teacher/class/${classId}/lesson/${l}`)}>
                    <TypeChip type={data.lessons[l].type} />
                    <LevelChip level={data.lessons[l].level} />
                    <span dir="auto">{data.lessons[l].title}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.students.map((s) => (
              <tr key={s.id}>
                <td dir="auto">{s.name}</td>
                <td>{s.level}</td>
                <td>
                  <strong>{s.average == null ? '—' : `${s.average}%`}</strong>
                </td>
                {data.columns.map((l) => (
                  <td key={l}>
                    <GradeCell cell={s.cells[l]} />
                    {s.cells[l]?.waiting ? <span className="muted small-note"> {t('follow.toGrade', { n: s.cells[l].waiting })}</span> : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  )
}
