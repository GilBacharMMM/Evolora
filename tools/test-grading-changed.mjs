// Browser test (D-140, D-139; QA and code review 2026-12-15), Chrome on the test site, the grading page:
// - the student edits an answer after the page loaded it: saving the grade is refused, the page shows
//   the new answer and says so, and nothing is saved on the new text;
// - a comment the teacher deletes before "Send back for corrections" doesn't reach the student.
// Test Students 5 and 6 on a test-only lesson; all is removed at the end.
//   node tools/test-grading-changed.mjs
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
  for (const s of STUDENTS) await as(s, ({ call }) => call('answer', { lessonId: LESSON, questionId: q.id, value: `Old answer of ${s}.` }))
  const tp = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  tp.on('dialog', (d) => d.accept())
  await openSite(tp)
  await signInAs(tp, 'en', 'Test Teacher 1')
  await goTo(tp, `/teacher/class/${CLASS}/lesson/${LESSON}/grade`)
  const who = tp.locator('.grading-nav strong')
  await who.waitFor({ timeout: 30000 })
  const name = (await who.innerText()).trim()
  const student = STUDENTS.find((s) => nameOf(s) === name)
  // The student edits the answer while the teacher has it open.
  await as(student, ({ call }) => call('editAnswer', { lessonId: LESSON, questionId: q.id, value: 'New answer.' }))
  await tp.locator('.score-input input').fill('50')
  await tp.locator('.grading-actions button[type=submit]').click()
  await tp.getByText(/changed the answer|שינה\/תה את התשובה/).first().waitFor({ timeout: 20000 })
  check('saving a changed answer is refused, and the page says so', true)
  check('the page now shows the new answer', (await tp.locator('.grading-answer').innerText()).includes('New answer.'))
  const after = (await getDoc(doc(ldb, 'progress', `${student}__${LESSON}`))).data().questions[q.id]
  check('nothing was saved on the new text', !after.graded && after.score == null && JSON.stringify(after.attempts) === '["New answer."]', JSON.stringify(after).slice(0, 150))

  // A comment saved earlier, then deleted before sending back, doesn't reach the student.
  await as('test-teacher-1', ({ call }) => call('gradeAnswer', { classId: CLASS, lessonId: LESSON, studentId: student, questionId: q.id, score: null, comment: 'Old comment.' }))
  await goTo(tp, `/teacher/class/${CLASS}/lesson/${LESSON}/grade`)
  await tp.reload()
  await who.waitFor({ timeout: 30000 })
  for (let i = 0; i < 5 && (await who.innerText()).trim() !== name; i++) await tp.getByRole('button', { name: /Next student|תלמיד\/ה הבא\/ה/ }).first().click()
  const box = tp.locator('.comment-box textarea')
  check('the saved comment is in the box', (await box.inputValue()) === 'Old comment.')
  await box.fill('')
  await tp.getByRole('button', { name: /Send back for corrections|החזרה לתיקון/ }).click()
  await tp.getByText(/Sent back for corrections\.|הוחזר לתיקון\./).first().waitFor({ timeout: 15000 })
  const sent = (await getDoc(doc(ldb, 'progress', `${student}__${LESSON}`))).data()
  const entry = sent.history?.[q.id]?.at(-1)
  check('the deleted comment is not sent back with the answer', !!entry && !entry.teacherComment && !sent.sentBack?.note, JSON.stringify({ c: entry?.teacherComment, n: sent.sentBack?.note }))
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
