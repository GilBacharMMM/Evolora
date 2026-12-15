// Browser test (REQ-5.41, Gil 2026-12-15), Chrome on the test site: the class's "Open questions to
// grade" tab lists a question with answers waiting, with how many; pressing it opens the grading
// page at that question; once graded, it leaves the list.
// Test Students 5 and 6 answer a test-only lesson's written question; all is removed at the end.
//   node tools/test-to-grade.mjs
import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { soloTeacher } from './lib/test-helpers.mjs'
import { loadAll } from './load.mjs'
import { BROWSERS } from '../tests/screens/lib/browsers.mjs'
import { openSite, signInAs, goTo } from '../tests/screens/lib/helpers.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const CLASS = 'test-class'
const LESSON = 'sentback-test-teaching-he-1'
const STUDENTS = ['test-student-5', 'test-student-6']
let fails = 0
const check = (label, ok, d = '') => { if (!ok) fails++; console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && d ? ` (${d})` : ''}`) }
async function as(uid, fn) {
  const user = TEST.users.find((u) => u.uid === uid)
  const app = initializeApp(config, `${uid}-${Date.now()}-${Math.random()}`)
  await signInWithEmailAndPassword(getAuth(app), user.email, testPassword(user))
  const call = async (name, data) => (await httpsCallable(getFunctions(app, 'me-west1'), name)(data)).data
  try { return await fn({ call }) } finally { await deleteApp(app) }
}
const nameOf = (uid) => TEST.users.find((u) => u.uid === uid).name

const conn = await connect('test')
const ldb = conn.db
await loadAll(conn, ['tools/fixtures/' + LESSON], { log: () => {} })
await updateDoc(doc(ldb, 'lessons', LESSON), { classIds: arrayUnion(CLASS) })
const assignment = doc(ldb, 'classes', CLASS, 'assignments', 'test-assignment-' + LESSON)
await setDoc(assignment, { kind: 'lessons', courseId: null, lessonIds: [LESSON], everyone: true, studentIds: [], grades: 'usual', order: 'any', due: null, extensions: {}, createdBy: 'test', createdAt: new Date() })
const lesson = (await getDoc(doc(ldb, 'lessons', LESSON))).data()
const version = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', String(lesson.currentVersion)))).data()
const q = version.topics.flatMap((t) => t.blocks).find((b) => b.type === 'question' && b.kind === 'open')
const restoreTeachers = await soloTeacher(ldb, CLASS)
const prefs = STUDENTS.map((s) => doc(ldb, 'progress', `${s}__${LESSON}`))
for (const p of prefs) await deleteDoc(p)

const browser = await BROWSERS.chrome.launch()
try {
  for (const s of STUDENTS) await as(s, ({ call }) => call('answer', { lessonId: LESSON, questionId: q.id, value: `Answer of ${s}.` }))
  const tp = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  await openSite(tp)
  await signInAs(tp, 'en', 'Test Teacher 1')
  await goTo(tp, `/teacher/class/${CLASS}`)
  const tab = tp.getByRole('button', { name: /Open questions to grade|שאלות לבדיקה פתוחות/ })
  await tab.waitFor({ timeout: 30000 })
  check('the class menu has the "Open questions to grade" tab', true)
  await tab.click()
  const section = tp.locator('.to-grade-lesson', { hasText: lesson.title })
  await section.waitFor({ timeout: 30000 })
  const row = section.locator('.to-grade-question').first()
  const text = await row.innerText()
  check('the lesson and its question are listed, with 2 answers to grade', text.includes(q.prompt.slice(0, 15)) && /2 answers to grade|2 תשובות לבדיקה/.test(text), text)
  await tp.screenshot({ path: path.join(ROOT, 'tests/screens/out/to-grade.png') })
  await row.click()
  await tp.locator('.grading-question').waitFor({ timeout: 30000 })
  check('pressing it opens the grading page at that question', (await tp.locator('.grading-question').innerText()).includes(q.prompt.slice(0, 15)))
  for (const s of STUDENTS) await as('test-teacher-1', ({ call }) => call('gradeAnswer', { classId: CLASS, lessonId: LESSON, studentId: s, questionId: q.id, score: 1, comment: '' }))
  await goTo(tp, `/teacher/class/${CLASS}/to-grade`)
  await tp.locator('.to-grade-lesson, .message-card').first().waitFor({ timeout: 30000 })
  await tp.waitForTimeout(1000)
  check('once both are graded, the question leaves the list', (await tp.locator('.to-grade-lesson', { hasText: lesson.title }).count()) === 0)
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  await browser.close()
  for (const p of prefs) await deleteDoc(p)
  await restoreTeachers()
  await deleteDoc(assignment)
  for (const ver of (await getDocs(collection(ldb, 'lessons', LESSON, 'versions'))).docs) {
    for (const s of (await getDocs(collection(ver.ref, 'secret'))).docs) await deleteDoc(s.ref)
    await deleteDoc(ver.ref)
  }
  await deleteDoc(doc(ldb, 'lessons', LESSON))
}
console.log(fails ? `${fails} failed` : 'all passed')
finish(fails ? 1 : 0)
