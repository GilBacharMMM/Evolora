// Browser test (REQ-5.12, Gil 2026-12-15), Chrome on the test site, the grading page:
// - "Save the grade" and "Send back for corrections" are on the grade's line, and "must go over it"
//   is on the comment's title line;
// - after either succeeds, the confirmation shows and the page moves on to the next answer to grade.
// Test Students 5 and 6 answer a test-only lesson's written question; all is removed at the end.
//   node tools/test-grading-move.mjs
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
  tp.on('dialog', (d) => d.accept())
  await openSite(tp)
  await signInAs(tp, 'en', 'Test Teacher 1')
  await goTo(tp, `/teacher/class/${CLASS}/lesson/${LESSON}/grade`)
  const who = tp.locator('.grading-nav strong')
  await who.waitFor({ timeout: 30000 })
  const save = tp.locator('.grading-actions button[type=submit]')
  const back = tp.getByRole('button', { name: /Send back for corrections|החזרה לתיקון/ })

  // The layout.
  const box = async (l) => l.boundingBox()
  const [full, saveBox, backBox, scoreBox, mustBox, titleBox, textBox] = await Promise.all([
    box(tp.locator('.score-line .button').first()), box(save), box(back), box(tp.locator('.score-input input')),
    box(tp.locator('.grading-comment-head .check-line')), box(tp.locator('.grading-comment-head label').first()), box(tp.locator('#grading-comment')),
  ])
  const sameLine = (a, b) => Math.abs(a.y + a.height / 2 - (b.y + b.height / 2)) < 12
  check('the save and send-back buttons are on the grade\'s line', sameLine(saveBox, full) && sameLine(backBox, scoreBox), JSON.stringify({ full, saveBox, backBox }))
  check('"must go over it" is on the comment\'s title line, above the comment box', sameLine(mustBox, titleBox) && mustBox.y < textBox.y)

  // The how-to is a small circle at the answer's corner, shown on hover; "Undo all changes" sits
  // between the question buttons (Gil, 2026-12-15).
  const help = tp.locator('.track-help')
  const tip = tp.locator('.track-help-text')
  check('the how-to text is hidden until hovering the small circle', (await help.count()) === 1 && !(await tip.isVisible()))
  await tp.locator('.grading-answer').scrollIntoViewIfNeeded()
  await tp.screenshot({ path: path.join(ROOT, 'tests/screens/out/grading-compact.png') })
  await help.hover()
  check('hovering it shows the how-to and the keyboard keys', (await tip.isVisible()) && /Alt/.test(await tip.innerText()) && (await tp.locator('.grading-answer > .small-note').count()) === 0)
  await tp.screenshot({ path: path.join(ROOT, 'tests/screens/out/grading-help-hover.png') })
  await tp.mouse.move(5, 5)
  const navs = tp.locator('.grading-answer .grading-nav').last()
  const [prevQ, undoB, nextQ] = await Promise.all([box(navs.locator('button').first()), box(navs.locator('.track-undo')), box(navs.locator('button').last())])
  const between = (x, a, b) => x > Math.min(a, b) && x < Math.max(a, b)
  check('"Undo all changes" is between the question buttons', !!undoB && sameLine(undoB, prevQ) && between(undoB.x + undoB.width / 2, prevQ.x + prevQ.width / 2, nextQ.x + nextQ.width / 2))

  // Save: confirmation, then the next answer.
  const first = (await who.innerText()).trim()
  await tp.locator('.score-input input').fill('100')
  await save.click()
  await tp.getByText(/Saved\.|נשמר\./).first().waitFor({ timeout: 15000 })
  check('saving shows the confirmation', true)
  await tp.waitForFunction((name) => document.querySelector('.grading-nav strong')?.textContent.trim() !== name, first, { timeout: 10000 })
  const second = (await who.innerText()).trim()
  check('then moves on to the next answer to grade', second !== first && STUDENTS.map(nameOf).includes(second), `${first} -> ${second}`)

  // Send back: confirmation, then the next answer to grade (none left here, so the page says so or
  // goes back to the graded one).
  const secondUid = STUDENTS.find((s) => nameOf(s) === second)
  await back.click()
  await tp.getByText(/Sent back for corrections\.|הוחזר לתיקון\./).first().waitFor({ timeout: 15000 })
  check('sending back shows the confirmation', true)
  await tp.waitForFunction((name) => document.querySelector('.grading-nav strong')?.textContent.trim() !== name, second, { timeout: 10000 })
  check('then moves on from that answer', (await who.innerText().catch(() => '')).trim() !== second)
  const sent = (await getDoc(doc(ldb, 'progress', `${secondUid}__${LESSON}`))).data()
  check('the answer was sent back', sent?.sentBack?.questionIds?.includes(q.id))
  await tp.screenshot({ path: path.join(ROOT, 'tests/screens/out/grading-move.png') })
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
