#!/usr/bin/env node
// End-to-end test of students asking the teacher about marked words in a lesson (REQ-6.16, D-108)
// on the test site. Uses Test Student 1's conversation with the test class, which the messages
// test also uses; cleans up after itself.
//
//   node tools/test-ask-teacher.mjs

import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, deleteDoc, doc, getDoc, getDocs, initializeFirestore } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { agreeForTest } from './lib/test-helpers.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const CLASS = 'test-class'
const STUDENT = 'test-student-1'
const CONVO = `${CLASS}__${STUDENT}`
let failures = 0
let count = 0

function check(label, ok, detail = '') {
  count++
  if (!ok) failures++
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && detail ? ` (${detail})` : ''}`)
}
async function as(uid, fn) {
  const user = TEST.users.find((u) => u.uid === uid)
  const app = initializeApp(config, `${uid}-${Date.now()}-${Math.random()}`)
  await signInWithEmailAndPassword(getAuth(app), user.email, testPassword(user))
  const db = initializeFirestore(app, {})
  const fns = getFunctions(app, 'me-west1')
  const call = async (name, data) => (await httpsCallable(fns, name)(data)).data
  try { return await fn({ db, call }) } finally { await deleteApp(app) }
}
const refused = async (action) => { try { await action(); return false } catch { return true } }

const { db: ldb } = await connect('test')
const restoreTerms7 = await agreeForTest(ldb, 'test-student-7')
async function cleanUp() {
  for (const m of (await getDocs(collection(ldb, 'conversations', CONVO, 'messages'))).docs) await deleteDoc(m.ref)
  await deleteDoc(doc(ldb, 'conversations', CONVO))
}

// A teaching or practice lesson the test class gives Test Student 1, read from the test site.
const given = (await getDocs(collection(ldb, 'classes', CLASS, 'assignments'))).docs.map((d) => d.data()).filter((a) => a.everyone || (a.studentIds || []).includes(STUDENT))
let LESSON = null
let EXAM = null
for (const id of given.flatMap((a) => a.lessonIds || [])) {
  const l = (await getDoc(doc(ldb, 'lessons', id))).data()
  if (!l) continue
  if (l.type === 'exam') EXAM ??= id
  else LESSON ??= id
}
if (!LESSON) {
  console.log(`The test class gives ${STUDENT} no lesson; give one first.`)
  finish(1)
}

await cleanUp()
try {
  console.log(`Asking about ${LESSON}`)
  let expected = null
  let studentPlace = null
  let several = false
  await as(STUDENT, async ({ call }) => {
    const view = await call('lessonView', { lessonId: LESSON })
    check('the lesson page knows which class to ask', (view.askClasses || []).some((c) => c.id === CLASS))
    several = view.askClasses.length > 1
    // A place after a question the student doesn't get, if there is one, to check that the teacher's
    // link opens the same place in the full lesson.
    const full = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', String(view.version)))).data()
    const hidden = new Set(view.hidden)
    for (const t of full.topics) {
      const shown = t.blocks.filter((b) => !(b.type === 'question' && hidden.has(b.id)))
      const i = shown.findIndex((b, j) => t.blocks.indexOf(b) !== j)
      const at = i >= 0 ? i : shown.length - 1
      if (at < 0) continue
      studentPlace = `${t.number}-${at}`
      expected = `${t.number}-${t.blocks.indexOf(shown[at])}`
      if (i >= 0) break
    }
    check('an empty question is refused', await refused(() => call('askTeacher', { lessonId: LESSON, place: studentPlace, quote: 'circle', text: ' ' })))
    const r = await call('askTeacher', { lessonId: LESSON, ...(several ? { classId: CLASS } : {}), place: studentPlace, quote: '  the   radius ', text: 'What does this mean?' })
    check('the question is sent to the class that gave the lesson', r.ok === true && r.classId === CLASS)
  })
  const msgs = (await getDocs(collection(ldb, 'conversations', CONVO, 'messages'))).docs.map((d) => d.data())
  const m = msgs.find((x) => x.about?.lessonId === LESSON)
  check('it is a message from the student in their conversation', m?.from === 'student' && m.text === 'What does this mean?')
  check('with the lesson\'s name and the marked words', !!m?.about.lessonTitle && m.about.quote === 'the radius')
  check('the place opens the same spot for the teacher and for the student', m?.about.place === expected && m.about.studentPlace === studentPlace, JSON.stringify({ got: m?.about, expected }))
  check('it counts as unread for the teachers', (await getDoc(doc(ldb, 'conversations', CONVO))).data()?.unreadByTeacher === true)
  await as('test-teacher-1', async ({ db, call }) => {
    const seen = (await getDocs(collection(db, 'conversations', CONVO, 'messages'))).docs.some((d) => d.data().about?.quote === 'the radius')
    check('the class teacher sees the question with the marked words', seen)
    check('a teacher can\'t send a student question', await refused(() => call('askTeacher', { lessonId: LESSON, classId: CLASS, place: '1-0', quote: 'x', text: 'y' })))
  })
  await as(STUDENT, async ({ call }) => {
    check('a class that didn\'t give the lesson can\'t be chosen', await refused(() => call('askTeacher', { lessonId: LESSON, classId: 'not-a-class-of-mine', place: '1-0', quote: 'x', text: 'y' })))
    if (EXAM) check('no questions from an exam', await refused(() => call('askTeacher', { lessonId: EXAM, place: '1-0', quote: 'x', text: 'y' })))
  })
  await as('test-student-7', async ({ call }) => {
    check('a student not given the lesson can\'t ask about it', await refused(() => call('askTeacher', { lessonId: LESSON, place: '1-0', quote: 'x', text: 'y' })))
  })
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  await cleanUp()
}

console.log(`\n${count - failures} of ${count} ask-the-teacher tests passed.`)
await restoreTerms7()
finish(failures ? 1 : 0)
