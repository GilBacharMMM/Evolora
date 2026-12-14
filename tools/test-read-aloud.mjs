// Browser test (REQ-6.18, D-137), Chrome on the test site: in a lesson with "read aloud: yes", a long
// passage has a Read aloud button that plays its sound, made by Google's speech service; a short
// passage has none. Loads the test-only lesson for Test Student 1 and removes it at the end.
//   node tools/test-read-aloud.mjs
import path from 'node:path'
import { arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore'
import { ROOT, connect, finish } from './lib/connect.mjs'
import { loadAll } from './load.mjs'
import { BROWSERS } from '../tests/screens/lib/browsers.mjs'
import { openSite, signInAs, goTo } from '../tests/screens/lib/helpers.mjs'

const LESSON = 'readaloud-test-teaching-he-1'
const UID = 'test-student-1'
let fails = 0
const check = (label, ok, d = '') => { if (!ok) fails++; console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && d ? ` (${d})` : ''}`) }

const conn = await connect('test')
const ldb = conn.db
await loadAll(conn, ['tools/fixtures/' + LESSON], { log: () => {} })
await updateDoc(doc(ldb, 'lessons', LESSON), { classIds: arrayUnion('test-class') })
const assignment = doc(ldb, 'classes', 'test-class', 'assignments', 'test-assignment-' + LESSON)
await setDoc(assignment, { kind: 'lessons', courseId: null, lessonIds: [LESSON], everyone: true, studentIds: [], grades: 'usual', order: 'any', due: null, extensions: {}, createdBy: 'test', createdAt: new Date() })

const browser = await BROWSERS.chrome.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } })
  await openSite(page)
  await signInAs(page, 'en', 'Test Student 1')
  await goTo(page, `/lesson/${LESSON}`)
  await page.locator('.place').first().waitFor({ timeout: 30000 })
  const buttons = page.locator('.read-aloud-button')
  check('only the long passage has a Read aloud button', (await buttons.count()) === 1, String(await buttons.count()))
  const first = Date.now()
  await buttons.first().click()
  const player = page.locator('.read-aloud-player')
  await player.waitFor({ timeout: 60000 })
  const made = Date.now() - first
  const sound = await player.evaluate((a) => new Promise((ok) => {
    if (a.readyState >= 1) return ok({ duration: a.duration, src: a.src })
    a.addEventListener('loadedmetadata', () => ok({ duration: a.duration, src: a.src }))
    a.addEventListener('error', () => ok({ duration: 0, src: a.src, error: true }))
    setTimeout(() => ok({ duration: a.duration, src: a.src, timeout: true }), 20000)
  }))
  check(`pressing it plays the passage (${Math.round(sound.duration)} seconds of sound, ready in ${(made / 1000).toFixed(1)} s)`, sound.duration > 10 && sound.src.includes('readAloud'), JSON.stringify(sound).slice(0, 200))
  // A second press, after reloading, gets the kept sound.
  await page.reload()
  await page.locator('.read-aloud-button').first().waitFor({ timeout: 30000 })
  const again = Date.now()
  await page.locator('.read-aloud-button').first().click()
  await page.locator('.read-aloud-player').waitFor({ timeout: 30000 })
  check(`the second press plays at once (${((Date.now() - again) / 1000).toFixed(1)} s)`, Date.now() - again < 5000)
  const counts = (await getDoc(doc(ldb, 'readAloudCounts', LESSON))).data()
  check('both presses were counted', counts?.presses >= 2, JSON.stringify(counts))
  await page.screenshot({ path: path.join(ROOT, 'tests/screens/out/read-aloud.png') })
} catch (e) {
  check('the check ran to the end', false, e.message)
} finally {
  await browser.close()
  await deleteDoc(doc(ldb, 'readAloudCounts', LESSON)).catch(() => {})
  await deleteDoc(doc(ldb, 'progress', `${UID}__${LESSON}`)).catch(() => {})
  await deleteDoc(assignment)
  for (const ver of (await getDocs(collection(ldb, 'lessons', LESSON, 'versions'))).docs) {
    for (const s of (await getDocs(collection(ver.ref, 'secret'))).docs) await deleteDoc(s.ref)
    await deleteDoc(ver.ref)
  }
  await deleteDoc(doc(ldb, 'lessons', LESSON))
}
console.log(fails ? `${fails} failed` : 'all passed')
finish(fails ? 1 : 0)
