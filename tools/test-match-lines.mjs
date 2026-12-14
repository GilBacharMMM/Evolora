// Browser test (REQ-4.33 and REQ-6.17), Chrome on the test site: the lines of a matching question
// meet the items they connect at every lesson text size (Gil, 2026-12-14: after A+ the lines were
// off). Loads the test-only matching lesson for Test Student 1 and removes it at the end.
//   node tools/test-match-lines.mjs
import path from 'node:path'
import { setDoc, deleteDoc, deleteField, doc, getDoc, getDocs, collection, updateDoc, arrayUnion } from 'firebase/firestore'
import { ROOT, connect, finish } from './lib/connect.mjs'
import { loadAll } from './load.mjs'
import { BROWSERS } from '../tests/screens/lib/browsers.mjs'
import { openSite, signInAs, goTo } from '../tests/screens/lib/helpers.mjs'

const LESSON = 'match-test-teaching-he-1'
const UID = 'test-student-1'
let fails = 0
const check = (label, ok, d = '') => { if (!ok) fails++; console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && d ? ` (${d})` : ''}`) }

const conn = await connect('test')
const ldb = conn.db
await loadAll(conn, ['tools/fixtures/' + LESSON], { log: () => {} })
await updateDoc(doc(ldb, 'lessons', LESSON), { classIds: arrayUnion('test-class') })
const assignment = doc(ldb, 'classes', 'test-class', 'assignments', 'test-assignment-' + LESSON)
await setDoc(assignment, { kind: 'lessons', courseId: null, lessonIds: [LESSON], everyone: true, studentIds: [], grades: 'usual', order: 'any', due: null, extensions: {}, createdBy: 'test', createdAt: new Date() })
await deleteDoc(doc(ldb, 'progress', `${UID}__${LESSON}`))
// The student's own text size, put back at the end.
const textSizeBefore = (await getDoc(doc(ldb, 'users', UID))).data()?.textSize

const browser = await BROWSERS.chrome.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  await openSite(page)
  await signInAs(page, 'en', 'Test Student 1')
  await goTo(page, `/lesson/${LESSON}`)
  const q = page.locator('section.block-question', { has: page.locator('.match-board') })
  await q.waitFor({ timeout: 30000 })
  const lists = q.locator('.match-list')
  const left = lists.nth(0).locator('.match-item').filter({ hasText: 'שכבת האוזון' })
  const right = lists.nth(1).locator('.match-item').filter({ hasText: 'כיבוי שריפות' })
  await left.click()
  await right.click()
  await q.locator('.match-line').first().waitFor({ state: 'attached', timeout: 10000 })
  const bigger = page.locator('.text-size-button.big')
  const smaller = page.locator('.text-size-button:not(.big)')
  while (await smaller.isEnabled()) await smaller.click()
  let size = 0
  for (;;) {
    await page.waitForTimeout(400)
    const r = await q.evaluate((root, texts) => {
      const items = [...root.querySelectorAll('.match-item')]
      const a = items.find((e) => e.textContent.includes(texts[0])).getBoundingClientRect()
      const b = items.find((e) => e.textContent.includes(texts[1])).getBoundingClientRect()
      const l = root.querySelector('.match-line').getBoundingClientRect()
      const ys = [a.top + a.height / 2, b.top + b.height / 2]
      const xs = a.left < b.left ? [a.right, b.left] : [b.right, a.left]
      return Math.max(Math.abs(l.top - Math.min(...ys)), Math.abs(l.bottom - Math.max(...ys)), Math.abs(l.left - Math.min(...xs)), Math.abs(l.right - Math.max(...xs)))
    }, ['שכבת האוזון', 'כיבוי שריפות'])
    check(`text size ${size + 1}: the line meets both items (off by ${r.toFixed(1)} px)`, r <= 3)
    if (!(await bigger.isEnabled())) break
    await bigger.click()
    size++
  }
  await page.screenshot({ path: path.join(ROOT, 'tests/screens/out/match-lines.png') })
} catch (e) {
  check('the check ran to the end', false, e.message)
} finally {
  await browser.close()
  await setDoc(doc(ldb, 'users', UID), { textSize: textSizeBefore ?? deleteField() }, { merge: true })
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
