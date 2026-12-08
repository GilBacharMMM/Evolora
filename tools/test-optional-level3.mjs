#!/usr/bin/env node
// End-to-end test of optional level 3 lessons (REQ-4.32, D-120) and excusing a student from one
// (REQ-5.19, D-121) on the test site. For the time of the test it makes one lesson of the test class
// level 3, puts Test Student 1 at level 3 there, and gives them the lesson by name with a due date in
// the past; at the end everything is put back as it was. Lessons are read from the test site.
//
//   node tools/test-optional-level3.mjs

import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, deleteDoc, doc, getDoc, getDocs, initializeFirestore, setDoc, Timestamp } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const CLASS = 'test-class'
const STUDENT = 'test-student-1'
const TEACHER = 'test-teacher-1'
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
  initializeFirestore(app, {})
  const fns = getFunctions(app, 'me-west1')
  const call = async (name, data) => (await httpsCallable(fns, name)(data)).data
  try {
    return await fn({ call })
  } finally {
    await deleteApp(app)
  }
}
const refused = async (action) => {
  try {
    await action()
    return false
  } catch {
    return true
  }
}

const { db: ldb } = await connect('test')

// A lesson the whole test class was given that the student hasn't started, and that isn't an exam.
const assignments = (await getDocs(collection(ldb, 'classes', CLASS, 'assignments'))).docs.map((d) => d.data())
const forAll = [...new Set(assignments.filter((a) => a.everyone).flatMap((a) => a.lessonIds || []))]
let LESSON = null
for (const id of forAll) {
  const l = (await getDoc(doc(ldb, 'lessons', id))).data()
  if (!l || ['exam', 'summary', 'materials'].includes(l.type)) continue
  if (!(await getDoc(doc(ldb, 'progress', `${STUDENT}__${id}`))).exists()) {
    LESSON = id
    break
  }
}
if (!LESSON) {
  console.log(`The test class gives ${STUDENT} no lesson they haven't started; give one first.`)
  finish(1)
}
console.log(`Lesson used: ${LESSON}`)

// What is put back at the end.
const levelRef = doc(ldb, 'classes', CLASS, 'levels', STUDENT)
const lessonLevelRef = doc(ldb, 'lessonLevels', LESSON)
const oldLevel = (await getDoc(levelRef)).data() ?? null
const oldLessonLevel = (await getDoc(lessonLevelRef)).data() ?? null
const assignmentRef = doc(collection(ldb, 'classes', CLASS, 'assignments'))
const flagRef = doc(ldb, 'flags', `${CLASS}__level3__${STUDENT}__${LESSON}`)
const excuseRef = doc(ldb, 'classes', CLASS, 'excuses', `${STUDENT}__${LESSON}`)
const flagExisted = (await getDoc(flagRef)).exists()

async function restore() {
  if (oldLevel) await setDoc(levelRef, oldLevel)
  else await deleteDoc(levelRef)
  if (oldLessonLevel) await setDoc(lessonLevelRef, oldLessonLevel)
  else await deleteDoc(lessonLevelRef)
  await deleteDoc(assignmentRef)
  if (!flagExisted) await deleteDoc(flagRef)
  await deleteDoc(excuseRef)
}

const overview = () => as(TEACHER, ({ call }) => call('classOverview', { classId: CLASS }))
const row = (o) => o.students.find((s) => s.id === STUDENT)
const myFlags = (o) => o.flags.filter((f) => f.uid === STUDENT && f.lessonId === LESSON && f.kind === 'level3Skipped')

try {
  if (flagExisted) throw new Error('A level 3 flag for this student and lesson is already there; remove it first.')
  await setDoc(lessonLevelRef, { level: 3 })
  await setDoc(levelRef, { level: 3, setBy: 'test', setAt: new Date() })

  console.log('An optional lesson (D-120)')
  await as(STUDENT, async ({ call }) => {
    const r = await call('myLevelSkips', {})
    check('the student gets the level 3 lesson', !(r.skips[CLASS] || []).includes(LESSON))
    check('it is marked optional for them', (r.optional?.[CLASS] || []).includes(LESSON))
    check('nothing the student receives says a level', !JSON.stringify(r).includes('"level"'))
  })
  let o = await overview()
  const cell = row(o).cells[LESSON]
  check('the dashboard shows "not done" with no number', cell?.kind === 'optionalNotDone' && cell.percent === null, JSON.stringify(cell))
  const counted = o.courses.filter((c) => c.order.includes(LESSON))
  check('it is not counted in the course position', counted.every((c) => !c.required.includes(LESSON) && (row(o).positions[c.courseId]?.total ?? 0) === c.required.filter((l) => row(o).cells[l]?.kind !== 'notForLevel').length))

  console.log('The due date passes (D-120)')
  await setDoc(assignmentRef, { kind: 'lessons', lessonIds: [LESSON], everyone: false, studentIds: [STUDENT], order: 'any', due: Date.now() - 3600_000, afterDue: 'lock', reduceBy: 0, createdBy: 'evolora-loader', createdAt: Timestamp.now() })
  o = await overview()
  check('the teacher gets one red flag for it', myFlags(o).filter((f) => f.open).length === 1)
  check('the lesson is never late or locked', row(o).cells[LESSON]?.late === false && row(o).cells[LESSON]?.due === null)
  check('the student shows red', row(o).status === 'red')
  o = await overview()
  check('opening the dashboard again raises no second flag', myFlags(o).length === 1)

  console.log('Excusing the student when clearing the flag (D-121)')
  const flagId = myFlags(o)[0].id
  check('a student cannot clear it', await as(STUDENT, ({ call }) => refused(() => call('clearFlag', { flagId, excuse: 'hide' }))))
  check('a made-up excuse is refused', await as(TEACHER, ({ call }) => refused(() => call('clearFlag', { flagId, excuse: 'maybe' }))))
  await as(TEACHER, ({ call }) => call('clearFlag', { flagId, note: 'test', excuse: 'hide' }))
  o = await overview()
  check('the dashboard shows "excused", hidden', row(o).cells[LESSON]?.kind === 'excused' && row(o).cells[LESSON]?.hidden === true, JSON.stringify(row(o).cells[LESSON]))
  check('the cleared flag says the student was excused', myFlags(o)[0]?.excused === 'hide' && myFlags(o)[0]?.open === false)
  await as(STUDENT, async ({ call }) => {
    const r = await call('myLevelSkips', {})
    check('the lesson is off the student\'s pages', (r.skips[CLASS] || []).includes(LESSON) && !(r.optional?.[CLASS] || []).includes(LESSON))
  })
  check('a cleared flag can\'t excuse again', await as(TEACHER, ({ call }) => refused(() => call('clearFlag', { flagId, excuse: 'open' }))))

  console.log('Taking the excuse back (D-121)')
  check('a student cannot take it back', await as(STUDENT, ({ call }) => refused(() => call('takeBackExcuse', { classId: CLASS, studentId: STUDENT, lessonId: LESSON }))))
  await as(TEACHER, ({ call }) => call('takeBackExcuse', { classId: CLASS, studentId: STUDENT, lessonId: LESSON }))
  o = await overview()
  check('the lesson is "not done" again', row(o).cells[LESSON]?.kind === 'optionalNotDone')
  check('no new red flag is raised', myFlags(o).length === 1 && !myFlags(o)[0].open)
  await as(STUDENT, async ({ call }) => {
    const r = await call('myLevelSkips', {})
    check('the lesson is back on the student\'s pages', !(r.skips[CLASS] || []).includes(LESSON) && (r.optional?.[CLASS] || []).includes(LESSON))
  })
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  await restore()
}

console.log(`\n${count - failures} of ${count} optional level 3 tests passed.`)
finish(failures ? 1 : 0)
