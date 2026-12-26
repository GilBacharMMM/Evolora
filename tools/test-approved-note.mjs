// Test (REQ-5.12, D-143), on the test site: when a teacher saves 100% for an answer with a spelling
// correction and a comment, the student gets a private message with the approval sentence, the
// lesson and question, the wrong and right word and the comment, and sees it on their class page
// (Chrome). Saving 100% again unchanged sends nothing new. With a lower grade, a written or recorded
// comment sends a message too, and corrections alone don't (D-149). Test Student 6 on a test-only lesson; the
// lesson, the answer and the test's messages are removed and the conversation restored at the end.
//   node tools/test-approved-note.mjs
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
const STUDENTS = ['test-student-6']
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

const conv = doc(ldb, 'conversations', `${CLASS}__${STUDENTS[0]}`)
const convBefore = await getDoc(conv)
const notes = async () => (await getDocs(collection(conv, 'messages'))).docs.map((m) => m.data()).filter((m) => m.about?.kind === 'approvedNote' && m.about?.lessonId === LESSON)
const browser = await BROWSERS.chrome.launch()
try {
  const [student] = STUDENTS
  await as(student, ({ call }) => call('answer', { lessonId: LESSON, questionId: q.id, value: 'החמצן בצנצנת נגמר ולכן הנר קבה.' }))
  // The teacher's track changes: "קבה" corrected to "כבה" (D-64's saved form).
  const markup = 'v2:' + JSON.stringify([['s', 'החמצן בצנצנת נגמר ולכן הנר ', 0], ['r', 'ק', 0], ['a', 'כ', 0], ['s', 'בה.', 0]])
  const grade = () => as('test-teacher-1', ({ call }) => call('gradeAnswer', { classId: CLASS, lessonId: LESSON, studentId: student, questionId: q.id, score: 1, comment: 'תשובה נכונה, שימו לב לכתיב.', markup }))
  const first = await grade()
  check('saving 100% with a correction says a message was sent', first.noteSent === true)
  const sent = await notes()
  check('one message reached the student', sent.length === 1, String(sent.length))
  const text = sent[0]?.text || ''
  check('it has the approval sentence', text.startsWith('המורה בדק/ה את השאלה ואישר/ה את תשובתך, אך יש הערה:'), text.split('\n')[0])
  check('it names the lesson and the question', text.includes(lesson.title) && /שאלה \d+/.test(text))
  check('it shows the wrong and the right word', text.includes('במקום «קבה»: «כבה»'), text)
  check('it has the comment', text.includes('שימו לב לכתיב'))
  const again = await grade()
  check('saving 100% again unchanged sends nothing new', again.noteSent === false && (await notes()).length === 1)
  const save = (more) => as('test-teacher-1', ({ call }) => call('gradeAnswer', { classId: CLASS, lessonId: LESSON, studentId: student, questionId: q.id, ...more }))
  const bare = await save({ score: 0.5, comment: '', markup })
  check('below 100%, corrections alone send nothing', bare.noteSent === false && (await notes()).length === 1)
  const noGrade = await save({ score: null, comment: 'אחרת.', markup })
  check('a comment saved without a grade sends nothing yet', noGrade.noteSent === false && (await notes()).length === 1)
  const half = await save({ score: 0.5, comment: 'אחרת.', markup })
  const low = (await notes()).find((m) => m.text.includes('אחרת.'))
  check('a comment with 50% sends a message', half.noteSent === true && (await notes()).length === 2)
  check('it does not say the answer was approved', !!low && low.text.startsWith('המורה בדק/ה את תשובתך והוסיף/ה הערה:') && !low.text.includes('אישר/ה'), low?.text)
  const halfAgain = await save({ score: 0.5, comment: 'אחרת.', markup })
  check('saving it again unchanged sends nothing new', halfAgain.noteSent === false && (await notes()).length === 2)
  // A comment recorded before the grade: the message comes with the grade, once.
  await save({ score: null, comment: '', markup: '', audioData: Buffer.from('OggS-test-recording').toString('base64') })
  check('a recording without a grade sends nothing yet', (await notes()).length === 2)
  const spoken = await save({ score: 0, comment: '', markup: '' })
  const rec = (await notes()).find((m) => m.text.includes('יש הערה מוקלטת'))
  check('the recording is announced with the grade, even 0%', spoken.noteSent === true && !!rec && (await notes()).length === 3)
  const spokenAgain = await save({ score: 0, comment: '', markup: '' })
  check('the same recording is not announced twice', spokenAgain.noteSent === false && (await notes()).length === 3)
  const sp = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  await openSite(sp)
  await signInAs(sp, 'en', nameOf(student))
  await goTo(sp, `/class/${CLASS}`)
  const shown = sp.locator('.message-text', { hasText: 'במקום «קבה»: «כבה»' })
  await shown.first().waitFor({ timeout: 30000 })
  const lines = (await shown.first().innerText()).split('\n').length
  check('the student sees it on their class page, line by line', lines >= 4, String(lines))
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  for (const m of (await getDocs(collection(conv, 'messages'))).docs) if (m.data().about?.kind === 'approvedNote' && m.data().about?.lessonId === LESSON) await deleteDoc(m.ref)
  if (convBefore.exists()) await setDoc(conv, convBefore.data())
  else await deleteDoc(conv)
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
