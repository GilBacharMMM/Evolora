#!/usr/bin/env node
// End-to-end test of the access fixes from the security review (D-96) on the test site:
// 1. a teacher sees the student page only for students of their own class (REQ-5.28, 10.1);
// 2. students can't read an exam's questions before it opens (REQ-4.26);
// 3. a lesson given to chosen students can't be opened by the others (REQ-5.7);
// 3b. students get a lesson's content and their own work only through the checking service,
//     without levels, and without marks when grades are hidden (D-99, D-106, REQ-5.22);
// 4. the teachers of every class a piece of work belongs to can read it (REQ-5.5, 5.6).
// Cleans up after itself.
//
//   node tools/test-security.mjs

import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { arrayRemove, collection, deleteDoc, doc, getDoc, getDocs, initializeFirestore, query, updateDoc, where } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const MATH = 'test-class'
const ENGLISH = 'test-english'
const EXAM = 'circles-exam-he-1'
const LESSON = 'test-teaching-en-1'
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
  const call = async (name, data) => (await httpsCallable(getFunctions(app, 'me-west1'), name)(data)).data
  try { return await fn({ db, call }) } finally { await deleteApp(app) }
}
const refused = async (action) => { try { await action(); return false } catch { return true } }

const { db: ldb } = await connect('test')
const made = []
const examBefore = (await getDoc(doc(ldb, 'lessons', EXAM))).data()?.classIds || []
const lessonBefore = (await getDoc(doc(ldb, 'lessons', LESSON))).data()?.classIds || []
// Work that was already there (for example Gil's own tries) is kept: the test refuses to start.
for (const uid of ['test-student-2', 'test-student-3', 'test-student-4']) {
  for (const l of [EXAM, LESSON]) {
    if ((await getDoc(doc(ldb, 'progress', `${uid}__${l}`))).exists()) {
      console.log(`${uid} already has work in ${l}; clear it first (node tools/reset-student.mjs ${uid}).`)
      finish(1)
    }
  }
}

async function cleanUp() {
  for (const [classId, id] of made) await deleteDoc(doc(ldb, 'classes', classId, 'assignments', id))
  for (const o of (await getDocs(query(collection(ldb, 'classes', MATH, 'openings'), where('lessonId', '==', EXAM)))).docs) await deleteDoc(o.ref)
  if (!examBefore.includes(MATH)) await updateDoc(doc(ldb, 'lessons', EXAM), { classIds: arrayRemove(MATH) })
  if (!lessonBefore.includes(MATH)) await updateDoc(doc(ldb, 'lessons', LESSON), { classIds: arrayRemove(MATH) })
  for (const uid of ['test-student-2', 'test-student-3', 'test-student-4']) {
    for (const l of [EXAM, LESSON]) {
      await deleteDoc(doc(ldb, 'progress', `${uid}__${l}`))
      await deleteDoc(doc(ldb, 'examResults', `${uid}__${l}`))
    }
  }
}

try {
  console.log('1. The student page (REQ-5.28)')
  await as('test-teacher-2', async ({ call }) => {
    check("the English teacher can't open the page of Test Student 4, who isn't in their class", await refused(() => call('studentDetails', { classId: ENGLISH, studentId: 'test-student-4' })))
    check('but can open the page of Test Student 1, who is', !(await refused(() => call('studentDetails', { classId: ENGLISH, studentId: 'test-student-1' }))))
  })

  console.log('2. Exam questions before the exam (REQ-4.26)')
  const day = 24 * 3600 * 1000
  let closedBefore = null
  await as('test-teacher-1', async ({ call }) => {
    const r = await call('assign', { classId: MATH, lessonIds: [EXAM], studentIds: null, examStart: Date.now() + day, examEnd: Date.now() + 2 * day })
    made.push([MATH, r.assignmentId])
  })
  const v = String((await getDoc(doc(ldb, 'lessons', EXAM))).data().currentVersion)
  await as('test-student-4', async ({ db, call }) => {
    check("a student can't read the exam's questions from the database", await refused(() => getDoc(doc(db, 'lessons', EXAM, 'versions', v))))
    closedBefore = await call('examVersion', { lessonId: EXAM }).then(() => 'opened', (e) => e.message)
    check("nor get them from the checking service before the exam opens", String(closedBefore).startsWith('closed'), closedBefore)
  })
  await as('test-teacher-1', ({ call }) => call('openEarly', { classId: MATH, lessonId: EXAM, studentIds: null }))
  await as('test-student-4', async ({ call }) => {
    const r = await call('examVersion', { lessonId: EXAM }).catch(() => null)
    check('once the teacher opens it, the student gets the questions', !!r?.version?.topics?.length)
    check('and the earlier refusal was because it was closed', String(closedBefore).startsWith('closed'), closedBefore)
  })
  await as('test-teacher-1', async ({ db }) => {
    check('a teacher still reads the exam directly', !(await refused(() => getDoc(doc(db, 'lessons', EXAM, 'versions', v)))))
  })

  console.log('3. A lesson given to chosen students (REQ-5.7)')
  await as('test-teacher-1', async ({ call }) => {
    const r = await call('assign', { classId: MATH, lessonIds: [LESSON], studentIds: ['test-student-2'] })
    made.push([MATH, r.assignmentId])
  })
  await as('test-student-4', async ({ call }) => {
    check("Test Student 4, not chosen, can't open it", await refused(() => call('lessonView', { lessonId: LESSON })))
  })
  await as('test-student-2', async ({ call }) => {
    check('Test Student 2, chosen, can', !(await refused(() => call('lessonView', { lessonId: LESSON }))))
  })

  console.log('3b. Lesson content and own work come only through the checking service (D-99, D-106)')
  const lessonV = String((await getDoc(doc(ldb, 'lessons', LESSON))).data().currentVersion)
  await as('test-student-4', async ({ db }) => {
    check("Test Student 4 can't read the lesson's content from the database", await refused(() => getDoc(doc(db, 'lessons', LESSON, 'versions', lessonV))))
  })
  await as('test-student-2', async ({ db, call }) => {
    check("nor can Test Student 2, who was given it", await refused(() => getDoc(doc(db, 'lessons', LESSON, 'versions', lessonV))))
    const view = await call('lessonView', { lessonId: LESSON })
    const blocks = view.lesson?.topics?.flatMap((t) => t.blocks) || []
    check('the checking service sends the lesson', blocks.length > 0)
    check('without any question\'s level', blocks.every((b) => !('level' in b)))
    check('and without the questions the student doesn\'t get', blocks.every((b) => !view.hidden.includes(b.id)))
    const q = blocks.find((b) => b.type === 'question' && b.kind === 'choice')
    const right = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', lessonV, 'secret', 'answers'))).data().questions[q.id].correct
    const r = await call('answer', { lessonId: LESSON, questionId: q.id, value: right })
    check('the reply to an answer carries no marks', r.state && r.state.score === undefined)
    check("the student can't read their own work from the database", await refused(() => getDoc(doc(db, 'progress', `test-student-2__${LESSON}`))))
    const mine = await call('myProgress', { lessonId: LESSON })
    const states = Object.values(mine.progress?.questions || {})
    check('the checking service sends their work', states.length > 0 && mine.gradesShown === false)
    check('a teaching lesson\'s grades are hidden: no marks and no grade (REQ-5.22)', states.every((s) => s.score === undefined) && mine.progress.grade === undefined)
    const work = (await call('myWork', { lessonIds: [LESSON] })).lessons[LESSON]
    check('the lesson list says it is started, with no grade', work?.started === true && work.grade === null)
  })
  await as('test-teacher-1', async ({ call }) => {
    const r = await call('assign', { classId: MATH, lessonIds: [LESSON], studentIds: ['test-student-2'], grades: 'show' })
    made.push([MATH, r.assignmentId])
  })
  await as('test-student-2', async ({ call }) => {
    const mine = await call('myProgress', { lessonId: LESSON })
    check('once the teacher shows grades, the marks come too', mine.gradesShown === true && Object.values(mine.progress.questions).every((s) => typeof s.score === 'number'))
  })

  console.log('4. Work that belongs to two classes (REQ-5.5, 5.6, D-100)')
  // Test Student 3 does the lesson while only the English class gives it to them...
  const lv = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', String((await getDoc(doc(ldb, 'lessons', LESSON))).data().currentVersion)))).data()
  const choice = lv.topics.flatMap((t) => t.blocks).find((b) => b.type === 'question' && b.kind === 'choice')
  await as('test-student-3', ({ call }) => call('answer', { lessonId: LESSON, questionId: choice.id, value: [choice.choices[0].id] }))
  const first = (await getDoc(doc(ldb, 'progress', `test-student-3__${LESSON}`))).data()?.classIds || []
  check('work done while only the English class gives the lesson belongs to the English class', first.includes(ENGLISH) && !first.includes(MATH), JSON.stringify(first))
  // ...then the science class gives the same lesson, and its teacher opens the results.
  await as('test-teacher-1', async ({ call }) => {
    const r = await call('assign', { classId: MATH, lessonIds: [LESSON], studentIds: null })
    made.push([MATH, r.assignmentId])
    await call('lessonResults', { classId: MATH, lessonId: LESSON })
  })
  const classIds = (await getDoc(doc(ldb, 'progress', `test-student-3__${LESSON}`))).data()?.classIds || []
  check('the work now counts for both classes (D-100)', classIds.includes(MATH) && classIds.includes(ENGLISH), JSON.stringify(classIds))
  for (const t of ['test-teacher-1', 'test-teacher-2']) {
    await as(t, async ({ db }) => {
      check(`${t} can read it`, !(await refused(() => getDoc(doc(db, 'progress', `test-student-3__${LESSON}`)))))
    })
  }
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  await cleanUp()
}
console.log(`\n${count - failures} of ${count} security tests passed.`)
finish(failures ? 1 : 0)
