#!/usr/bin/env node
// End-to-end test of the course editor (REQ-4.38, 4.39, D-123) on the test site, through the
// checking service, as Test Admin and Test Teacher 1. Makes its own course, gives it to one
// student of the test class, and removes everything it made at the end.
//
//   node tools/test-course-editor.mjs

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, deleteDoc, doc, getDoc, getDocs, query, updateDoc, where } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { pullAppCourses } from './lib/course-file.mjs'
import { parseCourse } from './lib/lesson-parser.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const CLASS = 'test-class'
const STUDENT = 'test-student-3'
const FIRST = [
  { lessonId: 'circles-teaching-he-1', practice: ['circles-materials-he-1', 'circles-practice-he-1', 'circles-summary-he-1'] },
  { lessonId: 'circles-exam-he-1', practice: [] },
  { lessonId: 'archimedes-density-practice-he-2', practice: [] },
]
const ADDED = 'present-tenses-practice-en-1'
let failures = 0
let count = 0

function check(label, ok, detail = '') {
  count++
  if (!ok) failures++
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && detail ? ` (${detail})` : ''}`)
}
// Firebase test sign-ins sometimes hit 'auth/quota-exceeded': wait and try again.
async function signIn(auth, user) {
  for (let i = 0; ; i++) {
    try {
      return await signInWithEmailAndPassword(auth, user.email, testPassword(user))
    } catch (e) {
      if (i >= 4 || !String(e.code).includes('quota')) throw e
      await new Promise((r) => setTimeout(r, 15000))
    }
  }
}
async function as(uid, fn) {
  const user = TEST.users.find((u) => u.uid === uid)
  const app = initializeApp(config, `${uid}-${Date.now()}-${Math.random()}`)
  await signIn(getAuth(app), user)
  const fns = getFunctions(app, 'me-west1')
  const call = async (name, data) => (await httpsCallable(fns, name)(data)).data
  const fails = async (name, data) => {
    try {
      await call(name, data)
      return null
    } catch (e) {
      return { code: e.code, reason: e.details?.reason || e.message }
    }
  }
  try {
    return await fn({ call, fails })
  } finally {
    await deleteApp(app)
  }
}

const { db } = await connect('test')
const lessonIds = [...FIRST.flatMap((l) => [l.lessonId, ...l.practice]), ADDED]
const classIdsBefore = {}
for (const l of lessonIds) classIdsBefore[l] = (await getDoc(doc(db, 'lessons', l))).data()?.classIds || []
let courseId = null
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'evolora-courses-'))
fs.mkdirSync(path.join(tmp, 'courses'))

try {
  console.log('Who may use the course editor')
  await as('test-teacher-1', async ({ fails }) => {
    const r = await fails('saveCourse', { title: 'Not allowed', items: [] })
    check('a teacher who is not a system admin is refused', r?.code === 'functions/permission-denied', JSON.stringify(r))
  })

  console.log('A new course, then lessons added and saved')
  await as('test-admin', async ({ call, fails }) => {
    const made = await call('saveCourse', { title: 'Course editor test', description: 'Made by the automatic test', items: [], public: false, revision: 0 })
    courseId = made.id
    check('a new course gets a made-up name', /^course-[0-9a-z]{6}$/.test(made.id), made.id)
    let c = (await getDoc(doc(db, 'courses', courseId))).data()
    check('it is empty, private, revision 1, marked as changed in the editor', c && c.items.length === 0 && c.public === false && c.revision === 1 && c.editedInApp === true)
    check('its title and description are saved', c?.title === 'Course editor test' && c?.description === 'Made by the automatic test')

    const r = await call('saveCourse', { id: courseId, revision: 1, title: 'Course editor test', description: 'Made by the automatic test', public: false, items: FIRST })
    check('saving the lessons gives revision 2', r.revision === 2)
    c = (await getDoc(doc(db, 'courses', courseId))).data()
    check('lines in order: teaching lesson, exam, practice lesson on its own', c.items.map((it) => it.kind).join() === 'teaching,exam,practice', c.items.map((it) => it.kind).join())
    check('under the teaching lesson: summary, practice, materials last', c.items[0].practice.map((p) => p.type).join() === 'summary,practice,materials', c.items[0].practice.map((p) => p.type).join())
    check('language, subject and grade come from the first lesson', c.language === 'he' && c.grade === 7)

    const stale = await fails('saveCourse', { id: courseId, revision: 1, title: 'Overwrite', items: [] })
    check('a save over a newer save is refused', stale?.reason === 'changedElsewhere', JSON.stringify(stale))
    check('and changes nothing', (await getDoc(doc(db, 'courses', courseId))).data().title === 'Course editor test')

    const alone = await fails('saveCourse', { id: courseId, revision: 2, title: 'x', items: [{ lessonId: 'circles-summary-he-1' }] })
    check('a summary on a line of its own is refused', alone?.reason === 'notOnItsOwn', JSON.stringify(alone))
    const twice = await fails('saveCourse', { id: courseId, revision: 2, title: 'x', items: [...FIRST, { lessonId: 'circles-exam-he-1' }] })
    check('a lesson twice is refused', twice?.reason === 'twice', JSON.stringify(twice))
  })

  console.log('A class that has the course gets the changes (D-72)')
  await as('test-teacher-1', async ({ call }) => {
    await call('assign', { classId: CLASS, courseId, studentIds: [STUDENT], order: 'oneByOne' })
  })
  const given = await getDocs(query(collection(db, 'classes', CLASS, 'assignments'), where('courseId', '==', courseId)))
  check('the teacher gave the course to the test class', given.size === 1)
  const rev = (await getDoc(doc(db, 'courses', courseId))).data().revision
  check('giving the course does not change its revision', rev === 2, String(rev))
  await as('test-admin', async ({ call }) => {
    const items = [FIRST[2], FIRST[0], { lessonId: ADDED, practice: [] }]
    const r = await call('saveCourse', { id: courseId, revision: rev, title: 'Course editor test', description: '', public: true, items })
    check('saving tells how many classes have the course', r.classes === 1 && r.reached === 1, JSON.stringify(r))
  })
  const a = (await getDocs(query(collection(db, 'classes', CLASS, 'assignments'), where('courseId', '==', courseId)))).docs[0].data()
  check('the class has the added lesson', a.lessonIds.includes(ADDED))
  check('in the new order, with the removed exam kept at the end', a.lessonIds[0] === 'archimedes-density-practice-he-2' && a.lessonIds.at(-1) === 'circles-exam-he-1', a.lessonIds.join())
  check('the added lesson is opened to the class', ((await getDoc(doc(db, 'lessons', ADDED))).data().classIds || []).includes(CLASS))
  const c = (await getDoc(doc(db, 'courses', courseId))).data()
  check('the course is now public', c.public === true)

  console.log('Before loading, the course reaches its course file (Gil)')
  const report = await pullAppCourses(db, tmp, { only: [courseId] })
  const file = path.join(tmp, 'courses', `${courseId}.md`)
  check('the course file is written, and reported', fs.existsSync(file) && report.length === 1, report.join(' | '))
  const parsed = parseCourse(file)
  check('the file reads back as the same course', JSON.stringify(parsed.lessonIds) === JSON.stringify(c.lessonIds) && parsed.items.map((it) => it.kind).join() === 'practice,teaching,practice' && parsed.details.public === true, parsed.lessonIds.join())
  const after = (await getDoc(doc(db, 'courses', courseId))).data()
  check('the course is no longer marked as changed in the editor', after.editedInApp === false && !!after.fileFingerprint)
  check('pulling again changes nothing', (await pullAppCourses(db, tmp, { only: [courseId] })).length === 0)

  await as('test-admin', async ({ call }) => {
    await call('saveCourse', { id: courseId, revision: after.revision, title: 'Course editor test, changed', items: [FIRST[2]] })
  })
  fs.appendFileSync(file, '> a change in the file\n')
  let clash = null
  try {
    await pullAppCourses(db, tmp, { only: [courseId] })
  } catch (e) {
    clash = e.message
  }
  check('a course changed in both places stops the load', !!clash && clash.includes(courseId), clash || 'no error')
} catch (e) {
  failures++
  console.log(`  FAIL  ${e.message}`)
} finally {
  // Clean up: the assignment, the course, and the lessons' classes as they were.
  if (courseId) {
    for (const d of (await getDocs(query(collection(db, 'classes', CLASS, 'assignments'), where('courseId', '==', courseId)))).docs) await deleteDoc(d.ref)
    await deleteDoc(doc(db, 'courses', courseId))
  }
  for (const [l, ids] of Object.entries(classIdsBefore)) await updateDoc(doc(db, 'lessons', l), { classIds: ids })
  fs.rmSync(tmp, { recursive: true, force: true })
}

console.log(`\n${count - failures} of ${count} checks passed.`)
finish(failures ? 1 : 0)
