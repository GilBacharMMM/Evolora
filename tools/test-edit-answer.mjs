// Browser test (REQ-4.4, D-140), Chrome on the test site: a student can edit a written answer, as
// often as they like, until the teacher checks it; then the button is gone and the service refuses.
// Test Student 6 answers a test-only lesson's written question; all is removed at the end.
//   node tools/test-edit-answer.mjs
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
const STUDENT = 'test-student-6'
let fails = 0
const check = (label, ok, d = '') => { if (!ok) fails++; console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && d ? ` (${d})` : ''}`) }
async function as(uid, fn) {
  const user = TEST.users.find((u) => u.uid === uid)
  const app = initializeApp(config, `${uid}-${Date.now()}-${Math.random()}`)
  await signInWithEmailAndPassword(getAuth(app), user.email, testPassword(user))
  const call = async (name, data) => (await httpsCallable(getFunctions(app, 'me-west1'), name)(data)).data
  try { return await fn({ call }) } finally { await deleteApp(app) }
}
const refused = async (fn) => { try { await fn(); return false } catch { return true } }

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
const pref = doc(ldb, 'progress', `${STUDENT}__${LESSON}`)
await deleteDoc(pref)

const browser = await BROWSERS.chrome.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  await openSite(page)
  await signInAs(page, 'en', 'Test Student 6')
  await goTo(page, `/lesson/${LESSON}`)
  const card = page.locator(`[data-question="${q.id}"]`)
  const box = card.locator('textarea')
  await box.waitFor({ timeout: 30000 })
  await box.fill('First text.')
  await card.locator('.check-button').click()
  const edit = card.locator('.edit-answer')
  await edit.waitFor({ timeout: 20000 })
  check('after sending, the answer has an "Edit the answer" button', true)
  for (const text of ['Second text.', 'Third text.']) {
    await edit.click()
    await box.fill(text)
    await card.locator('.save-edit').click()
    await edit.waitFor({ timeout: 20000 })
  }
  const saved = (await getDoc(pref)).data()?.questions?.[q.id]
  check('it can be edited again and again; only the last text is kept', JSON.stringify(saved?.attempts) === '["Third text."]' && saved?.result === 'pending', JSON.stringify(saved?.attempts))
  await page.reload()
  await edit.waitFor({ timeout: 30000 })
  check('after reloading, the page shows the last text', (await box.inputValue()) === 'Third text.')
  const r = await as('test-teacher-1', ({ call }) => call('lessonResults', { classId: CLASS, lessonId: LESSON }))
  check('the teacher sees only the last text', r.students.find((s) => s.id === STUDENT)?.states?.[q.id]?.attempts?.[0] === 'Third text.')
  // The teacher checks it while the student is editing: saving says so plainly (QA 2026-12-15).
  await edit.click()
  await box.fill('Too late.')
  await as('test-teacher-1', ({ call }) => call('gradeAnswer', { classId: CLASS, lessonId: LESSON, studentId: STUDENT, questionId: q.id, score: null, comment: 'Seen.' }))
  await card.locator('.save-edit').click()
  await card.locator('.answer-problem').waitFor({ timeout: 20000 })
  check('saving after the teacher checked it says the teacher already checked it', /already checked|כבר בדק|صحّح/.test(await card.locator('.answer-problem').innerText()))
  await page.reload()
  await box.waitFor({ timeout: 30000 })
  await page.waitForTimeout(1500)
  check('once the teacher has commented, the button is gone', (await edit.count()) === 0)
  check('and the service refuses an edit', await as(STUDENT, ({ call }) => refused(() => call('editAnswer', { lessonId: LESSON, questionId: q.id, value: 'Sneaky.' }))))
  check('another student cannot edit it', await as('test-student-5', ({ call }) => refused(() => call('editAnswer', { lessonId: LESSON, questionId: q.id, value: 'x' }))))
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  await browser.close()
  await deleteDoc(pref)
  await deleteDoc(doc(ldb, 'progress', `test-student-5__${LESSON}`)).catch(() => {})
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
