// Test (REQ-5.18), on the test site's checking service: a level lowered while the student is in the
// middle of a question applies from the next question. Test Student 6, at level 2, answers a level 2
// matching question wrong and has another try; the teacher lowers them to level 1; the second try
// is accepted, and a level 2 question they haven't started is refused. Restores the student's level
// and removes the test-only lesson and the work at the end.
//   node tools/test-level-lowered.mjs
import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { loadAll } from './load.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const CLASS = 'test-class'
const LESSON = 'levels-test-teaching-he-1'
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
const vRef = doc(ldb, 'lessons', LESSON, 'versions', String(lesson.currentVersion))
const blocks = (await getDoc(vRef)).data().topics.flatMap((t) => t.blocks).filter((b) => b.type === 'question')
const secret = (await getDoc(doc(vRef, 'secret', 'answers'))).data().questions
const [started, , untouched] = blocks
const wrongFor = (q) => { const c = secret[q.id].correct; return c.map((_, i) => c[(i + 1) % c.length]) }
const levelRef = doc(ldb, 'classes', CLASS, 'levels', STUDENT)
const levelBefore = await getDoc(levelRef)
const pref = doc(ldb, 'progress', `${STUDENT}__${LESSON}`)
await deleteDoc(pref)

try {
  await setDoc(levelRef, { level: 2 })
  const first = await as(STUDENT, ({ call }) => call('answer', { lessonId: LESSON, questionId: started.id, value: wrongFor(started) }))
  check('at level 2, the level 2 question is answered, with another try left', first?.state && !first.state.result, JSON.stringify(first?.state).slice(0, 150))
  await setDoc(levelRef, { level: 1 })
  const second = await as(STUDENT, ({ call }) => call('answer', { lessonId: LESSON, questionId: started.id, value: secret[started.id].correct }).then((r) => r, (e) => ({ error: e.message })))
  check('after the teacher lowers the level, the second try of that question is accepted', !second.error && !!second.state?.result, JSON.stringify(second).slice(0, 150))
  const other = await as(STUDENT, ({ call }) => call('answer', { lessonId: LESSON, questionId: untouched.id, value: wrongFor(untouched) }).then(() => null, (e) => e.message))
  check('a level 2 question not yet started is refused', !!other, String(other))
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  if (levelBefore.exists()) await setDoc(levelRef, levelBefore.data())
  else await deleteDoc(levelRef)
  await deleteDoc(pref)
  await deleteDoc(assignment)
  for (const ver of (await getDocs(collection(ldb, 'lessons', LESSON, 'versions'))).docs) {
    for (const s of (await getDocs(collection(ver.ref, 'secret'))).docs) await deleteDoc(s.ref)
    await deleteDoc(ver.ref)
  }
  await deleteDoc(doc(ldb, 'lessons', LESSON))
}
console.log(fails ? `${fails} failed` : 'all passed')
finish(fails ? 1 : 0)
