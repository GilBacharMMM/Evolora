// Emails (D-94): class-code guessing alerts (REQ-10.7, D-103), the teachers' daily email (REQ-5.31, D-104)
// and sending the outbox.

import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError, onRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { defineSecret } from 'firebase-functions/params'
import nodemailer from 'nodemailer'
import { randomUUID } from 'node:crypto'
import { waitingAnswers } from '../dashboard.js'
import { addDays, alertEmail, groupAlerts, israelDay, weekKey, weekRange, weeklyCheck } from '../codealerts.js'
import { digestEmail, isDue, isLastEmailDay, readPrefs, stopPage, validPrefs } from '../digest.js'
import { classStudents, db, onCallAgreed, queueAdminEmail, requireTeacher, toMillis, validId } from './common.js'

// The morning check for class-code guessing (REQ-10.7, D-103): the people who had to wait since the
// last email, and the week that just ended against the earlier weeks. One email to the system admins
// when there is anything to report; the reported alerts are then deleted (names aren't kept).
// Nothing is deleted or marked as checked when the email couldn't be written, so it is tried again.
async function runCodeAlerts(now = Date.now()) {
  const metaRef = db.doc('codeStats/meta')
  const meta = (await metaRef.get()).data() || {}
  if (!meta.firstWeek) {
    meta.firstWeek = weekKey(now)
    await metaRef.set({ firstWeek: meta.firstWeek }, { merge: true })
  }
  const endedWeek = addDays(weekKey(now), -7)
  let weekly = null
  if (meta.lastWeeklyCheck !== endedWeek) {
    const weeks = weekRange(meta.firstWeek, endedWeek)
    const counts = {}
    if (weeks.length) {
      const snaps = await db.getAll(...weeks.map((w) => db.doc(`codeStats/week-${w}`)))
      snaps.forEach((s, i) => { counts[weeks[i]] = s.exists ? s.data().wrong || 0 : 0 })
    }
    weekly = weeklyCheck({ counts, firstWeek: meta.firstWeek, endedWeek })
  }
  const alertDocs = (await db.collection('codeAlerts').get()).docs
  const people = groupAlerts(alertDocs.map((d) => d.data()))
  let emailed = false
  if (people.length || weekly?.alert) {
    emailed = await queueAdminEmail(() => alertEmail({ people, weekly }))
    if (emailed) {
      const batch = db.batch()
      for (const d of alertDocs) batch.delete(d.ref)
      await batch.commit()
    }
  }
  if (weekly && (!weekly.alert || emailed)) await metaRef.set({ lastWeeklyCheck: endedWeek }, { merge: true })
  return { people: people.length, weekly, emailed }
}

export const codeAlertsDaily = onSchedule({ schedule: '0 7 * * *', timeZone: 'Asia/Jerusalem' }, async () => {
  await runCodeAlerts()
})

// The teachers' daily email (REQ-5.31, D-104) ------------------------------------------------------

// A teacher's email settings, for the Settings page.
export const getEmailPrefs = onCallAgreed(async (request) => {
  await requireTeacher(request.auth)
  return readPrefs((await db.doc(`emailPrefs/${request.auth.uid}`).get()).data())
})

export const setEmailPrefs = onCallAgreed(async (request) => {
  await requireTeacher(request.auth)
  const prefs = validPrefs(request.data)
  if (!prefs) throw new HttpsError('invalid-argument', 'Wrong settings.')
  await db.doc(`emailPrefs/${request.auth.uid}`).set({ ...prefs, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
  return prefs
})

const DAY_MS = 24 * 3600 * 1000

// What is new in one class for one teacher: red flags raised since `since`, answers waiting to be
// graded, unread messages, exams handed in since `since`, and (on the weekly day) lessons finished
// since `weeklySince`. Removed students are left out, as on the teacher home page (REQ-5.27).
async function classNews(classDoc, { since, weeklySince, site }) {
  const c = classDoc.id
  const [students, flags, progress, exams, unread] = await Promise.all([
    classStudents(classDoc.ref),
    db.collection('flags').where('classId', '==', c).where('open', '==', true).get(),
    db.collection('progress').where('classIds', 'array-contains', c).get(),
    db.collection('examResults').where('classIds', 'array-contains', c).get(),
    db.collection('conversations').where('classId', '==', c).where('unreadByTeacher', '==', true).get(),
  ])
  const removed = new Set(students.filter((s) => s.removed).map((s) => s.id))
  const nameOf = Object.fromEntries(students.map((s) => [s.id, s.name]))
  const kept = (docs) => docs.map((d) => d.data()).filter((d) => !removed.has(d.uid))
  const studentLink = (uid) => `${site}/teacher/class/${c}/student/${uid}`
  const lessonLink = (l) => `${site}/teacher/class/${c}/lesson/${l}`

  const newFlags = kept(flags.docs).filter((f) => (toMillis(f.createdAt) || 0) > since).sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt))
  const grading = {}
  for (const w of [...kept(progress.docs), ...kept(exams.docs)]) {
    const n = waitingAnswers(w).length
    if (!n) continue
    const g = (grading[w.lessonId] = grading[w.lessonId] || { count: 0, oldest: Infinity })
    g.count += n
    g.oldest = Math.min(g.oldest, toMillis(w.updatedAt) || Date.now())
  }
  const countBy = (list) => list.reduce((m, d) => ({ ...m, [d.lessonId]: (m[d.lessonId] || 0) + 1 }), {})
  const examsIn = countBy(kept(exams.docs).filter((e) => (toMillis(e.finishedAt) || 0) > since))
  const finished = weeklySince === null ? {} : countBy(kept(progress.docs).filter((p) => p.finished && !p.exam && (toMillis(p.finishedAt) || 0) > weeklySince))

  const lessonIds = [...new Set([...Object.keys(grading), ...Object.keys(examsIn), ...Object.keys(finished)])]
  const titles = Object.fromEntries((lessonIds.length ? await db.getAll(...lessonIds.map((l) => db.doc(`lessons/${l}`))) : []).map((s) => [s.id, s.exists ? s.data().title : s.id]))
  return {
    name: classDoc.data().name,
    flags: newFlags.map((f) => ({ studentName: f.studentName || nameOf[f.uid] || '', lessonTitle: f.lessonTitle || null, link: studentLink(f.uid) })),
    grading: Object.entries(grading).map(([l, g]) => ({ lessonTitle: titles[l], count: g.count, oldest: g.oldest, link: `${lessonLink(l)}/grade` })),
    messages: kept(unread.docs).map((m) => ({ studentName: m.studentName || nameOf[m.uid] || '', link: studentLink(m.uid) })),
    exams: Object.entries(examsIn).map(([l, count]) => ({ lessonTitle: titles[l], count, link: lessonLink(l) })),
    finished: Object.entries(finished).map(([l, count]) => ({ lessonTitle: titles[l], count, link: lessonLink(l) })),
  }
}

// One teacher's daily email. Without `force`, only at their chosen hour on a chosen day, once a day.
// `force` (Claude's test run) skips the day and hour, but never sends to a teacher who turned it off.
// On the test site, made-up teacher addresses (.test) can't receive email; when settings/email has
// testTeachersTo: "admins", their email goes to the system admins instead, so Gil can check it.
async function sendDigest(uid, { now = Date.now(), force = false } = {}) {
  const prefsRef = db.doc(`emailPrefs/${uid}`)
  const saved = (await prefsRef.get()).data() || {}
  const prefs = readPrefs(saved)
  if (!prefs.on || !prefs.days.length) return { result: 'off' }
  if (!force && !isDue(prefs, now, saved.lastRunDay)) return { result: 'notDue' }
  const settings = (await db.doc('settings/email').get()).data()
  if (!settings?.enabled) return { result: 'emailsOff' }
  const user = (await db.doc(`users/${uid}`).get()).data() || {}
  const address = String(user.email || '').toLowerCase()
  let to = [address]
  let subjectNote = ''
  if (!address || address.endsWith('.test')) {
    if (settings.testTeachersTo !== 'admins') return { result: 'noAddress' }
    to = (await db.collection('staff').where('role', '==', 'admin').get()).docs.map((d) => d.id).filter((e) => !e.endsWith('.test'))
    if (!to.length) return { result: 'noAddress' }
    subjectNote = `[${user.name || uid}] `
  }
  const weekly = isLastEmailDay(prefs, now)
  const since = saved.lastRunAt || now - DAY_MS
  const weeklySince = weekly ? saved.lastWeeklyAt || now - 7 * DAY_MS : null
  const site = settings.siteUrl || ''
  const classes = (await db.collection('classes').where('teacherIds', 'array-contains', uid).get()).docs
  const news = []
  for (const c of classes) news.push(await classNews(c, { since, weeklySince, site }))
  const token = saved.token || randomUUID()
  const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || ''
  const stopUrl = `https://me-west1-${project}.cloudfunctions.net/stopDailyEmail?u=${encodeURIComponent(uid)}&t=${token}`
  const message = digestEmail({ language: user.language, teacherName: user.name || '', classes: news, stopUrl })
  if (message) await db.collection('mail').add({ to, message: { ...message, subject: subjectNote + message.subject }, kind: 'digest', uid, createdAt: FieldValue.serverTimestamp() })
  await prefsRef.set({ token, lastRunDay: israelDay(now).date, lastRunAt: now, ...(weekly ? { lastWeeklyAt: now } : {}), ...(message ? { lastSentAt: now } : {}) }, { merge: true })
  return { result: message ? 'sent' : 'nothing', weekly }
}

// Every hour on the hour: each teacher whose chosen day and hour it is gets their email.
export const teacherDigestHourly = onSchedule({ schedule: '0 * * * *', timeZone: 'Asia/Jerusalem' }, async () => {
  const now = Date.now()
  const teachers = new Set()
  for (const c of (await db.collection('classes').get()).docs) for (const t of c.data().teacherIds || []) teachers.add(t)
  for (const uid of teachers) {
    try {
      await sendDigest(uid, { now })
    } catch (e) {
      console.error('teacherDigest', uid, e)
    }
  }
})

// Claude can send one teacher's email at once from the loading program (tools/teacher-email.mjs).
export const teacherDigestNow = onDocumentCreated({ document: 'teacherDigestRuns/{id}' }, async (event) => {
  const snap = event.data
  if (!snap) return
  try {
    const { uid } = snap.data()
    if (!validId(uid)) throw new Error('Missing teacher.')
    await snap.ref.update({ done: true, result: await sendDigest(uid, { force: true }) })
  } catch (e) {
    console.error('teacherDigestNow', e)
    await snap.ref.update({ done: true, error: String(e?.message || e).slice(0, 500) })
  }
})

// "Stop these emails" (D-104): the link in every email opens a page with one button, so that email
// programs that open links by themselves can't turn the email off. No sign-in needed: the link
// carries the teacher's own secret token.
export const stopDailyEmail = onRequest(async (req, res) => {
  const uid = String(req.query.u || '')
  const token = String(req.query.t || '')
  let language = 'he'
  let state = 'bad'
  if (validId(uid) && token) {
    const ref = db.doc(`emailPrefs/${uid}`)
    const saved = (await ref.get()).data()
    language = (await db.doc(`users/${uid}`).get()).data()?.language || 'he'
    if (saved?.token && saved.token === token) {
      if (req.method === 'POST') {
        await ref.set({ on: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
        state = 'done'
      } else state = 'ask'
    }
  }
  res.set('Cache-Control', 'no-store')
  res.status(state === 'bad' ? 404 : 200).send(stopPage(language, state, `?u=${encodeURIComponent(uid)}&t=${encodeURIComponent(token)}`))
})

// Claude can run the same check at once from the loading program (tools/code-alerts.mjs), by adding
// a document here; the result is written back to it.
export const codeAlertsNow = onDocumentCreated({ document: 'codeAlertRuns/{id}' }, async (event) => {
  const snap = event.data
  if (!snap) return
  try {
    const result = await runCodeAlerts()
    await snap.ref.update({ done: true, result: JSON.parse(JSON.stringify(result)) })
  } catch (e) {
    console.error('codeAlertsNow', e)
    await snap.ref.update({ done: true, error: String(e?.message || e).slice(0, 500) })
  }
})

// Sending emails (system design 7.4, D-94): every message written to the "mail" collection is
// sent through the email service (SMTP) and marked as sent or failed. The service's login and key
// are kept in Google's Secret Manager (SMTP_LOGIN, SMTP_KEY), put there by Gil; they are never in
// the project. The service's address can be changed in settings/email (smtpHost, smtpPort), so
// moving to another email service needs no change here.
const SMTP_LOGIN = defineSecret('SMTP_LOGIN')

const SMTP_KEY = defineSecret('SMTP_KEY')

export const sendMail = onDocumentCreated({ document: 'mail/{id}', secrets: [SMTP_LOGIN, SMTP_KEY] }, async (event) => {
  const snap = event.data
  if (!snap) return
  const m = snap.data()
  if (m.delivery?.state || !m.to || !m.message?.subject) return
  try {
    const settings = (await db.doc('settings/email').get()).data() || {}
    const transport = nodemailer.createTransport({
      host: settings.smtpHost || 'smtp-relay.brevo.com',
      port: Number(settings.smtpPort) || 587,
      auth: { user: SMTP_LOGIN.value().trim(), pass: SMTP_KEY.value().trim() },
    })
    const info = await transport.sendMail({ from: settings.from || 'Evolora <noreply@evoloraedu.org>', to: m.to, subject: m.message.subject, html: m.message.html, text: m.message.text })
    await snap.ref.update({ delivery: { state: 'sent', at: FieldValue.serverTimestamp(), messageId: info.messageId || null } })
  } catch (e) {
    console.error('sendMail', e)
    await snap.ref.update({ delivery: { state: 'failed', at: FieldValue.serverTimestamp(), error: String(e?.message || e).slice(0, 500) } })
  }
})
