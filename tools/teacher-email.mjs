#!/usr/bin/env node
// The teachers' daily email (REQ-5.31, D-104), for Claude.
//
//   node tools/teacher-email.mjs send <teacher uid>   send that teacher's email now, whatever the day
//                                                     and hour (never if they turned it off)
//   node tools/teacher-email.mjs prefs <teacher uid>  show that teacher's settings
//   node tools/teacher-email.mjs test-inbox on|off    test site only: the test teachers' emails (their
//                                                     addresses end in .test) go to the system admins
//
// Add "--site test" (the default) to choose the site.

import path from 'node:path'
import { collection, deleteDoc, deleteField, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { chosenSite, connect, finish } from './lib/connect.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Sends one teacher's email now; returns the checking service's answer.
export async function sendNow(db, uid) {
  const ref = doc(collection(db, 'teacherDigestRuns'))
  await setDoc(ref, { uid, requestedAt: serverTimestamp() })
  for (let i = 0; i < 60; i++) {
    await sleep(2000)
    const d = (await getDoc(ref)).data()
    if (d?.done) {
      await deleteDoc(ref)
      if (d.error) throw new Error(`The email failed: ${d.error}`)
      return d.result
    }
  }
  throw new Error('No answer from the checking service after 2 minutes. Is teacherDigestNow deployed?')
}

const MEANING = {
  sent: 'The email was written to the outbox.',
  nothing: 'Nothing new, so no email.',
  off: 'This teacher turned the daily email off.',
  emailsOff: 'Emails are off for this site.',
  noAddress: 'This teacher has no real email address (on the test site, turn on test-inbox).',
}

if (process.argv[1] && path.basename(process.argv[1]) === 'teacher-email.mjs') {
  const argv = process.argv.slice(2)
  const [command, arg] = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--site')
  try {
    const site = chosenSite(argv)
    const { db } = await connect(site)
    if (command === 'send' && arg) {
      const r = await sendNow(db, arg)
      console.log(`${MEANING[r.result] || r.result}${r.weekly ? ' (with the weekly list of finished lessons)' : ''}`)
    } else if (command === 'prefs' && arg) {
      const p = (await getDoc(doc(db, 'emailPrefs', arg))).data()
      if (!p) console.log('No saved settings: on, Sunday to Thursday, 16:00.')
      else console.log(`on: ${p.on !== false}; days: ${(p.days || [0, 1, 2, 3, 4]).join(',')} (0 = Sunday); hour: ${p.hour ?? 16}; last run: ${p.lastRunDay || 'never'}`)
    } else if (command === 'test-inbox' && ['on', 'off'].includes(arg)) {
      if (site !== 'test') throw new Error('test-inbox is for the test site only.')
      await setDoc(doc(db, 'settings', 'email'), { testTeachersTo: arg === 'on' ? 'admins' : deleteField() }, { merge: true })
      console.log(arg === 'on' ? "The test teachers' emails now go to the system admins." : "The test teachers' emails are no longer sent.")
    } else {
      console.log('Usage: node tools/teacher-email.mjs send <uid> | prefs <uid> | test-inbox on|off [--site test]')
    }
    finish(0)
  } catch (e) {
    console.error(e.message)
    finish(1)
  }
}
