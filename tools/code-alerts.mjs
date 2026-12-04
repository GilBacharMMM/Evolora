#!/usr/bin/env node
// Class-code guessing alerts (REQ-10.7, D-103), for Claude.
//
//   node tools/code-alerts.mjs run          run the morning check now: email the system admins if
//                                           anyone had to wait, or the week that ended was unusual
//   node tools/code-alerts.mjs status       show the weekly counts and the people waiting to be reported
//   node tools/code-alerts.mjs fake-weeks   test site only: made-up numbers for the weekly alert
//                                           (4 earlier weeks of 20 wrong codes, then 45 in the week
//                                           that just ended); the real numbers are kept aside
//   node tools/code-alerts.mjs undo-fake    test site only: put the real numbers back
//
// Add "--site test" (the default) to choose the site.

import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore'
import { chosenSite, connect, finish } from './lib/connect.mjs'
import { addDays, weekKey, weekRange } from '../functions/codealerts.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function run(db) {
  const ref = doc(collection(db, 'codeAlertRuns'))
  await setDoc(ref, { requestedAt: serverTimestamp() })
  for (let i = 0; i < 60; i++) {
    await sleep(2000)
    const d = (await getDoc(ref)).data()
    if (d?.done) {
      await deleteDoc(ref)
      if (d.error) throw new Error(`The check failed: ${d.error}`)
      const r = d.result
      console.log(`People who had to wait: ${r.people}`)
      if (r.weekly?.ready) console.log(`Week of ${r.weekly.week}: ${r.weekly.count} wrong codes; average of ${r.weekly.earlierWeeks} earlier weeks: ${r.weekly.average}. ${r.weekly.alert ? 'Unusual: in the email.' : 'Normal.'}`)
      else if (r.weekly) console.log(`Weekly comparison: not yet (${r.weekly.earlierWeeks ?? 0} earlier weeks; 4 needed).`)
      else console.log('Weekly comparison: already done for the week that ended.')
      console.log(r.emailed ? 'An email to the system admins was written to the outbox.' : (r.people || r.weekly?.alert ? 'Nothing was emailed: emails are off or there is no admin with a real address.' : 'Nothing to report, so no email.'))
      return
    }
  }
  throw new Error('No answer from the checking service after 2 minutes. Is codeAlertsNow deployed?')
}

async function status(db) {
  const meta = (await getDoc(doc(db, 'codeStats', 'meta'))).data() || {}
  console.log(`Counting since the week of ${meta.firstWeek || '(not started)'}; last weekly check: ${meta.lastWeeklyCheck || 'none'}`)
  const weeks = (await getDocs(collection(db, 'codeStats'))).docs.filter((d) => d.id.startsWith('week-'))
  for (const w of weeks) console.log(`  ${w.id.slice(5)}: ${w.data().wrong || 0} wrong codes`)
  const alerts = (await getDocs(collection(db, 'codeAlerts'))).docs
  console.log(`People waiting to be reported: ${alerts.length}`)
}

async function fakeWeeks(db) {
  const backupRef = doc(db, 'codeStats', 'fake-backup')
  if ((await getDoc(backupRef)).exists()) throw new Error('Made-up numbers are already in; run undo-fake first.')
  const ended = addDays(weekKey(Date.now()), -7)
  const first = addDays(ended, -28)
  const weeks = weekRange(first, ended)
  const metaRef = doc(db, 'codeStats', 'meta')
  const backup = { meta: (await getDoc(metaRef)).data() || null, weeks: {} }
  for (const w of weeks) backup.weeks[w] = (await getDoc(doc(db, 'codeStats', `week-${w}`))).data()?.wrong ?? null
  await setDoc(backupRef, backup)
  for (const w of weeks) await setDoc(doc(db, 'codeStats', `week-${w}`), { wrong: w === ended ? 45 : 20 })
  await setDoc(metaRef, { firstWeek: first, lastWeeklyCheck: deleteField() }, { merge: true })
  console.log(`Made-up numbers: 20 wrong codes in each of the 4 weeks from ${first}, and 45 in the week of ${ended}. Run "run" to send the weekly alert.`)
}

async function undoFake(db) {
  const backupRef = doc(db, 'codeStats', 'fake-backup')
  const backup = (await getDoc(backupRef)).data()
  if (!backup) throw new Error('There are no made-up numbers to undo.')
  for (const [w, wrong] of Object.entries(backup.weeks)) {
    if (wrong === null) await deleteDoc(doc(db, 'codeStats', `week-${w}`))
    else await setDoc(doc(db, 'codeStats', `week-${w}`), { wrong })
  }
  if (backup.meta) await setDoc(doc(db, 'codeStats', 'meta'), backup.meta)
  else await deleteDoc(doc(db, 'codeStats', 'meta'))
  await deleteDoc(backupRef)
  console.log('The real weekly numbers are back.')
}

const argv = process.argv.slice(2)
const command = argv.find((a) => !a.startsWith('--') && argv[argv.indexOf(a) - 1] !== '--site')
try {
  const site = chosenSite(argv)
  if (['fake-weeks', 'undo-fake'].includes(command) && site !== 'test') throw new Error('Made-up numbers are for the test site only.')
  const { db } = await connect(site)
  if (command === 'run') await run(db)
  else if (command === 'status') await status(db)
  else if (command === 'fake-weeks') await fakeWeeks(db)
  else if (command === 'undo-fake') await undoFake(db)
  else console.log('Usage: node tools/code-alerts.mjs run | status | fake-weeks | undo-fake [--site test]')
  finish(0)
} catch (e) {
  console.error(e.message)
  finish(1)
}
