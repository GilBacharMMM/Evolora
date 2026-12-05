#!/usr/bin/env node
// End-to-end test of sorting questions (REQ-4.34, D-111) with the Red Riding Hood story in the
// present tenses practice lesson. If the test class doesn't give that lesson to the test students, it is
// given to them by name for the time of the test. Cleans up after itself.
//
//   node tools/test-sort.mjs

import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, deleteDoc, doc, getDoc, getDocs, initializeFirestore, query, updateDoc, where } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const LESSON = 'present-tenses-practice-en-1'
const CLASS = 'test-class'
const PEOPLE = ['test-student-1', 'test-student-3']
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

const { db: ldb } = await connect('test')
const lesson = (await getDoc(doc(ldb, 'lessons', LESSON))).data()
const v = String(lesson.currentVersion)
const version = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', v))).data()
const secret = (await getDoc(doc(ldb, 'lessons', LESSON, 'versions', v, 'secret', 'answers'))).data().questions
const q = version.topics.flatMap((t) => t.blocks).find((b) => b.type === 'question' && b.kind === 'sort')
const oldClassIds = lesson.classIds || []
const hadWork = {}
for (const uid of PEOPLE) hadWork[uid] = (await getDoc(doc(ldb, 'progress', `${uid}__${LESSON}`))).exists()
if (Object.values(hadWork).some(Boolean)) {
  console.log(`A test student already has work on ${LESSON}; the test leaves it alone and stops.`)
  finish(1)
}
const given = (await getDocs(collection(ldb, 'classes', CLASS, 'assignments'))).docs.map((d) => d.data())
const needsGiving = PEOPLE.some((uid) => !given.some((a) => (a.everyone || (a.studentIds || []).includes(uid)) && (a.lessonIds || []).includes(LESSON)))
let assignmentId = null
// The saved mark (the reply leaves marks out, D-106).
const savedScore = async (uid) => (await getDoc(doc(ldb, 'progress', `${uid}__${LESSON}`))).data()?.questions?.[q.id]?.score
const cleanUp = async () => {
  for (const uid of PEOPLE) await deleteDoc(doc(ldb, 'progress', `${uid}__${LESSON}`))
  for (const f of (await getDocs(query(collection(ldb, 'flags'), where('kind', '==', 'sortWrong')))).docs) if (PEOPLE.includes(f.data().uid)) await deleteDoc(f.ref)
  if (assignmentId) {
    await deleteDoc(doc(ldb, 'classes', CLASS, 'assignments', assignmentId))
    await updateDoc(doc(ldb, 'lessons', LESSON), { classIds: oldClassIds })
  }
}

try {
  check('the lesson has a sorting question with 6 sentences', !!q && q.items?.length === 6, JSON.stringify(q?.items))
  check('what students can read holds no right order', !JSON.stringify(q).includes('correct'))
  const right = secret[q.id].correct
  // The last two sentences swapped: four right, two wrong.
  const twoWrong = [...right.slice(0, 4), right[5], right[4]]
  // Every sentence moved one place on: all six wrong.
  const allWrong = [...right.slice(1), right[0]]
  if (needsGiving) assignmentId = (await as('test-teacher-1', ({ call }) => call('assign', { classId: CLASS, lessonIds: [LESSON], studentIds: PEOPLE }))).assignmentId

  console.log('Starting order, attempts, marks and locked sentences (D-70, D-111)')
  await as('test-student-1', async ({ call }) => {
    const view = await call('lessonView', { lessonId: LESSON })
    const sq = view.lesson.topics.flatMap((t) => t.blocks).find((b) => b.id === q.id)
    check('the student gets a starting order of all the sentences', JSON.stringify([...(sq?.start || [])].sort()) === JSON.stringify(q.items.map((it) => it.id).sort()))
    check('and it is not the right order', JSON.stringify(sq?.start) !== JSON.stringify(right))
    const again = await call('lessonView', { lessonId: LESSON })
    check('the same starting order every time', JSON.stringify(again.lesson.topics.flatMap((t) => t.blocks).find((b) => b.id === q.id)?.start) === JSON.stringify(sq?.start))
    let refused = false
    try { await call('answer', { lessonId: LESSON, questionId: q.id, value: right.slice(0, 3) }) } catch (e) { refused = e.code === 'functions/invalid-argument' }
    check('every sentence must be in the answer (it does not use up an attempt)', refused)
    const a = await call('answer', { lessonId: LESSON, questionId: q.id, value: twoWrong })
    check('after a wrong attempt, each place is marked: four right, two wrong', a.reply.result === 'tryAgain' && JSON.stringify(a.reply.marks) === JSON.stringify([true, true, true, true, false, false]))
    check('the sentences in their places stay locked', JSON.stringify(a.state.locked) === JSON.stringify([...right.slice(0, 4), null, null]))
    check('the hint shows after the first wrong attempt', !!a.reply.hint)
    check('6 sentences give 4 attempts', a.state.attemptsAllowed === 4 && a.reply.attemptsLeft === 3)
    let moved = false
    try { await call('answer', { lessonId: LESSON, questionId: q.id, value: [right[1], right[0], ...right.slice(2)] }) } catch (e) { moved = e.code === 'functions/invalid-argument' }
    check('a locked sentence cannot be moved', moved)
    const b = await call('answer', { lessonId: LESSON, questionId: q.id, value: right })
    check('all right on the 2nd attempt: half marks', b.reply.result === 'correct' && (await savedScore('test-student-1')) === 0.5)
  })
  await as('test-student-3', async ({ call }) => {
    let c = null
    for (let i = 0; i < 4; i++) c = await call('answer', { lessonId: LESSON, questionId: q.id, value: allWrong })
    check('every attempt fails: 0, the right order shown, no check-again question', c.reply.result === 'wrong' && (await savedScore('test-student-3')) === 0 && JSON.stringify(c.reply.correct?.order) === JSON.stringify(right) && !c.reply.checkAgain)
  })
  const o = await as('test-teacher-1', ({ call }) => call('classOverview', { classId: CLASS }))
  const flag = o.flags.find((f) => f.uid === 'test-student-3' && f.kind === 'sortWrong' && f.open)
  check('the teacher sees a red flag for that student and question', !!flag && flag.questionId === q.id)
  check('the student who got it right gets no red flag', !o.flags.some((f) => f.uid === 'test-student-1' && f.kind === 'sortWrong'))
  await as('test-teacher-1', async ({ call }) => {
    const a = await call('tryAnswer', { lessonId: LESSON, questionId: q.id, value: right })
    check('a teacher trying the lesson gets it checked the same way', a.reply.result === 'correct' && a.state.score === 1)
    const shown = await call('tryAnswer', { lessonId: LESSON, questionId: q.id, show: true })
    check('"Show answer" shows the right order', JSON.stringify(shown.correct?.order) === JSON.stringify(right), JSON.stringify(shown.correct))
    const r = await call('lessonResults', { classId: CLASS, lessonId: LESSON })
    check('the results page gets the sentences, to show the students\' answers', r.questions.find((x) => x.id === q.id)?.items?.length === 6)
  })
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  await cleanUp()
}

console.log(`\n${count - failures} of ${count} sorting tests passed.`)
finish(failures ? 1 : 0)
