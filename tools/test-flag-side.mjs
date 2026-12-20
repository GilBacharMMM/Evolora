// Browser test (REQ-5.40), Chrome on the test site: on a student's page, pressing a red-flagged
// question opens the lesson beside the page, at that question, and it can be closed again.
// Loads the test-only matching lesson, gives Test Student 1 a red flag by failing its matching
// question, and removes the lesson, the work and the red flag at the end.  node tools/test-flag-side.mjs
import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { loadAll } from './load.mjs'
import { BROWSERS } from '../tests/screens/lib/browsers.mjs'
import { openSite, signInAs, goTo } from '../tests/screens/lib/helpers.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const LESSON = 'match-test-teaching-he-1'
const CLASS = 'test-class'
const UID = 'test-student-1'
let fails = 0
const check = (label, ok, d = '') => { if (!ok) fails++; console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && d ? ` (${d})` : ''}`) }

const conn = await connect('test')
const ldb = conn.db
await loadAll(conn, ['tools/fixtures/' + LESSON], { log: () => {} })
await updateDoc(doc(ldb, 'lessons', LESSON), { classIds: arrayUnion(CLASS) })
const assignment = doc(ldb, 'classes', CLASS, 'assignments', 'test-assignment-' + LESSON)
await setDoc(assignment, { kind: 'lessons', courseId: null, lessonIds: [LESSON], everyone: true, studentIds: [], grades: 'usual', order: 'any', due: null, extensions: {}, createdBy: 'test', createdAt: new Date() })
await deleteDoc(doc(ldb, 'progress', `${UID}__${LESSON}`))
const v = String((await getDoc(doc(ldb, 'lessons', LESSON))).data().currentVersion)
const version = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', v))).data()
const secret = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', v, 'secret', 'answers'))).data().questions
const q = version.topics.flatMap((t) => t.blocks).find((b) => b.type === 'question' && b.kind === 'match')
const correct = secret[q.id].correct
const wrong = correct.map((_, i) => correct[(i + 1) % correct.length])

async function cleanUp() {
  for (const f of (await getDocs(query(collection(ldb, 'flags'), where('classId', '==', CLASS), where('lessonId', '==', LESSON)))).docs) await deleteDoc(f.ref)
  await deleteDoc(doc(ldb, 'progress', `${UID}__${LESSON}`))
}

const browser = await BROWSERS.chrome.launch()
try {
  // Test Student 1 fails the matching question: a red flag for the teacher.
  const user = TEST.users.find((u) => u.uid === UID)
  const app = initializeApp(siteConfig('test'), `s-${Date.now()}`)
  await signInWithEmailAndPassword(getAuth(app), user.email, testPassword(user))
  const call = async (name, data) => (await httpsCallable(getFunctions(app, 'me-west1'), name)(data)).data
  for (let i = 0; i < 6; i++) {
    const r = await call('answer', { lessonId: LESSON, questionId: q.id, value: wrong })
    if (r?.state?.result === 'wrong' || r?.result === 'wrong') break
  }
  await deleteApp(app)
  const flags = (await getDocs(query(collection(ldb, 'flags'), where('classId', '==', CLASS), where('lessonId', '==', LESSON)))).docs
  check('failing the matching question gives a red flag', flags.some((f) => f.data().kind === 'matchWrong' && f.data().open))

  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  await openSite(page)
  await signInAs(page, 'en', 'Test Teacher 1')
  await goTo(page, `/teacher/class/${CLASS}/student/${UID}`)
  const flagCard = page.locator('section', { has: page.locator('#flags-title') })
  const button = flagCard.locator('li', { hasText: 'בדיקה אוטומטית: התאמה' }).locator('.flag-question')
  await button.waitFor({ timeout: 30000 })
  await button.click()
  const side = page.locator('.lesson-side')
  await side.waitFor({ timeout: 10000 })
  const frame = page.frameLocator('.lesson-side iframe')
  const question = frame.locator(`[data-question="${q.id}"]`)
  await question.waitFor({ timeout: 30000 })
  await page.waitForTimeout(1500)
  check('the lesson opens beside the page', await side.isVisible())
  check('the student page stays on screen next to it', await flagCard.isVisible())
  check('the lesson is at the red-flagged question', await question.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return r.bottom > 0 && r.top < window.innerHeight
  }))
  const pageBox = await page.locator('.lesson-side-by-side > .page').boundingBox()
  const sideBox = await side.boundingBox()
  // Left and right of each other, with the lesson in view (the student page may be scrolled to the flag).
  check('the two are side by side', pageBox && sideBox && sideBox.y < 200 && sideBox.y + sideBox.height > 300 && (pageBox.x + pageBox.width <= sideBox.x + 2 || sideBox.x + sideBox.width <= pageBox.x + 2))
  await page.screenshot({ path: path.join(ROOT, 'tests/screens/out/flag-side.png') })
  await side.locator('.lesson-side-close').click()
  check('closing the lesson brings the page back to full width', (await page.locator('.lesson-side').count()) === 0)
} catch (e) {
  check('the check ran to the end', false, e.message)
} finally {
  await browser.close()
  await cleanUp()
  await deleteDoc(assignment)
  for (const ver of (await getDocs(collection(ldb, 'lessons', LESSON, 'versions'))).docs) {
    for (const s of (await getDocs(collection(ver.ref, 'secret'))).docs) await deleteDoc(s.ref)
    await deleteDoc(ver.ref)
  }
  await deleteDoc(doc(ldb, 'lessons', LESSON))
}
console.log(fails ? `${fails} failed` : 'all passed')
finish(fails ? 1 : 0)
