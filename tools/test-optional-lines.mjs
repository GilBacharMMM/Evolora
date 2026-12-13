#!/usr/bin/env node
// End-to-end test of optional lines in a course (REQ-5.38, D-131) on the test site. For the time of
// the test it loads the blanks test-only lesson, makes a test-only course with it as an optional line,
// and gives that course to Test Student 1 in the test class with a due date in the past. It checks:
// giving accepts only lines of the course; the lesson is never late and raises no red flag; its grade
// shows to the teacher but leaves the student's average as it was; the student's course page shows it
// open with the label "Optional" (Chrome). At the end everything is removed.
//
//   node tools/test-optional-lines.mjs

import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, deleteDoc, doc, getDoc, getDocs, initializeFirestore, query, setDoc, where } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { loadAll } from './load.mjs'
import { BROWSERS } from '../tests/screens/lib/browsers.mjs'
import { goTo, openSite, signInAs } from '../tests/screens/lib/helpers.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const CLASS = 'test-class'
const STUDENT = 'test-student-1'
const TEACHER = 'test-teacher-1'
const LESSON = 'blanks-test-teaching-he-1'
const COURSE = 'test-optional-lines-course'
let failures = 0
let count = 0
function check(label, ok, detail = '') {
  count++
  if (!ok) failures++
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && detail ? ` (${detail})` : ''}`)
}
async function as(uid, fn) {
  const user = TEST.users.find((u) => u.uid === uid)
  const app = initializeApp(config, `${uid}-${Date.now()}-${Math.random()}`)
  await signInWithEmailAndPassword(getAuth(app), user.email, testPassword(user))
  initializeFirestore(app, {})
  const call = async (name, data) => (await httpsCallable(getFunctions(app, 'me-west1'), name)(data)).data
  try {
    return await fn({ call })
  } finally {
    await deleteApp(app)
  }
}
const refused = async (action) => {
  try {
    await action()
    return false
  } catch {
    return true
  }
}

const conn = await connect('test')
const ldb = conn.db
await loadAll(conn, ['tools/fixtures/blanks-test-teaching-he-1'], { log: () => {} })
const lesson = (await getDoc(doc(ldb, 'lessons', LESSON))).data()
await setDoc(doc(ldb, 'courses', COURSE), {
  title: 'Test course: optional lines',
  language: 'he',
  subject: 'test',
  grade: 7,
  description: '',
  public: false,
  creator: 'test',
  licence: 'CC BY-SA 4.0',
  items: [{ lessonId: LESSON, title: lesson.title, type: 'teaching', kind: 'teaching', practice: [], optional: true }],
  lessonIds: [LESSON],
  classIds: [],
  revision: 1,
  editedInApp: false,
})
const given = []
const cleanUp = async () => {
  for (const id of given) await deleteDoc(doc(ldb, 'classes', CLASS, 'assignments', id)).catch(() => {})
  await deleteDoc(doc(ldb, 'progress', `${STUDENT}__${LESSON}`)).catch(() => {})
  await deleteDoc(doc(ldb, 'lessonTime', `${STUDENT}__${LESSON}`)).catch(() => {})
  for (const f of (await getDocs(query(collection(ldb, 'flags'), where('classId', '==', CLASS), where('lessonId', '==', LESSON)))).docs) await deleteDoc(f.ref)
  await deleteDoc(doc(ldb, 'courses', COURSE)).catch(() => {})
  for (const ver of (await getDocs(collection(ldb, 'lessons', LESSON, 'versions'))).docs) {
    for (const s of (await getDocs(collection(ver.ref, 'secret'))).docs) await deleteDoc(s.ref)
    await deleteDoc(ver.ref)
  }
  await deleteDoc(doc(ldb, 'lessons', LESSON)).catch(() => {})
}
const row = (o) => o.students.find((r) => r.id === STUDENT)

try {
  await deleteDoc(doc(ldb, 'progress', `${STUDENT}__${LESSON}`)).catch(() => {})
  const before = row(await as(TEACHER, ({ call }) => call('classOverview', { classId: CLASS })))
  const base = { classId: CLASS, courseId: COURSE, studentIds: [STUDENT], order: 'oneByOne', due: Date.now() - 86400000, afterDue: 'lock', reduceBy: 0 }

  check('giving refuses an optional line that is not in the course', await as(TEACHER, ({ call }) => refused(() => call('assign', { ...base, optional: ['not-in-course'] }))))
  const r = await as(TEACHER, ({ call }) => call('assign', base))
  given.push(r.assignmentId)
  const a = (await getDoc(doc(ldb, 'classes', CLASS, 'assignments', r.assignmentId))).data()
  check('given without a choice: the course\'s own optional lines count', a.optional === null)

  const o1 = await as(TEACHER, ({ call }) => call('classOverview', { classId: CLASS }))
  const c1 = row(o1).cells[LESSON]
  check('not done: "not done" with no number, no due date, not late', c1?.kind === 'optionalNotDone' && c1.percent == null && c1.due == null && c1.late === false, JSON.stringify(c1))
  check('the student\'s average is unchanged', row(o1).average === before.average, `${before.average} -> ${row(o1).average}`)
  check('no red flag for not doing it, past the due date', !o1.flags.some((f) => f.uid === STUDENT && f.lessonId === LESSON))
  check('not in the course\'s required lessons', !(o1.courses.find((c) => c.courseId === COURSE)?.required || []).includes(LESSON))

  // The student answers every question right, so the lesson is finished with a grade.
  const version = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', String(lesson.currentVersion)))).data()
  const secret = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', String(lesson.currentVersion), 'secret', 'answers'))).data().questions
  const questions = version.topics.flatMap((t) => t.blocks).filter((b) => b.type === 'question')
  await as(STUDENT, async ({ call }) => {
    for (const q of questions) {
      const right = ['זהב', 'משקל', 'צפיפות', 'נפח']
      const card = (text) => q.cards.find((k) => k.text === text).id
      const value = q.kind === 'blanks' && q.blanksKind === 'typed' ? right : q.kind === 'blanks' && q.blanksKind === 'words' ? right.map(card) : secret[q.id].correct
      await call('answer', { lessonId: LESSON, questionId: q.id, value })
    }
  })
  const p = (await getDoc(doc(ldb, 'progress', `${STUDENT}__${LESSON}`))).data()
  check('the student\'s answers are recorded and the lesson is finished', !!p?.finished, JSON.stringify(p?.grade))
  const o2 = await as(TEACHER, ({ call }) => call('classOverview', { classId: CLASS }))
  const c2 = row(o2).cells[LESSON]
  check('done: the teacher sees the grade, marked as not in the average', c2?.kind === 'grade' && c2.percent === 100 && c2.noAverage === true && c2.late === false, JSON.stringify(c2))
  check('the student\'s average is still unchanged', row(o2).average === before.average, `${before.average} -> ${row(o2).average}`)

  // The student's course page (Chrome): open, with the label "Optional". Their work is removed first,
  // so the lesson isn't done.
  await deleteDoc(doc(ldb, 'progress', `${STUDENT}__${LESSON}`))
  const browser = await BROWSERS.chrome.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
    await openSite(page)
    await signInAs(page, 'en', 'Test Student 1')
    await goTo(page, `/class/${CLASS}/course/${COURSE}`)
    const line = page.locator('.work-row', { hasText: lesson.title }).first()
    await line.waitFor({ timeout: 30000 })
    check('the student sees the lesson open, with the label "Optional"', (await line.isEnabled()) && (await line.locator('.optional-chip').count()) === 1 && (await line.locator('.due-chip').count()) === 0)
    // The count line shows required and optional lessons apart (Gil, 2026-12-12).
    const counts = await page.locator('.progress-text').first().innerText()
    check('the count line shows required and optional lessons apart', /(Required lessons done: 0 of 0|שיעורי חובה שהושלמו: 0 מתוך 0)/.test(counts) && /(Optional lessons: 0 of 1|שיעורי רשות: 0 מתוך 1)/.test(counts), counts)
    await page.screenshot({ path: path.join(ROOT, 'tests/screens/out/optional-line.png') })

    // The teacher changes it on "Courses in the class" (Gil, 2026-12-11): unticking makes it required.
    const tpage = await (await browser.newContext()).newPage({ viewport: { width: 1366, height: 768 } })
    await openSite(tpage)
    await signInAs(tpage, 'en', 'Test Teacher 1')
    await goTo(tpage, `/teacher/class/${CLASS}/courses`)
    const course = tpage.locator('details.class-course', { hasText: 'Test course: optional lines' })
    await course.locator('summary').click()
    const box = course.locator('.course-line-optional input')
    await box.waitFor({ timeout: 30000 })
    check('the courses tab shows "Optional" ticked next to the line', await box.isChecked())
    await box.click()
    for (let i = 0; i < 60 && !((await box.isChecked()) === false && (await box.isEnabled())); i++) await tpage.waitForTimeout(500)
    const a2 = (await getDoc(doc(ldb, 'classes', CLASS, 'assignments', given[0]))).data()
    check('unticking it makes the line required for the class', Array.isArray(a2.optional) && a2.optional.length === 0, JSON.stringify(a2.optional))
    const o3 = await as(TEACHER, ({ call }) => call('classOverview', { classId: CLASS }))
    const c3 = row(o3).cells[LESSON]
    check('required again: not done counts, with its due date', c3?.kind === 'notDone' && c3.due != null && !c3.noAverage, JSON.stringify(c3))
    await box.click()
    for (let i = 0; i < 60 && !((await box.isChecked()) === true && (await box.isEnabled())); i++) await tpage.waitForTimeout(500)
    const a3 = (await getDoc(doc(ldb, 'classes', CLASS, 'assignments', given[0]))).data()
    check('ticking it again makes it optional again', JSON.stringify(a3.optional) === JSON.stringify([LESSON]), JSON.stringify(a3.optional))
    check('a line not in the course is refused', await as(TEACHER, ({ call }) => refused(() => call('setOptionalLine', { classId: CLASS, courseId: COURSE, lessonId: 'not-in-course', optional: true }))))
    check('a student can\'t change it', await as(STUDENT, ({ call }) => refused(() => call('setOptionalLine', { classId: CLASS, courseId: COURSE, lessonId: LESSON, optional: false }))))
  } finally {
    await browser.close()
  }
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  await cleanUp()
}
console.log(`\n${count - failures} of ${count} optional line tests passed.`)
finish(failures ? 1 : 0)
