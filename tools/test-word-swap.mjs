// Browser test (REQ-4.30, D-122 update), Chrome on the test site: in a word-list fill-in-the-blanks question,
// placed words can be swapped, dragged back and picked up again before checking, without using an attempt.
// Loads the test-only blanks lesson for Test Student 1 and removes it at the end.  node tools/test-word-swap.mjs
import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { arrayUnion, collection, setDoc, deleteDoc, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { loadAll } from './load.mjs'
import { BROWSERS } from '../tests/screens/lib/browsers.mjs'
import { openSite, signInAs, goTo } from '../tests/screens/lib/helpers.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const LESSON = 'blanks-test-teaching-he-1'
const UID = 'test-student-1'
let fails = 0
const check = (label, ok, d = '') => { if (!ok) fails++; console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && d ? ` (${d})` : ''}`) }

const conn = await connect('test')
const ldb = conn.db
await loadAll(conn, ['tools/fixtures/blanks-test-teaching-he-1'], { log: () => {} })
await updateDoc(doc(ldb, 'lessons', LESSON), { classIds: arrayUnion('test-class') })
const assignment = doc(ldb, 'classes', 'test-class', 'assignments', 'test-assignment-' + LESSON)
await setDoc(assignment, { kind: 'lessons', courseId: null, lessonIds: [LESSON], everyone: true, studentIds: [], grades: 'usual', order: 'any', due: null, extensions: {}, createdBy: 'test', createdAt: new Date() })
const lesson = (await getDoc(doc(ldb, 'lessons', LESSON))).data()
const v = String(lesson.currentVersion)
const version = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', v))).data()
const secret = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', v, 'secret', 'answers'))).data().questions
const blocks = version.topics.flatMap((t) => t.blocks)
const words = blocks.find((q) => q.type === 'question' && q.kind === 'blanks' && q.blanksKind === 'words')
await deleteDoc(doc(ldb, 'progress', `${UID}__${LESSON}`))

// Answer the questions before the word list right, so the lesson shows it.
const user = TEST.users.find((u) => u.uid === UID)
const app = initializeApp(siteConfig('test'), `s-${Date.now()}`)
await signInWithEmailAndPassword(getAuth(app), user.email, testPassword(user))
const call = async (name, data) => (await httpsCallable(getFunctions(app, 'me-west1'), name)(data)).data
for (const q of blocks.filter((b) => b.type === 'question')) {
  if (q.id === words.id) break
  const s = secret[q.id]
  const value = q.kind === 'blanks' ? (q.blanksKind === 'typed' ? ['זהב', 'משקל', 'צפיפות', 'נפח'] : s.correct) : s.correct
  await call('answer', { lessonId: LESSON, questionId: q.id, value })
}
await deleteApp(app)

const browser = await BROWSERS.chrome.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  await openSite(page)
  await signInAs(page, 'en', 'Test Student 1')
  await goTo(page, `/lesson/${LESSON}`)
  const q = page.locator('section.block-question', { has: page.locator('.drag-bank') })
  await q.waitFor({ timeout: 30000 })
  const slots = q.locator('.blank-slot')
  const bank = q.locator('.drag-bank')
  const cards = bank.locator('.drag-card')
  const left = async () => (await q.locator('.small-note').last().innerText()).trim()
  const before = await left()
  const a = (await cards.nth(0).innerText()).trim()
  const b = (await cards.nth(1).innerText()).trim()
  await cards.nth(0).click(); await slots.nth(0).click()
  await cards.nth(1).click(); await slots.nth(1).click()
  check('two words placed by clicking', (await slots.nth(0).innerText()).trim() === a && (await slots.nth(1).innerText()).trim() === b)
  await slots.nth(0).dragTo(slots.nth(1))
  check('dragging blank 1 onto blank 2 swaps the two words', (await slots.nth(0).innerText()).trim() === b && (await slots.nth(1).innerText()).trim() === a, `${await slots.nth(0).innerText()} / ${await slots.nth(1).innerText()}`)
  await slots.nth(1).dragTo(bank)
  check('dragging a placed word back to the words empties its blank', (await slots.nth(1).innerText()).trim() === '2')
  check('a placed word in the words row can still be clicked', await cards.filter({ hasText: b }).isEnabled())
  await cards.filter({ hasText: b }).click(); await slots.nth(2).click()
  check('a placed word picked from the words row moves to another blank', (await slots.nth(2).innerText()).trim() === b && (await slots.nth(0).innerText()).trim() === '1')
  await slots.nth(2).click(); await slots.nth(3).click()
  check('clicking a placed word, then another blank, moves it', (await slots.nth(3).innerText()).trim() === b && (await slots.nth(2).innerText()).trim() === '3')
  await cards.filter({ hasText: a }).click(); await slots.nth(0).click()
  await slots.nth(3).click(); await slots.nth(0).click()
  check('clicking a placed word, then a filled blank, swaps them', (await slots.nth(0).innerText()).trim() === b && (await slots.nth(3).innerText()).trim() === a)
  check('no attempt was used', (await left()) === before, `${before} -> ${await left()}`)
  await page.screenshot({ path: path.join(ROOT, 'tests/screens/out/word-swap.png') })
} catch (e) {
  check('the check ran to the end', false, e.message)
} finally {
  await browser.close()
  await deleteDoc(doc(ldb, 'progress', `${UID}__${LESSON}`))
  await deleteDoc(assignment)
  for (const ver of (await getDocs(collection(ldb, 'lessons', LESSON, 'versions'))).docs) {
    for (const s of (await getDocs(collection(ver.ref, 'secret'))).docs) await deleteDoc(s.ref)
    await deleteDoc(ver.ref)
  }
  await deleteDoc(doc(ldb, 'lessons', LESSON))
}
console.log(fails ? `${fails} failed` : 'all passed')
finish(fails ? 1 : 0)
