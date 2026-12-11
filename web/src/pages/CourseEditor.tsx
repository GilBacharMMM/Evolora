import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from '../site'
import { navigate } from '../router'
import { LangChip, LevelChip, TypeChip } from '../components/TypeChip'
import { useLessonLevels } from '../lessonLevels'
import type { LessonType } from '../lesson/types'
import { addBack, addLesson, canStandAlone, courseLessonIds, matchesSearch, moveLine, removedRelated, removeLine, removeUnder, sameLines, setOptional, type EditLine, type EditorLesson } from '../courseEdit'

// The course editor (REQ-4.38, D-123), for system admins only: the list of all courses with
// "New course", and the editor of one course.

interface StoredCourse {
  title: string
  description?: string
  public?: boolean
  revision?: number
  classIds?: string[]
  items?: { lessonId: string; practice?: { lessonId: string }[]; optional?: boolean }[]
}

interface Lesson extends EditorLesson {
  type: LessonType
  language?: string
}

interface SaveResult {
  id: string
  revision: number
  classes: number
  reached: number
}

const saveCourse = (data: unknown) => httpsCallable<unknown, SaveResult>(functions, 'saveCourse')(data).then((r) => r.data)
const reasonOf = (e: unknown) => ((e as { details?: { reason?: string } })?.details?.reason || (e as { message?: string })?.message || '') as string

function BackTo({ to, dirty }: { to: string; dirty?: boolean }) {
  const { t } = useTranslation()
  return (
    <button type="button" className="back-button" onClick={() => (!dirty || window.confirm(t('courseEditor.leaveUnsaved'))) && navigate(to)}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="flip-rtl" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 5l-7 7 7 7" />
      </svg>
      <span>{t('common.back')}</span>
    </button>
  )
}

// All courses, and a new course with a title and a short description (REQ-4.38).
export function CourseList() {
  const { t } = useTranslation()
  const [courses, setCourses] = useState<(StoredCourse & { id: string })[] | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    getDocs(collection(db, 'courses'))
      .then((s) => live && setCourses(s.docs.map((d) => ({ id: d.id, ...(d.data() as StoredCourse) })).sort((a, b) => a.title.localeCompare(b.title))))
      .catch(() => live && setCourses([]))
    return () => {
      live = false
    }
  }, [])

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return setError(t('courseEditor.noTitle'))
    setBusy(true)
    setError('')
    try {
      const r = await saveCourse({ title, description, public: false, items: [], revision: 0 })
      navigate(`/admin/courses/${r.id}`)
    } catch (err) {
      setError(t(`courseEditor.error.${reasonOf(err)}`, { defaultValue: t('courseEditor.error.other') }))
      setBusy(false)
    }
  }

  const count = (c: StoredCourse) => (c.items || []).reduce((n, it) => n + 1 + (it.practice || []).length, 0)
  return (
    <main className="page">
      <BackTo to="/" />
      <h1 className="page-title">{t('courseEditor.title')}</h1>
      <p className="muted">{t('courseEditor.intro')}</p>
      <form className="card course-new" onSubmit={create} aria-labelledby="new-course-title">
        <h2 id="new-course-title" className="section-title">
          {t('courseEditor.newCourse')}
        </h2>
        <label>
          <span>{t('courseEditor.courseTitle')}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" maxLength={120} required />
        </label>
        <label>
          <span>{t('courseEditor.description')}</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} dir="auto" maxLength={500} rows={2} />
        </label>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div>
          <button type="submit" className="button primary" disabled={busy}>
            {t('courseEditor.create')}
          </button>
        </div>
      </form>
      <section className="card list-card" aria-labelledby="all-courses-title">
        <h2 id="all-courses-title" className="section-title">
          {t('courseEditor.allCourses')}
        </h2>
        {courses === null ? (
          <p className="loading">{t('common.loading')}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('courseEditor.courseTitle')}</th>
                <th>{t('courseEditor.lessonCount')}</th>
                <th>{t('courseEditor.classCount')}</th>
                <th>{t('courseEditor.shown')}</th>
                <th>
                  <span className="visually-hidden">{t('courseEditor.edit')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {courses.map((c) => (
                <tr key={c.id}>
                  <td>
                    <span dir="auto">{c.title}</span>
                    {c.description && (
                      <span className="muted small-note course-row-description" dir="auto">
                        {c.description}
                      </span>
                    )}
                  </td>
                  <td>{count(c)}</td>
                  <td>{(c.classIds || []).length}</td>
                  <td>{c.public ? t('courseEditor.public') : t('courseEditor.private')}</td>
                  <td>
                    <button type="button" className="button secondary" onClick={() => navigate(`/admin/courses/${c.id}`)} aria-label={`${t('courseEditor.edit')}: ${c.title}`}>
                      {t('courseEditor.edit')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  )
}

const toLines = (c: StoredCourse): EditLine[] => (c.items || []).map((it) => ({ lessonId: it.lessonId, practice: (it.practice || []).map((p) => p.lessonId), ...(it.optional ? { optional: true } : {}) }))

// The editor of one course (REQ-4.38): the course's lessons and all lessons side by side.
export function CourseEditor({ courseId }: { courseId: string }) {
  const { t } = useTranslation()
  const levels = useLessonLevels()
  const [lessons, setLessons] = useState<Lesson[] | null>(null)
  const [loaded, setLoaded] = useState<(StoredCourse & { lines: EditLine[] }) | null | 'missing'>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [lines, setLines] = useState<EditLine[]>([])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<{ kind: 'good' | 'bad'; text: string; reload?: boolean } | null>(null)
  const [saving, setSaving] = useState(false)
  const [said, setSaid] = useState('')
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)
  const lineRefs = useRef<(HTMLLIElement | null)[]>([])

  useEffect(() => {
    let live = true
    ;(async () => {
      const [l, c] = await Promise.all([getDocs(collection(db, 'lessons')), getDoc(doc(db, 'courses', courseId))])
      if (!live) return
      setLessons(l.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Lesson, 'id'>) })).sort((a, b) => a.title.localeCompare(b.title)))
      if (!c.exists()) return setLoaded('missing')
      const data = c.data() as StoredCourse
      const start = { ...data, lines: toLines(data) }
      setLoaded(start)
      setTitle(data.title || '')
      setDescription(data.description || '')
      setIsPublic(!!data.public)
      setLines(start.lines)
    })().catch(() => live && setLoaded('missing'))
    return () => {
      live = false
    }
  }, [courseId])

  const byId = useMemo(() => Object.fromEntries((lessons || []).map((l) => [l.id, l])), [lessons])
  const inCourse = courseLessonIds(lines)
  const base = loaded && loaded !== 'missing' ? loaded : null
  const dirty = !!base && (title !== base.title || description !== (base.description || '') || isPublic !== !!base.public || !sameLines(lines, base.lines))

  // Leaving the page with unsaved changes asks first (REQ-4.38).
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  if (loaded === 'missing') {
    return (
      <main className="page narrow">
        <BackTo to="/admin/courses" />
        <p className="notice">{t('courseEditor.noSuchCourse')}</p>
      </main>
    )
  }
  if (!base || !lessons) {
    return (
      <main className="page">
        <p className="loading">{t('common.loading')}</p>
      </main>
    )
  }

  const titleOf = (id: string) => byId[id]?.title || id
  const change = (next: EditLine[], message = '') => {
    setLines(next)
    setStatus(null)
    if (message) setSaid(message)
  }
  const add = (l: Lesson) => {
    const next = addLesson(lines, l, lessons)
    const brought = courseLessonIds(next).size - inCourse.size - 1
    change(next, brought > 0 ? t('courseEditor.addedWith', { title: l.title, count: brought }) : t('courseEditor.added', { title: l.title }))
  }
  const move = (from: number, to: number) => {
    if (to < 0 || to >= lines.length) return
    change(moveLine(lines, from, to), t('courseEditor.moved', { title: titleOf(lines[from].lessonId), place: to + 1 }))
    // Keep the keyboard on the arrow of the line that moved.
    requestAnimationFrame(() => lineRefs.current[to]?.querySelector<HTMLButtonElement>(to < from ? '.move-up' : '.move-down')?.focus())
  }

  const save = async () => {
    if (!title.trim()) return setStatus({ kind: 'bad', text: t('courseEditor.noTitle') })
    setSaving(true)
    setStatus(null)
    try {
      const r = await saveCourse({ id: courseId, revision: base.revision || 0, title, description, public: isPublic, items: lines })
      setLoaded({ ...base, title: title.replace(/\s+/g, ' ').trim(), description: description.replace(/\s+/g, ' ').trim(), public: isPublic, revision: r.revision, lines })
      setTitle((v) => v.replace(/\s+/g, ' ').trim())
      setDescription((v) => v.replace(/\s+/g, ' ').trim())
      setStatus({ kind: 'good', text: r.classes ? t('courseEditor.savedClasses', { count: r.classes }) : t('courseEditor.saved') })
    } catch (err) {
      const reason = reasonOf(err)
      setStatus({ kind: 'bad', text: t(`courseEditor.error.${reason}`, { defaultValue: t('courseEditor.error.other') }), reload: reason === 'changedElsewhere' })
    }
    setSaving(false)
  }

  const shown = lessons.filter((l) => matchesSearch(l, search))
  const classes = (base.classIds || []).length

  return (
    <main className="page course-editor-page">
      <BackTo to="/admin/courses" dirty={dirty} />
      <div className="page-head">
        <h1 className="page-title" dir="auto">
          {base.title}
        </h1>
        <div className="page-head-actions">
          {dirty && <span className="unsaved-mark">{t('courseEditor.unsaved')}</span>}
          <button type="button" className="button primary" onClick={save} disabled={saving || !dirty}>
            {t('courseEditor.save')}
          </button>
        </div>
      </div>
      {status && (
        <p className={status.kind === 'good' ? 'notice good' : 'notice'} role={status.kind === 'good' ? 'status' : 'alert'}>
          {status.text}{' '}
          {status.reload && (
            <button type="button" className="link-button" onClick={() => location.reload()}>
              {t('courseEditor.openAgain')}
            </button>
          )}
        </p>
      )}
      <section className="card course-details" aria-label={t('courseEditor.details')}>
        <label>
          <span>{t('courseEditor.courseTitle')}</span>
          <input value={title} onChange={(e) => (setTitle(e.target.value), setStatus(null))} dir="auto" maxLength={120} />
        </label>
        <label>
          <span>{t('courseEditor.description')}</span>
          <textarea value={description} onChange={(e) => (setDescription(e.target.value), setStatus(null))} dir="auto" maxLength={500} rows={2} />
        </label>
        <label className="course-public">
          <input type="checkbox" checked={isPublic} onChange={(e) => (setIsPublic(e.target.checked), setStatus(null))} />
          <span>{t('courseEditor.makePublic')}</span>
        </label>
        <p className="muted small-note">{classes ? t('courseEditor.givenTo', { count: classes }) : t('courseEditor.givenToNone')}</p>
      </section>
      <p className="visually-hidden" aria-live="polite">
        {said}
      </p>

      <div className="course-editor">
        {/* The course's lessons: on the left in English, on the right in Hebrew and Arabic. */}
        <section className="card course-lines" aria-labelledby="course-lines-title">
          <h2 id="course-lines-title" className="section-title">
            {t('courseEditor.courseLessons')}
          </h2>
          {lines.length === 0 && <p className="muted">{t('courseEditor.empty')}</p>}
          <ol className="course-line-list">
            {lines.map((line, i) => {
              const lesson = byId[line.lessonId]
              const back = lesson?.type === 'teaching' ? removedRelated(lines, i, lessons) : []
              return (
                <li
                  key={line.lessonId}
                  ref={(el) => {
                    lineRefs.current[i] = el
                  }}
                  className={`course-line${dragFrom === i ? ' dragging' : ''}${dragOver === i && dragFrom !== null && dragFrom !== i ? (dragFrom < i ? ' drop-after' : ' drop-before') : ''}`}
                  draggable
                  onDragStart={(e) => {
                    setDragFrom(i)
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', line.lessonId)
                  }}
                  onDragOver={(e) => {
                    if (dragFrom === null) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    if (dragOver !== i) setDragOver(i)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (dragFrom !== null) move(dragFrom, i)
                    setDragFrom(null)
                    setDragOver(null)
                  }}
                  onDragEnd={() => {
                    setDragFrom(null)
                    setDragOver(null)
                  }}
                >
                  <div className="course-line-main">
                    <span className="drag-handle" aria-hidden="true" title={t('courseEditor.drag')}>
                      ⠿
                    </span>
                    <span className="course-line-number">{i + 1}.</span>
                    {lesson && <TypeChip type={lesson.type} />}
                    <LevelChip level={levels[line.lessonId]} />
                    <span className="course-line-title" dir="auto">
                      {titleOf(line.lessonId)}
                    </span>
                    {/* An optional line (REQ-5.38, D-131). */}
                    <label className="course-line-optional">
                      <input type="checkbox" checked={!!line.optional} onChange={(e) => change(setOptional(lines, i, e.target.checked), t(e.target.checked ? 'courseEditor.madeOptional' : 'courseEditor.madeRequired', { title: titleOf(line.lessonId) }))} aria-label={t('courseEditor.optionalFor', { title: titleOf(line.lessonId) })} />
                      <span>{t('courseEditor.optional')}</span>
                    </label>
                    <span className="course-line-actions">
                      <button type="button" className="icon-button move-up" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={t('courseEditor.moveUp', { title: titleOf(line.lessonId) })} title={t('courseEditor.moveUpShort')}>
                        ↑
                      </button>
                      <button type="button" className="icon-button move-down" onClick={() => move(i, i + 1)} disabled={i === lines.length - 1} aria-label={t('courseEditor.moveDown', { title: titleOf(line.lessonId) })} title={t('courseEditor.moveDownShort')}>
                        ↓
                      </button>
                      <button type="button" className="icon-button remove" onClick={() => change(removeLine(lines, i), t('courseEditor.removed', { title: titleOf(line.lessonId) }))} aria-label={t('courseEditor.remove', { title: titleOf(line.lessonId) })} title={t('courseEditor.removeShort')}>
                        ×
                      </button>
                    </span>
                  </div>
                  {(line.practice.length > 0 || back.length > 0) && (
                    <ul className="course-under">
                      {line.practice.map((p) => (
                        <li key={p}>
                          {byId[p] && <TypeChip type={byId[p].type} />}
                          <LevelChip level={levels[p]} />
                          <span className="course-line-title" dir="auto">
                            {titleOf(p)}
                          </span>
                          <button type="button" className="icon-button remove" onClick={() => change(removeUnder(lines, i, p), t('courseEditor.removed', { title: titleOf(p) }))} aria-label={t('courseEditor.remove', { title: titleOf(p) })} title={t('courseEditor.removeShort')}>
                            ×
                          </button>
                        </li>
                      ))}
                      {back.map((p) => (
                        <li key={p} className="course-under-removed">
                          <span className="course-line-title muted" dir="auto">
                            {titleOf(p)}
                          </span>
                          <button type="button" className="link-button" onClick={() => change(addBack(lines, i, p, lessons), t('courseEditor.added', { title: titleOf(p) }))}>
                            {t('courseEditor.addBack')}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ol>
        </section>

        {/* All lessons in Evolora, with the search box above them. */}
        <section className="card course-library" aria-labelledby="course-library-title">
          <h2 id="course-library-title" className="section-title">
            {t('courseEditor.allLessons')}
          </h2>
          <label className="course-search">
            <span className="visually-hidden">{t('courseEditor.search')}</span>
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} dir="auto" placeholder={t('courseEditor.searchPlaceholder')} />
          </label>
          <p className="muted small-note">{t('library.count', { shown: shown.length, total: lessons.length })}</p>
          <ul className="library-lessons">
            {shown.map((l) => (
              <li key={l.id} className="library-lesson">
                <div className="library-lesson-head">
                  <TypeChip type={l.type} />
                  <LangChip language={l.language} />
                  <LevelChip level={levels[l.id]} />
                  <span className="course-line-title" dir="auto">
                    {l.title}
                  </span>
                  {inCourse.has(l.id) ? (
                    <span className="muted small-note in-course">{t('courseEditor.inCourse')}</span>
                  ) : canStandAlone(l.type) ? (
                    <button type="button" className="button secondary small" onClick={() => add(l)} aria-label={t('courseEditor.addLesson', { title: l.title })}>
                      {t('courseEditor.add')}
                    </button>
                  ) : (
                    <span className="muted small-note in-course">{t('courseEditor.withTeaching')}</span>
                  )}
                </div>
                {l.description && (
                  <p className="library-lesson-description muted" dir="auto">
                    {l.description}
                  </p>
                )}
                {(l.tags || []).length > 0 && (
                  <p className="library-lesson-tags" dir="auto">
                    {(l.tags || []).map((tag) => (
                      <span key={tag} className="tag-chip">
                        {tag}
                      </span>
                    ))}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  )
}
