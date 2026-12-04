#!/usr/bin/env node
// End-to-end test of the teachers' daily email (REQ-5.31, D-104) on the test site: the Settings page's
// service (defaults, saving, only sensible values, teachers only), sending Test Teacher 1's email now,
// "off" means no email, and the "Stop these emails" link. Puts Test Teacher 1's settings back.
// With emails on and test-inbox on, the system admins get 1 email marked [Test Teacher 1's name].
//
//   node tools/test-teacher-email.mjs

import fs from 'node:fs'
import path from 'node:path'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, setDoc } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { sendNow } from './teacher-email.mjs'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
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
  const fns = getFunctions(app, 'me-west1')
  const call = async (name, data) => (await httpsCallable(fns, name)(data)).data
  try { return await fn({ call }) } finally { await deleteApp(app) }
}

async function refused(action) {
  try { await action(); return false } catch (e) { return ['functions/permission-denied', 'functions/invalid-argument'].includes(e.code) }
}

const { db: ldb } = await connect('test')
const prefsRef = doc(ldb, 'emailPrefs', TEACHER)
const settingsRef = doc(ldb, 'settings', 'email')
const prefsBefore = (await getDoc(prefsRef)).data() || null
const inboxBefore = (await getDoc(settingsRef)).data()?.testTeachersTo ?? null

try {
  const emailsOn = (await getDoc(settingsRef)).data()?.enabled === true
  console.log(`Emails on the test site are ${emailsOn ? 'on' : 'off'}.`)
  await deleteDoc(prefsRef)

  console.log('The Settings page (Test Teacher 1)')
  await as(TEACHER, async ({ call }) => {
    const p = await call('getEmailPrefs', {})
    check('a new teacher: on, Sunday to Thursday, 16:00', p.on === true && p.days.join(',') === '0,1,2,3,4' && p.hour === 16, JSON.stringify(p))
    await call('setEmailPrefs', { on: true, days: [0, 2, 5], hour: 7 })
    const q = await call('getEmailPrefs', {})
    check('saved days and hour come back', q.days.join(',') === '0,2,5' && q.hour === 7, JSON.stringify(q))
    check('an hour that does not exist is refused', await refused(() => call('setEmailPrefs', { on: true, days: [1], hour: 25 })))
    check('a day that does not exist is refused', await refused(() => call('setEmailPrefs', { on: true, days: [9], hour: 8 })))
  })
  await as('test-student-1', async ({ call }) => {
    check('a student cannot read or change email settings', (await refused(() => call('getEmailPrefs', {}))) && (await refused(() => call('setEmailPrefs', { on: false, days: [], hour: 8 }))))
  })

  if (emailsOn) {
    console.log("Sending Test Teacher 1's email now")
    await setDoc(settingsRef, { testTeachersTo: 'admins' }, { merge: true })
    const mailsBefore = (await getDocs(collection(ldb, 'mail'))).size
    const r = await sendNow(ldb, TEACHER)
    const mails = (await getDocs(collection(ldb, 'mail'))).docs.map((d) => d.data()).filter((m) => m.kind === 'digest' && m.uid === TEACHER)
    const newest = mails.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))[0]
    if (r.result === 'sent') {
      check('one email was written to the outbox', (await getDocs(collection(ldb, 'mail'))).size === mailsBefore + 1)
      check("its subject is marked with the test teacher's name (it goes to the admins)", /^\[.+\] Evolora/.test(newest?.message?.subject || ''), newest?.message?.subject)
      check('it has links into Evolora and a "stop" link', /\/teacher\/class\//.test(newest.message.html) && /stopDailyEmail\?u=test-teacher-1&amp;t=/.test(newest.message.html))
      const stop = newest.message.html.match(/href="([^"]*stopDailyEmail[^"]*)"/)[1].replace(/&amp;/g, '&')
      console.log('"Stop these emails"')
      const page = await fetch(stop)
      const html = await page.text()
      check('the link opens a page that asks first (nothing is changed yet)', page.ok && /<form method="post"/.test(html) && (await getDoc(prefsRef)).data().on !== false)
      const done = await fetch(stop, { method: 'POST' })
      check('pressing the button turns the email off', done.ok && (await getDoc(prefsRef)).data().on === false)
      const wrong = await fetch(stop.replace(/t=[^&]+/, 't=wrong'), { method: 'POST' })
      check('a link with a wrong secret does nothing', wrong.status === 404)
      await as(TEACHER, async ({ call }) => {
        check('the Settings page then shows it off', (await call('getEmailPrefs', {})).on === false)
      })
    } else {
      check('there was something new to report for Test Teacher 1 (answers to grade after a reset)', false, r.result)
    }
    console.log('Turned off: no email')
    await setDoc(prefsRef, { on: false }, { merge: true })
    const before = (await getDocs(collection(ldb, 'mail'))).size
    const off = await sendNow(ldb, TEACHER)
    check('with the email off, nothing is sent', off.result === 'off' && (await getDocs(collection(ldb, 'mail'))).size === before, off.result)
  }
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  if (prefsBefore) await setDoc(prefsRef, prefsBefore)
  else await deleteDoc(prefsRef)
  await setDoc(settingsRef, { testTeachersTo: inboxBefore ?? deleteField() }, { merge: true })
}

console.log(`\n${count - failures} of ${count} checks passed.`)
finish(failures ? 1 : 0)
