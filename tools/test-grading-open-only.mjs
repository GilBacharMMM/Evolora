// Browser test (REQ-5.12, Gil 2026-12-19), Chrome on the test site: the grading page shows only
// answers still to check. Test Students 4, 5 and 6 answer an open question; the teacher grades 4 and
// sends 5 back. The arrows then reach only 6; "Show checked answers too" brings 4 back; after 6 is
// graded the page says all answers are checked. Test-only lesson; all removed at the end.
//   node tools/test-grading-open-only.mjs
import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore'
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
const STUDENTS = ['test-student-4', 'test-student-5', 'test-student-6']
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
  const [graded, sentBack, open] = STUDENTS
  await as('test-teacher-1', async ({ call }) => {
    await call('gradeAnswer', { classId: CLASS, lessonId: LESSON, studentId: graded, questionId: q.id, score: 0.8 })
    await call('sendBack', { classId: CLASS, lessonId: LESSON, studentId: sentBack, mode: 'corrections', questionIds: [q.id], note: '', questionComment: true })
  })
  const tp = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  tp.on('dialog', (d) => d.accept())
  await openSite(tp)
  await signInAs(tp, 'en', 'Test Teacher 1')
  await goTo(tp, `/teacher/class/${CLASS}/lesson/${LESSON}/grade`)
  const who = tp.locator('.grading-nav strong')
  await who.waitFor({ timeout: 30000 })
  const seen = new Set([(await who.innerText()).trim()])
  const walk = async () => {
    await tp.locator('body').click({ position: { x: 5, y: 5 } })
    for (const key of ['Alt+ArrowLeft', 'Alt+ArrowLeft', 'Alt+ArrowRight', 'Alt+ArrowRight', 'Alt+ArrowRight', 'Alt+ArrowLeft']) {
      await tp.keyboard.press(key)
      await tp.waitForTimeout(500)
      seen.add((await who.innerText()).trim())
    }
  }
  await walk()
  check('the page opens on the one answer still to check', [...seen][0] === nameOf(open), [...seen][0])
  check('the arrows reach only answers still to check', seen.size === 1 && seen.has(nameOf(open)), [...seen].join(', '))
  check('the sent-back answer is not on the page', !seen.has(nameOf(sentBack)))
  await tp.getByLabel(/Show checked answers too|הצגת תשובות שכבר נבדקו/).check()
  await walk()
  check('with "Show checked answers too", the graded answer can be reached', seen.has(nameOf(graded)), [...seen].join(', '))
  check('the sent-back answer still is not there', !seen.has(nameOf(sentBack)))
  await tp.getByLabel(/Show checked answers too|הצגת תשובות שכבר נבדקו/).uncheck()
  for (let i = 0; i < 4 && (await who.innerText()).trim() !== nameOf(open); i++) { await tp.keyboard.press('Alt+ArrowLeft'); await tp.waitForTimeout(400) }
  await tp.locator('.score-input input').fill('70')
  await tp.locator('.grading-actions button[type=submit]').click()
  await tp.getByText(/All answers are checked|כל התשובות נבדקו/).waitFor({ timeout: 20000 })
  check('after the last one is graded, the page says all answers are checked', true)
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  await browser.close()
  // Red flags the test-only lesson raised (its matching question).
  for (const f of (await getDocs(query(collection(ldb, 'flags'), where('lessonId', '==', LESSON)))).docs) await deleteDoc(f.ref)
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
