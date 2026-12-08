#!/usr/bin/env node
// End-to-end test of lesson levels (REQ-4.32, D-109) on the test site. Gives a lesson of the test
// class a level for the time of the test, changes Test Student 1's level in the test class, and puts
// everything back as it was at the end. Lessons and names are read from the test site.
//
//   node tools/test-lesson-levels.mjs

import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, deleteDoc, doc, getDoc, getDocs, initializeFirestore, setDoc } from 'firebase/firestore'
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
  const db = initializeFirestore(app, {})
  const fns = getFunctions(app, 'me-west1')
  const call = async (name, data) => (await httpsCallable(fns, name)(data)).data
  try { return await fn({ db, call }) } finally { await deleteApp(app) }
}
const refused = async (action) => { try { await action(); return false } catch { return true } }

const { db: ldb } = await connect('test')

// Lessons the whole test class was given, from the test site: one the student hasn't started (to be
// skipped) and, if there is one, one they have started (which must stay).
const assignments = (await getDocs(collection(ldb, 'classes', CLASS, 'assignments'))).docs.map((d) => d.data())
const forAll = [...new Set(assignments.filter((a) => a.everyone).flatMap((a) => a.lessonIds || []))]
let FRESH = null
let STARTED = null
for (const id of forAll) {
  const l = (await getDoc(doc(ldb, 'lessons', id))).data()
  if (!l || ['exam', 'summary', 'materials'].includes(l.type)) continue
  const started = (await getDoc(doc(ldb, 'progress', `${STUDENT}__${id}`))).exists()
  if (started) STARTED ??= id
  else if (!assignments.some((a) => !a.everyone && (a.studentIds || []).includes(STUDENT) && (a.lessonIds || []).includes(id))) FRESH ??= id
}
if (!FRESH) {
  console.log(`The test class gives ${STUDENT} no lesson they haven't started; give one first.`)
  finish(1)
}
// Another class of the student giving the same lesson would let them open it there.
const membership = (await getDoc(doc(ldb, 'memberships', STUDENT))).data()
const otherClasses = (membership?.classIds || []).filter((c) => c !== CLASS)
const freshElsewhere = ((await getDoc(doc(ldb, 'lessons', FRESH))).data().classIds || []).some((c) => otherClasses.includes(c))

// What is put back at the end.
const levelRef = doc(ldb, 'classes', CLASS, 'levels', STUDENT)
const oldLevel = (await getDoc(levelRef)).data() ?? null
const oldLessonLevels = {}
for (const id of [FRESH, STARTED].filter(Boolean)) oldLessonLevels[id] = (await getDoc(doc(ldb, 'lessonLevels', id))).data() ?? null
let byNameAssignment = null

async function setStudentLevel(level) {
  await setDoc(levelRef, { level, setBy: 'test', setAt: new Date() })
}
async function restore() {
  if (oldLevel) await setDoc(levelRef, oldLevel)
  else await deleteDoc(levelRef)
  for (const [id, data] of Object.entries(oldLessonLevels)) {
    if (data) await setDoc(doc(ldb, 'lessonLevels', id), data)
    else await deleteDoc(doc(ldb, 'lessonLevels', id))
  }
  if (byNameAssignment) await deleteDoc(doc(ldb, 'classes', CLASS, 'assignments', byNameAssignment))
}

try {
  console.log(`Level 3 for ${FRESH}${STARTED ? ` and ${STARTED} (started)` : ''}; ${STUDENT} at level 2`)
  await setDoc(doc(ldb, 'lessonLevels', FRESH), { level: 3 })
  if (STARTED) await setDoc(doc(ldb, 'lessonLevels', STARTED), { level: 3 })
  await setStudentLevel(2)

  await as(STUDENT, async ({ db, call }) => {
    const { skips } = await call('myLevelSkips', {})
    check('a level 3 lesson is skipped for a level 2 student', (skips[CLASS] || []).includes(FRESH), JSON.stringify(skips))
    if (STARTED) check('a lesson they already started stays', !(skips[CLASS] || []).includes(STARTED))
    if (!freshElsewhere) check('the checking service refuses the skipped lesson', await refused(() => call('lessonView', { lessonId: FRESH })))
    check('students can\'t read lesson levels', await refused(() => getDoc(doc(db, 'lessonLevels', FRESH))))
  })

  await as(TEACHER, async ({ db, call }) => {
    const o = await call('classOverview', { classId: CLASS })
    check('the dashboard knows the lesson\'s level', o.lessons[FRESH]?.level === 3)
    const row = o.students.find((s) => s.id === STUDENT)
    check('the dashboard shows "not for this level" for the student', row?.cells[FRESH]?.kind === 'notForLevel', row?.cells[FRESH]?.kind)
    const r = await call('lessonResults', { classId: CLASS, lessonId: FRESH })
    check('the lesson\'s results list the student apart', r.level === 3 && r.notForLevel.some((s) => s.id === STUDENT) && !r.students.some((s) => s.id === STUDENT))
    check('teachers can read lesson levels', (await getDoc(doc(db, 'lessonLevels', FRESH))).data()?.level === 3)
    // Given to the student by name: it reaches them whatever their level.
    byNameAssignment = (await call('assign', { classId: CLASS, lessonIds: [FRESH], studentIds: [STUDENT] })).assignmentId
  })
  await as(STUDENT, async ({ call }) => {
    const { skips } = await call('myLevelSkips', {})
    check('the same lesson given to the student by name is not skipped', !(skips[CLASS] || []).includes(FRESH))
    const view = await call('lessonView', { lessonId: FRESH })
    check('and it opens, with questions to answer', !!view.lesson && view.lesson.topics.some((t) => t.blocks.some((b) => b.type === 'question')))
    check('nothing the student receives says a level', !JSON.stringify(view).includes('"level"'))
  })
  await deleteDoc(doc(ldb, 'classes', CLASS, 'assignments', byNameAssignment))
  byNameAssignment = null

  // The teacher raises the student to level 3: the lesson appears.
  await setStudentLevel(3)
  await as(STUDENT, async ({ call }) => {
    const { skips } = await call('myLevelSkips', {})
    check('raised to level 3, the student gets the lesson', !(skips[CLASS] || []).includes(FRESH))
    check('and can open it', !(await refused(() => call('lessonView', { lessonId: FRESH }))))
  })
  // Lowered again to 2: the lesson not started disappears again.
  await setStudentLevel(2)
  await as(STUDENT, async ({ call }) => {
    const { skips } = await call('myLevelSkips', {})
    check('lowered to level 2, the lesson not started disappears again', (skips[CLASS] || []).includes(FRESH))
  })
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  await restore()
}

console.log(`\n${count - failures} of ${count} lesson level tests passed.`)
finish(failures ? 1 : 0)
