// Browser test (REQ-5.14, D-139), Chrome on the test site: a comment written when sending an open
// answer back for corrections is shown to the student at the question, under "Your last answer
// was:", and stays there after the new answer is sent. Two cases:
//   1. As before the fix: the comment went only as the note of the sending back.
//   2. As a teacher now does it: on the grading page, write a comment and press "Send back for
//      corrections"; the comment is also saved with the answer.
// Uses Test Student 6 and a test-only lesson, loaded first; removes both at the end.
//   node tools/test-sentback-comment.mjs
import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore'
import { loadAll } from './load.mjs'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { soloTeacher } from './lib/test-helpers.mjs'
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

const conn = await connect('test')
const ldb = conn.db
await loadAll(conn, ['tools/fixtures/' + LESSON], { log: () => {} })
await updateDoc(doc(ldb, 'lessons', LESSON), { classIds: arrayUnion(CLASS) })
const assignment = doc(ldb, 'classes', CLASS, 'assignments', 'test-assignment-' + LESSON)
await setDoc(assignment, { kind: 'lessons', courseId: null, lessonIds: [LESSON], everyone: true, studentIds: [], grades: 'usual', order: 'any', due: null, extensions: {}, createdBy: 'test', createdAt: new Date() })
const lesson = (await getDoc(doc(ldb, 'lessons', LESSON))).data()
const version = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', String(lesson.currentVersion)))).data()
const q = version.topics.flatMap((t) => t.blocks).find((b) => b.type === 'question' && b.kind === 'open')
const pref = doc(ldb, 'progress', `${STUDENT}__${LESSON}`)
const restoreTeachers = await soloTeacher(ldb, CLASS)
await deleteDoc(pref)
const studentName = TEST.users.find((u) => u.uid === STUDENT).name

// What the student sees at the question.
async function studentSees(page) {
  await goTo(page, `/lesson/${LESSON}#question-${q.id}`)
  await page.reload()
  const box = page.locator(`[data-question="${q.id}"] .previous-answer`)
  await box.waitFor({ timeout: 30000 })
  return box.innerText()
}

const browser = await BROWSERS.chrome.launch()
try {
  // 1. A sending back as before the fix: the comment only as the note.
  await as(STUDENT, ({ call }) => call('answer', { lessonId: LESSON, questionId: q.id, value: 'First answer.' }))
  await as('test-teacher-1', ({ call }) => call('sendBack', { classId: CLASS, lessonId: LESSON, studentId: STUDENT, mode: 'corrections', questionIds: [q.id], note: 'Note only, check the radius.' }))
  const sp = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  await openSite(sp)
  await signInAs(sp, 'en', 'Test Student 6')
  let seen = await studentSees(sp)
  check('a comment sent only as the note shows at the question', seen.includes('First answer.') && seen.includes('Note only, check the radius.'), seen.slice(0, 200))
  await as(STUDENT, ({ call }) => call('answer', { lessonId: LESSON, questionId: q.id, value: 'Second answer.' }))
  seen = await studentSees(sp)
  check('after the new answer, the earlier answer and the comment are still there', seen.includes('First answer.') && seen.includes('Note only, check the radius.'), seen.slice(0, 200))
  check('and the box no longer asks for a new answer', !/write a new answer|כתבו תשובה חדשה/i.test(seen), seen.slice(0, 200))

  // 2. On the grading page, as a teacher does it.
  const tp = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  tp.on('dialog', (d) => d.accept())
  await openSite(tp)
  await signInAs(tp, 'en', 'Test Teacher 1')
  await goTo(tp, `/teacher/class/${CLASS}/lesson/${LESSON}/grade`)
  const nameOnPage = tp.locator('.grading-nav strong')
  await nameOnPage.waitFor({ timeout: 30000 })
  for (let i = 0; i < 80 && !((await nameOnPage.innerText()).trim() === studentName && (await tp.locator('.grading-question').innerText()).includes(q.prompt.slice(0, 20))); i++) {
    await tp.getByRole('button', { name: /Next not graded|הבאה שלא נבדקה/ }).click()
    await tp.waitForTimeout(300)
  }
  check('the grading page reached the student\'s new answer', (await nameOnPage.innerText()).trim() === studentName)
  await tp.locator('.comment-box textarea').fill('Grading page comment: use the formula.')
  await tp.getByRole('button', { name: /Send back for corrections|החזרה לתיקון/ }).click()
  await tp.waitForTimeout(3000)
  const p = (await getDoc(pref)).data()
  check('the comment is saved with the answer', p.history?.[q.id]?.at(-1)?.teacherComment === 'Grading page comment: use the formula.', JSON.stringify(p.history?.[q.id]?.at(-1)).slice(0, 200))
  seen = await studentSees(sp)
  check('the student sees it under "Your last answer was:"', seen.includes('Second answer.') && seen.includes('Grading page comment: use the formula.') && /your last answer was|התשובה האחרונה שלך/i.test(seen), seen.slice(0, 200))
  await sp.screenshot({ path: path.join(ROOT, 'tests/screens/out/sentback-comment.png') })
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  await browser.close()
  // Red flags the test-only lesson raised (its matching question).
  for (const f of (await getDocs(query(collection(ldb, 'flags'), where('lessonId', '==', LESSON)))).docs) await deleteDoc(f.ref)
  await deleteDoc(pref)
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
