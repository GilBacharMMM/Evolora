#!/usr/bin/env node
// End-to-end test of summary lessons (REQ-4.36, D-113) with the circles summary in the math course
// (circles-demo), which the test class has. Two test students: one presses Finish, one doesn't.
// Leaves alone any student who already has work on the summary. Cleans up after itself.
//
//   node tools/test-summary.mjs

import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { deleteDoc, doc, getDoc } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { openForTest } from './lib/openings.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const SUMMARY = 'circles-summary-he-1'
const COURSE = 'circles-demo'
const CLASS = 'test-class'
const READER = 'test-student-2'
const OTHER = 'test-student-4'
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
  try { return await fn({ call }) } finally { await deleteApp(app) }
}

const { db: ldb } = await connect('test')
// The course runs in order: the reader has not done the lesson before the summary (D-133).
const closeOpenings = await openForTest(ldb, CLASS, [SUMMARY], [READER])
for (const uid of [READER, OTHER]) {
  if ((await getDoc(doc(ldb, 'progress', `${uid}__${SUMMARY}`))).exists()) {
    console.log(`${uid} already has work on ${SUMMARY}; the test leaves it alone and stops.`)
    finish(1)
  }
}
const cleanUp = async () => {
  for (const uid of [READER, OTHER]) {
    await deleteDoc(doc(ldb, 'progress', `${uid}__${SUMMARY}`))
    await deleteDoc(doc(ldb, 'lessonTime', `${uid}__${SUMMARY}`)).catch(() => {})
  }
}

try {
  console.log('The summary lesson and the course')
  const lesson = (await getDoc(doc(ldb, 'lessons', SUMMARY))).data()
  check('the summary is loaded as a summary lesson, with no questions', lesson?.type === 'summary' && lesson.counts?.questions === 0)
  check('it has no level', !(await getDoc(doc(ldb, 'lessonLevels', SUMMARY))).exists())
  const course = (await getDoc(doc(ldb, 'courses', COURSE))).data()
  const item = course.items.find((it) => it.practice.some((p) => p.lessonId === SUMMARY))
  check('the course lists it under the circles teaching lesson', item?.lessonId === 'circles-teaching-he-1' && item.practice.find((p) => p.lessonId === SUMMARY)?.type === 'summary')

  const before = await as('test-teacher-1', ({ call }) => call('classOverview', { classId: CLASS }))
  const row = (o, uid) => o.students.find((r) => r.id === uid)
  console.log('Not done, without a grade (D-113)')
  check('a student who hasn\'t finished it shows "not done", with no number', row(before, READER)?.cells[SUMMARY]?.kind === 'summaryNotDone' && row(before, READER).cells[SUMMARY].percent === null, JSON.stringify(row(before, READER)?.cells[SUMMARY]))
  const total = row(before, READER)?.positions?.[COURSE]?.total
  const required = course.items.flatMap((it) => [it.lessonId, ...it.practice.filter((p) => p.type !== 'summary' && p.type !== 'materials').map((p) => p.lessonId)])
  check('the summary is not counted in the course position', total === required.length, `${total} vs ${required.length}`)
  check('the CSV writes "not done" without a number', /not done(?! \(0\))/.test(before.csv))

  console.log('Reading and pressing Finish')
  await as(READER, async ({ call }) => {
    const view = await call('lessonView', { lessonId: SUMMARY })
    const blocks = view.lesson.topics.flatMap((t) => t.blocks)
    check('the student can open the summary', blocks.length > 0)
    check('it has no questions', !blocks.some((b) => b.type === 'question'))
    const done = await call('finishLesson', { lessonId: SUMMARY })
    check('Finish marks it done', done.finished === true)
  })
  const after = await as('test-teacher-1', ({ call }) => call('classOverview', { classId: CLASS }))
  check('the teacher sees "done"', row(after, READER)?.cells[SUMMARY]?.kind === 'summaryDone')
  check('the student\'s average did not change', row(after, READER)?.average === row(before, READER)?.average, `${row(before, READER)?.average} -> ${row(after, READER)?.average}`)
  check('the other student still shows "not done"', row(after, OTHER)?.cells[SUMMARY]?.kind === 'summaryNotDone')
  check('the other student\'s average did not change either', row(after, OTHER)?.average === row(before, OTHER)?.average)
  const results = await as('test-teacher-1', ({ call }) => call('lessonResults', { classId: CLASS, lessonId: SUMMARY }))
  check('the summary\'s own page shows who has read it', results.students.find((s) => s.id === READER)?.cell.kind === 'summaryDone' && results.students.find((s) => s.id === OTHER)?.cell.kind === 'summaryNotDone')
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  await closeOpenings()
  await cleanUp()
}

console.log(`\n${count - failures} of ${count} summary lesson tests passed.`)
finish(failures ? 1 : 0)
