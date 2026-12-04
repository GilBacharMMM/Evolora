#!/usr/bin/env node
// End-to-end test of the class-code guessing alerts (REQ-10.7, D-103) on the test site.
// Test Student 7 enters 10 wrong codes in a row and has to wait; the morning check, run at once,
// reports them once by name and then forgets them; a second check has nothing to report; the weekly
// alert with made-up numbers; the real numbers are put back.
// When emails are on for the test site, the system admins with a real address get two emails.
//
//   node tools/test-code-alerts.mjs

import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { deleteApp, initializeApp, setLogLevel } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, deleteDoc, doc, getDoc, getDocs, query, where } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { ROOT, connect, finish, siteConfig, testPassword } from './lib/connect.mjs'
import { agreeForTest, forgetCodeAlerts } from './lib/test-helpers.mjs'
import { checkCharacter, makeCode } from '../functions/classcode.js'
import { weekKey } from '../functions/codealerts.js'

setLogLevel('silent')
const TEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/test-site/test-users.json'), 'utf8'))
const config = siteConfig('test')
const STUDENT = 'test-student-7'
const student = TEST.users.find((u) => u.uid === STUDENT)
let failures = 0
let count = 0

function check(label, ok, detail = '') {
  count++
  if (!ok) failures++
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && detail ? ` (${detail})` : ''}`)
}

function tool(command) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'code-alerts.mjs'), command], { cwd: ROOT, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`code-alerts ${command} failed: ${r.stderr || r.stdout}`)
  return r.stdout
}

const mailCount = async (ldb) => (await getDocs(collection(ldb, 'mail'))).size

const { db: ldb } = await connect('test')
const restoreTerms = await agreeForTest(ldb, STUDENT)
const startedAt = Date.now()
let faked = false
await deleteDoc(doc(ldb, 'joinAttempts', STUDENT))

try {
  const emailsOn = (await getDoc(doc(ldb, 'settings', 'email'))).data()?.enabled === true
  console.log(`Emails on the test site are ${emailsOn ? 'on' : 'off'}.`)
  const weekRef = doc(ldb, 'codeStats', `week-${weekKey(Date.now())}`)
  const weekBefore = (await getDoc(weekRef)).data()?.wrong || 0

  console.log('Test Student 7 enters 10 wrong codes in a row')
  const app = initializeApp(config, `alerts-${Date.now()}`)
  try {
    await signInWithEmailAndPassword(getAuth(app), student.email, testPassword(student))
    const call = httpsCallable(getFunctions(app, 'me-west1'), 'joinClass')
    let last = null
    for (let i = 0; i < 10; i++) {
      const first6 = makeCode().slice(0, 6)
      last = (await call({ code: first6 + checkCharacter(first6) })).data.result
    }
    check('the 10th wrong code makes them wait (REQ-5.2)', last === 'wait', last)
  } finally {
    await deleteApp(app)
  }

  const alerts = (await getDocs(query(collection(ldb, 'codeAlerts'), where('uid', '==', STUDENT)))).docs.map((d) => d.data()).filter((a) => a.at >= startedAt)
  check('one alert is noted for them, with their name and Google account', alerts.length === 1 && alerts[0].email === student.email && !!alerts[0].name, JSON.stringify(alerts.length))
  const weekAfter = (await getDoc(weekRef)).data()?.wrong || 0
  check("this week's count of wrong codes went up by 10 (a number only)", weekAfter - weekBefore === 10, `${weekBefore} -> ${weekAfter}`)

  console.log('The morning check, run now')
  const mailsBefore = await mailCount(ldb)
  const out1 = tool('run')
  check('the check reports at least 1 person who had to wait', /People who had to wait: [1-9]/.test(out1), out1.trim())
  if (emailsOn) {
    const mails = (await getDocs(collection(ldb, 'mail'))).docs.map((d) => d.data())
    check('one email was written to the outbox', mails.length === mailsBefore + 1, `${mailsBefore} -> ${mails.length}`)
    check('the email names Test Student 7 and their Google account', mails.some((m) => (m.message?.html || '').includes(student.email)))
    const left = (await getDocs(query(collection(ldb, 'codeAlerts'), where('uid', '==', STUDENT)))).size
    check('once emailed, the record of who tried is deleted', left === 0, String(left))
  } else {
    check('with emails off, the alert is kept for when they are on', (await getDocs(query(collection(ldb, 'codeAlerts'), where('uid', '==', STUDENT)))).size === 1)
  }

  console.log('A second check, with nothing new')
  if (emailsOn) {
    const before2 = await mailCount(ldb)
    const out2 = tool('run')
    check('nothing to report: no email', (await mailCount(ldb)) === before2 && /no email/.test(out2), out2.trim())
  }

  console.log('The weekly alert, with made-up numbers (20 a week, then 45)')
  tool('fake-weeks')
  faked = true
  const before3 = await mailCount(ldb)
  const out3 = tool('run')
  check('the week of 45 is found unusual (average 20)', /45 wrong codes; average of 4 earlier weeks: 20\. Unusual/.test(out3), out3.trim())
  if (emailsOn) {
    const mails = (await getDocs(collection(ldb, 'mail'))).docs.map((d) => d.data())
    check('the weekly alert is emailed', mails.length === before3 + 1 && mails.some((m) => /שבוע חריג/.test(m.message?.html || '')))
  }
} catch (e) {
  check('the test ran to the end', false, e.message)
} finally {
  if (faked) tool('undo-fake')
  await deleteDoc(doc(ldb, 'joinAttempts', STUDENT))
  await forgetCodeAlerts(ldb, [STUDENT], startedAt)
  await restoreTerms()
}

console.log(`\n${count - failures} of ${count} checks passed.`)
finish(failures ? 1 : 0)
