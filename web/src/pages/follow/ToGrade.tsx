// The class's "Open questions to grade" tab (REQ-5.41, Gil 2026-12-15): every question with answers
// waiting for the teacher's grade, by lesson; pressing one opens the grading page at that question.

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { call } from '../../api'
import { navigate } from '../../router'
import { BackButton } from '../../components/BackButton'
import { ClassTabs } from '../../components/ClassTabs'
import type { Element } from '../../elements'
import { Loading, NotYours } from './shared'

interface ToGradeData {
  name: string
  color: string
  element: Element | null
  lessons: { lessonId: string; title: string; language: string; questions: { id: string; number: number | null; prompt: string; count: number }[] }[]
}

export function ToGrade({ classId }: { classId: string }) {
  const { t } = useTranslation()
  const [data, setData] = useState<ToGradeData | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    call<ToGradeData>('classToGrade', { classId })
      .then((d) => live && setData(d))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [classId])
  if (failed) return <NotYours />
  if (!data) {
    return (
      <main className="page">
        <BackButton />
        <Loading />
      </main>
    )
  }
  return (
    <main className="page">
      <BackButton />
      <ClassTabs classId={classId} name={data.name} color={data.color} element={data.element} active="toGrade" />
      {data.lessons.length === 0 ? (
        <p className="card message-card">{t('follow.nothingToGrade')}</p>
      ) : (
        data.lessons.map((l) => (
          <section key={l.lessonId} className="card to-grade-lesson">
            <h2 dir="auto">{l.title}</h2>
            <ul className="to-grade-list">
              {l.questions.map((q) => (
                <li key={q.id}>
                  <button type="button" className="to-grade-question" onClick={() => navigate(`/teacher/class/${classId}/lesson/${l.lessonId}/grade#question-${q.id}`)}>
                    <span className="to-grade-number">{q.number ? t('q.questionNumber', { number: q.number }) : ''}</span>
                    <span className="to-grade-prompt" dir="auto" lang={l.language}>
                      {q.prompt}
                    </span>
                    <span className="to-grade-count">{t('follow.answersToGrade', { count: q.count })}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </main>
  )
}
