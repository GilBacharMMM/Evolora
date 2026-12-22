#!/usr/bin/env node
// Test of the course page's view choice and counts (REQ-6.19, D-148), through the checking
// service, as one test student. Puts back the student's saved choice and counts afterwards.
//
//   node tools/test-course-view.mjs

import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const STUDENT = 'test-student-2'
let failures = 0
let count = 0
function check(label, ok, detail = '') {
  count++
  if (!ok) failures++
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && detail ? ` (${detail})` : ''}`)
}

const { db } = await connect('test')
const ref = doc(db, `courseViews/${STUDENT}`)
const before = await getDoc(ref)
const user = TEST.users.find((u) => u.uid === STUDENT)
const app = initializeApp(config, `cv-${Date.now()}`)
try {
  await signInWithEmailAndPassword(getAuth(app), user.email, testPassword(user))
  const call = async (data) => (await httpsCallable(getFunctions(app, 'me-west1'), 'courseView')(data)).data
  const mem = await getDoc(doc(db, `memberships/${STUDENT}`))
  const classId = (mem.data()?.classIds || [])[0]
  check('the test student is in a class', !!classId)
  await deleteDoc(ref)

  check('a first visit shows today\'s view', (await call({ classId })).view === 'inOrder')
  check('pressing the switch saves "summaries at the end"', (await call({ classId, view: 'atEnd' })).view === 'atEnd')
  check('the next visit keeps the choice', (await call({ classId })).view === 'atEnd')
  await call({ classId })
  const c = (await getDoc(ref)).data()?.byClass?.[classId] || {}
  check('visits are counted under the view shown', c.inOrder === 1 && c.atEnd === 2, JSON.stringify(c))
  check('the switch press is counted', c.switches === 1, JSON.stringify(c))
  check('switching back works', (await call({ classId, view: 'inOrder' })).view === 'inOrder')

  let refused = false
  try { await call({ classId: 'no-such-class-xyz' }) } catch { refused = true }
  check('a class the student is not in is refused', refused)
  refused = false
  try { await call({ classId, view: 'sideways' }) } catch { refused = true }
  check('an unknown view is refused', refused)
} finally {
  if (before.exists()) await setDoc(ref, before.data())
  else await deleteDoc(ref)
  await deleteApp(app)
}
console.log(`\n${count - failures}/${count} passed`)
finish(failures ? 1 : 0)
