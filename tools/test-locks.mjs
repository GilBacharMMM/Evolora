#!/usr/bin/env node
// End-to-end test that the checking service refuses lessons the student's pages show as locked
// (D-133): by the course order (REQ-5.8), a due date that locks (REQ-5.9), and an exam that locks
// all of Evolora (REQ-5.23), including messages. The rules themselves are tested in
// functions/classwork.test.js. Uses its own class with Test Student 7, and cleans up after itself.
//
//   node tools/test-locks.mjs

import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { arrayRemove, collection, deleteDoc, doc, getDoc, getDocs, query, updateDoc, where } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { agreeForTest } from './lib/test-helpers.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const STUDENT = 'test-student-7'
const TEACHING = 'circles-teaching-he-1'
const PRACTICE = 'circles-practice-he-1'
const DUE_LESSON = 'archimedes-density-teaching-he-1'
const EXAM = 'circles-exam-he-1'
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
  const fns = getFunctions(app, 'me-west1')
  const call = async (name, data) => (await httpsCallable(fns, name)(data)).data
  try {
    return await fn({ call })
  } finally {
    await deleteApp(app)
  }
}

async function expect(label, action, want) {
  const got = await outcome(action)
  check(label, got === want, got)
}

// The reason the service gives, or 'ok' when it doesn't refuse.
async function outcome(action) {
  try {
    await action()
    return 'ok'
  } catch (e) {
    // The reason is the first word of the message.
    return e.code === 'functions/failed-precondition' ? String(e.message).split(' ')[0] : e.code
  }
}

const loader = await connect('test')
const ldb = loader.db
const restoreTerms = await agreeForTest(ldb, STUDENT)
const firstQuestion = async (lessonId) => {
  const l = (await getDoc(doc(ldb, 'lessons', lessonId))).data()
  const v = (await getDoc(doc(ldb, 'lessons', lessonId, 'versions', String(l.currentVersion)))).data()
  return v.topics.flatMap((t) => t.blocks).find((b) => b.type === 'question' && b.kind === 'choice')
}
let classId = null
let code = null

try {
  await as('test-teacher-1', async ({ call }) => {
    const r = await call('createClass', { name: 'Automatic lock test' })
    classId = r.classId
    code = r.code
  })
  await as(STUDENT, async ({ call }) => {
    check('Test Student 7 joins the lock test class', (await call('joinClass', { code })).result === 'joined')
  })

  // Course order: one after another.
  await as('test-teacher-1', ({ call }) => call('assign', { classId, lessonIds: [TEACHING, PRACTICE], studentIds: null, order: 'oneByOne' }))
  const q = await firstQuestion(PRACTICE)
  await as(STUDENT, async ({ call }) => {
    await expect('the first lesson opens', () => call('lessonView', { lessonId: TEACHING }), 'ok')
    await expect('the second lesson, locked by the order, is refused', () => call('lessonView', { lessonId: PRACTICE }), 'locked')
    if (q) await expect('answering a question in it is refused too', () => call('answer', { lessonId: PRACTICE, questionId: q.id, value: 0 }), 'locked')
  })
  await as('test-teacher-1', ({ call }) => call('openEarly', { classId, lessonId: PRACTICE, studentIds: [STUDENT] }))
  await as(STUDENT, async ({ call }) => {
    await expect('once the teacher opens it early, it opens', () => call('lessonView', { lessonId: PRACTICE }), 'ok')
  })

  // A due date that locks.
  await as('test-teacher-1', ({ call }) => call('assign', { classId, lessonIds: [DUE_LESSON], studentIds: null, order: 'any', due: Date.now() - 3600_000, afterDue: 'lock' }))
  await as(STUDENT, async ({ call }) => {
    await expect('a lesson past a due date that locks is refused', () => call('lessonView', { lessonId: DUE_LESSON }), 'lockedByDue')
  })

  // An exam that locks all of Evolora.
  const now = Date.now()
  await as('test-teacher-1', ({ call }) => call('assign', { classId, lessonIds: [EXAM], studentIds: null, examStart: now - 60_000, examEnd: now + 120_000, examLock: 'all' }))
  await as(STUDENT, async ({ call }) => {
    await expect('during the exam, another lesson is refused', () => call('lessonView', { lessonId: TEACHING }), 'lockedByExam')
    await expect('during the exam, a message to the teacher is refused', () => call('sendMessage', { classId, text: 'Hello' }), 'lockedByExam')
    await expect('the exam itself opens', () => call('examVersion', { lessonId: EXAM }), 'ok')
  })
  await as('test-teacher-1', async ({ call }) => {
    await expect('the teacher can still try any lesson', () => call('lessonView', { lessonId: TEACHING }), 'ok')
  })
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  if (classId) {
    for (const sub of ['students', 'assignments', 'levels', 'openings']) for (const d of (await getDocs(collection(ldb, 'classes', classId, sub))).docs) await deleteDoc(d.ref)
    if (code) await deleteDoc(doc(ldb, 'classCodes', code))
    await deleteDoc(doc(ldb, 'classes', classId))
    for (const c of (await getDocs(query(collection(ldb, 'conversations'), where('classId', '==', classId)))).docs) await deleteDoc(c.ref)
    for (const f of (await getDocs(query(collection(ldb, 'flags'), where('classId', '==', classId)))).docs) await deleteDoc(f.ref)
    for (const l of (await getDocs(collection(ldb, 'lessons'))).docs) if ((l.data().classIds || []).includes(classId)) await updateDoc(l.ref, { classIds: arrayRemove(classId) })
  }
  await deleteDoc(doc(ldb, 'joinAttempts', STUDENT))
  await deleteDoc(doc(ldb, 'memberships', STUDENT))
  for (const l of [TEACHING, PRACTICE, DUE_LESSON, EXAM]) {
    await deleteDoc(doc(ldb, 'progress', `${STUDENT}__${l}`))
    await deleteDoc(doc(ldb, 'lessonTime', `${STUDENT}__${l}`))
    await deleteDoc(doc(ldb, 'examResults', `${STUDENT}__${l}`))
  }
  await restoreTerms()
}

console.log(`\n${count - failures} of ${count} lesson lock tests passed.`)
finish(failures ? 1 : 0)
