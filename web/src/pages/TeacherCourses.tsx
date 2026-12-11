import { useEffect, useState } from 'react'
import { asElement, type Element } from '../elements'
import { useTranslation } from 'react-i18next'
import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from '../site'
import { BackButton } from '../components/BackButton'
import { ClassTabs } from '../components/ClassTabs'
import { TypeChip } from '../components/TypeChip'
import { navigate } from '../router'
import type { Course, CourseEntry, LessonSummary } from '../lesson/types'

interface Given {
  kind: 'course' | 'lessons'
  courseId: string | null
  lessonIds: string[]
  archived?: boolean
  // The course's optional lines for the class (REQ-5.38, D-131); null: as the course marks them.
  optional?: string[] | null
  createdAt: number
}

interface Data {
  name: string
  color: string
  element: Element | null
  // optional: the course's lines that are optional for this class (REQ-5.38, D-131).
  courses: { course: Course; archived: boolean; optional: string[] }[]
  singles: CourseEntry[]
}

// "Courses in the class" (REQ-5.35, D-91): everything the class was given, so the teacher can
// open any lesson quickly. Each course opens to its lessons in order, with each teaching
// lesson's practice lessons under it; lessons given one by one come after the courses; courses
// archived for the class are at the bottom. A lesson opens in the teacher's whole-lesson view
// (REQ-5.32, D-90). Only the class's own teachers can open it (REQ-3.4).
export function TeacherCourses({ classId }: { classId: string }) {
  const { t } = useTranslation()
  const [data, setData] = useState<Data | null>(null)
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      const c = await getDoc(doc(db, 'classes', classId))
      if (!c.exists()) throw new Error('not found')
      const given = (await getDocs(collection(db, 'classes', classId, 'assignments'))).docs
        .map((a) => ({ ...(a.data() as Omit<Given, 'createdAt'>), createdAt: a.data().createdAt?.toMillis?.() ?? 0 }))
        .sort((a, b) => a.createdAt - b.createdAt)

      // A course given several times (for example, to different students) appears once. It is
      // archived only when every one of its assignments is archived, as on the class settings tab.
      const courseIds = [...new Set(given.filter((g) => g.kind === 'course' && g.courseId).map((g) => g.courseId as string))]
      const courses = (
        await Promise.all(
          courseIds.map(async (id) => {
            const s = await getDoc(doc(db, 'courses', id)).catch(() => null)
            if (!s?.exists()) return null
            const mine = given.filter((g) => g.kind === 'course' && g.courseId === id)
            const archived = mine.every((g) => g.archived === true)
            const course = { id: s.id, ...(s.data() as Omit<Course, 'id'>) }
            // A line optional in any of the course's assignments here is optional for the class.
            const own = course.items.filter((it) => it.optional).map((it) => it.lessonId)
            const lines = new Set(mine.flatMap((g) => (Array.isArray(g.optional) ? g.optional : own)))
            return { course, archived, optional: course.items.map((it) => it.lessonId).filter((l) => lines.has(l)) }
          }),
        )
      ).filter((x): x is { course: Course; archived: boolean; optional: string[] } => x !== null)

      // Lessons given one by one, each once, in the order they were given.
      const singleIds = [...new Set(given.filter((g) => g.kind === 'lessons').flatMap((g) => g.lessonIds || []))]
      const singles = (
        await Promise.all(
          singleIds.map(async (id) => {
            const s = await getDoc(doc(db, 'lessons', id)).catch(() => null)
            if (!s?.exists()) return null
            const l = s.data() as Omit<LessonSummary, 'id'>
            return { lessonId: id, title: l.title, type: l.type }
          }),
        )
      ).filter((x): x is CourseEntry => x !== null)

      if (live) setData({ name: c.data().name, color: c.data().color || '#0E6B73', element: asElement(c.data().element), courses, singles })
    })().catch(() => live && setBlocked(true))
    return () => {
      live = false
    }
  }, [classId])

  if (blocked) {
    return (
      <main className="page narrow">
        <BackButton />
        <div className="card message-card">
          <p>{t('teacher.classNotYours')}</p>
        </div>
      </main>
    )
  }
  if (!data) {
    return (
      <main className="page narrow">
        <p className="loading">{t('common.loading')}</p>
      </main>
    )
  }

  const active = data.courses.filter((c) => !c.archived)
  const archived = data.courses.filter((c) => c.archived)
  const nothing = data.courses.length === 0 && data.singles.length === 0

  return (
    <main className="page narrow">
      <BackButton />
      <ClassTabs classId={classId} name={data.name} color={data.color} element={data.element} active="courses" />
      <section className="card list-card-padded class-courses">
        <p className="muted">{nothing ? t('follow.nothingGiven') : t('follow.coursesIntro')}</p>
        {active.map(({ course, optional }) => (
          <CourseItem key={course.id} course={course} classId={classId} optional={optional} />
        ))}
        {data.singles.length > 0 && (
          <details className="class-course">
            <summary>
              <span className="class-course-title">{t('follow.singleLessons')}</span>
              <span className="muted">{t('follow.lessonCount', { count: data.singles.length })}</span>
            </summary>
            <ul className="class-course-lessons">
              {data.singles.map((l) => (
                <LessonLine key={l.lessonId} lesson={l} classId={classId} />
              ))}
            </ul>
          </details>
        )}
        {archived.length > 0 && (
          <details className="class-courses-archived">
            <summary>
              {t('follow.archivedCourses')} ({archived.length})
            </summary>
            {archived.map(({ course, optional }) => (
              <CourseItem key={course.id} course={course} classId={classId} optional={optional} />
            ))}
          </details>
        )}
      </section>
    </main>
  )
}

// One course: its title, opening to its lessons in order, practice lessons under their teaching lesson.
// Each line has an "Optional" box (REQ-5.38, D-131): the teacher makes it optional for the class, or
// required again.
function CourseItem({ course, classId, optional: given }: { course: Course; classId: string; optional: string[] }) {
  const { t } = useTranslation()
  const count = course.items.reduce((n, it) => n + 1 + it.practice.length, 0)
  const [optional, setOptional] = useState(given)
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState(false)
  async function toggle(lessonId: string, on: boolean) {
    setBusy(lessonId)
    setProblem(false)
    try {
      const r = await httpsCallable<unknown, { optional: string[] }>(functions, 'setOptionalLine')({ classId, courseId: course.id, lessonId, optional: on })
      setOptional(r.data.optional)
    } catch {
      setProblem(true)
    } finally {
      setBusy(null)
    }
  }
  return (
    <details className="class-course">
      <summary>
        <span className="class-course-title" dir="auto">
          {course.title}
        </span>
        <span className="muted">{t('follow.lessonCount', { count })}</span>
      </summary>
      {problem && (
        <p className="answer-problem" role="alert">
          {t('teacher.actionFailed')}
        </p>
      )}
      <ul className="class-course-lessons">
        {course.items.map((it) => (
          <LessonLine
            key={it.lessonId}
            lesson={it}
            classId={classId}
            option={
              <label className="course-line-optional">
                <input type="checkbox" checked={optional.includes(it.lessonId)} disabled={busy !== null} onChange={(e) => void toggle(it.lessonId, e.target.checked)} aria-label={t('courseEditor.optionalFor', { title: it.title })} />
                <span>{t('courseEditor.optional')}</span>
              </label>
            }
          >
            {it.practice.length > 0 && (
              <ul className="class-course-practice">
                {it.practice.map((p) => (
                  <LessonLine key={p.lessonId} lesson={p} classId={classId} />
                ))}
              </ul>
            )}
          </LessonLine>
        ))}
      </ul>
    </details>
  )
}

// A lesson that opens in the teacher's whole-lesson view (REQ-5.32, D-90), for this class, where the
// teacher can remove questions for the class (REQ-5.36).
function LessonLine({ lesson, classId, option, children }: { lesson: CourseEntry; classId: string; option?: React.ReactNode; children?: React.ReactNode }) {
  const button = (
    <button type="button" className="class-course-lesson" onClick={() => navigate(`/lesson/${lesson.lessonId}?class=${classId}`)}>
      <TypeChip type={lesson.type} />
      <span dir="auto">{lesson.title}</span>
    </button>
  )
  return (
    <li>
      {option ? (
        <div className="class-course-line">
          {button}
          {option}
        </div>
      ) : (
        button
      )}
      {children}
    </li>
  )
}
