// The teachers' daily email (REQ-5.31, D-104): the parts that don't touch the database, so they can
// be tested on their own (digest.test.js).

import { israelDay } from './codealerts.js'

const ZONE = 'Asia/Jerusalem'

// Every teacher starts with the email on, at 16:00, Sunday to Thursday (0 = Sunday).
export const DEFAULT_PREFS = { on: true, days: [0, 1, 2, 3, 4], hour: 16 }

// A teacher's saved settings, with the defaults for anything missing or broken.
export function readPrefs(saved) {
  const s = saved || {}
  const days = Array.isArray(s.days) ? [...new Set(s.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : DEFAULT_PREFS.days
  const hour = Number.isInteger(s.hour) && s.hour >= 0 && s.hour <= 23 ? s.hour : DEFAULT_PREFS.hour
  return { on: s.on !== false, days, hour }
}

// Checks settings sent by the Settings page. Returns the clean settings, or null when they are wrong.
export function validPrefs(p) {
  if (!p || typeof p.on !== 'boolean' || !Array.isArray(p.days) || !Number.isInteger(p.hour) || p.hour < 0 || p.hour > 23) return null
  if (p.days.length > 7 || !p.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return null
  return { on: p.on, days: [...new Set(p.days)].sort(), hour: p.hour }
}

// The hour in Israel (0 to 23).
export function israelHour(ms) {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hour: '2-digit', hourCycle: 'h23' }).format(new Date(ms)))
}

// Is this the moment for this teacher's email? Their day and hour, and not already done today.
// Unticking every day is the same as turning the email off.
export function isDue(prefs, now, lastRunDay) {
  if (!prefs.on || !prefs.days.length) return false
  const { date, weekday } = israelDay(now)
  return prefs.days.includes(weekday) && israelHour(now) === prefs.hour && lastRunDay !== date
}

// The weekly list of finished lessons comes on the teacher's last email day of the week (Gil).
export function isLastEmailDay(prefs, now) {
  return prefs.days.length > 0 && israelDay(now).weekday === Math.max(...prefs.days)
}

const T = {
  he: {
    dir: 'rtl',
    locale: 'he-IL',
    subject: 'Evolora: מה חדש בכיתות שלך',
    hello: (name) => `שלום ${name},`,
    intro: 'מה חדש מאז העדכון הקודם:',
    flags: 'דגלים אדומים חדשים',
    grading: 'תשובות שמחכות לבדיקה',
    gradingLine: (n, title, oldest) => `${n === 1 ? 'תשובה אחת' : `${n} תשובות`} בשיעור ${title} (הוותיקה מ-${oldest})`,
    messages: 'הודעות שלא נקראו',
    exams: 'מבחנים שהוגשו',
    examLine: (n, title) => `${title}: ${n === 1 ? 'תלמיד/ה אחד/ת' : `${n} תלמידים`}`,
    finished: 'שיעורים שהסתיימו השבוע',
    finishedLine: (n, title) => `${title}: ${n === 1 ? 'תלמיד/ה אחד/ת' : `${n} תלמידים`}`,
    open: 'לפתיחה',
    footer: 'המייל הזה נשלח פעם ביום, רק כשיש משהו חדש. אפשר לשנות ימים ושעה בעמוד ההגדרות ב-Evolora.',
    stop: 'להפסקת המיילים האלה',
  },
  ar: {
    dir: 'rtl',
    locale: 'ar',
    subject: 'Evolora: ما الجديد في صفوفك',
    hello: (name) => `مرحبًا ${name}،`,
    intro: 'ما الجديد منذ التحديث السابق:',
    flags: 'أعلام حمراء جديدة',
    grading: 'إجابات تنتظر التصحيح',
    gradingLine: (n, title, oldest) => `${n === 1 ? 'إجابة واحدة' : `${n} إجابات`} في درس ${title} (الأقدم من ${oldest})`,
    messages: 'رسائل غير مقروءة',
    exams: 'امتحانات تم تسليمها',
    examLine: (n, title) => `${title}: ${n === 1 ? 'طالب/ة واحد/ة' : `${n} طلاب`}`,
    finished: 'دروس أُنهيت هذا الأسبوع',
    finishedLine: (n, title) => `${title}: ${n === 1 ? 'طالب/ة واحد/ة' : `${n} طلاب`}`,
    open: 'فتح',
    footer: 'يُرسل هذا البريد مرة في اليوم، فقط عندما يكون هناك جديد. يمكن تغيير الأيام والساعة في صفحة الإعدادات في Evolora.',
    stop: 'لإيقاف هذه الرسائل',
  },
  en: {
    dir: 'ltr',
    locale: 'en-GB',
    subject: "Evolora: what's new in your classes",
    hello: (name) => `Hello ${name},`,
    intro: "Here's what's new since the last update:",
    flags: 'New red flags',
    grading: 'Answers waiting to be graded',
    gradingLine: (n, title, oldest) => `${n === 1 ? '1 answer' : `${n} answers`} in ${title} (the oldest from ${oldest})`,
    messages: 'Unread messages',
    exams: 'Exams handed in',
    examLine: (n, title) => `${title}: ${n === 1 ? '1 student' : `${n} students`}`,
    finished: 'Lessons finished this week',
    finishedLine: (n, title) => `${title}: ${n === 1 ? '1 student' : `${n} students`}`,
    open: 'Open',
    footer: 'This email comes once a day, only when there is something new. You can change the days and the hour on the Settings page in Evolora.',
    stop: 'Stop these emails',
  },
}

export const DIGEST_LANGUAGES = Object.keys(T)
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])

// Does a class have anything to report?
const hasNews = (c) => c.flags.length || c.grading.length || c.messages.length || c.exams.length || c.finished.length

// The email itself. `classes`: [{ name, flags: [{ studentName, lessonTitle, link }], grading:
// [{ lessonTitle, count, oldest, link }], messages: [{ studentName, link }], exams: [{ lessonTitle,
// count, link }], finished: [{ lessonTitle, count, link }] }] (finished only on the weekly day).
// Returns null when there is nothing to report: no email that day.
export function digestEmail({ language, teacherName, classes, stopUrl }) {
  const t = T[language] || T.he
  const shown = classes.filter(hasNews)
  if (!shown.length) return null
  const date = (ms) => new Intl.DateTimeFormat(t.locale, { timeZone: ZONE, day: 'numeric', month: 'numeric' }).format(new Date(ms))
  const link = (href, text) => `<a href="${esc(href)}">${esc(text)}</a>`
  const section = (title, lines) => (lines.length ? `<p style="margin:12px 0 4px"><b>${esc(title)}</b></p><ul style="margin:0">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>` : '')
  const parts = [`<p>${esc(t.hello(teacherName))}</p><p>${esc(t.intro)}</p>`]
  for (const c of shown) {
    parts.push(`<h3 style="margin:20px 0 4px"><bdi>${esc(c.name)}</bdi></h3>`)
    parts.push(section(t.flags, c.flags.map((f) => `${link(f.link, f.studentName)}${f.lessonTitle ? ` · <bdi>${esc(f.lessonTitle)}</bdi>` : ''}`)))
    parts.push(section(t.grading, c.grading.map((g) => link(g.link, t.gradingLine(g.count, g.lessonTitle, date(g.oldest))))))
    parts.push(section(t.messages, c.messages.map((m) => link(m.link, m.studentName))))
    parts.push(section(t.exams, c.exams.map((e) => link(e.link, t.examLine(e.count, e.lessonTitle)))))
    parts.push(section(t.finished, c.finished.map((f) => link(f.link, t.finishedLine(f.count, f.lessonTitle)))))
  }
  parts.push(`<hr style="margin-top:24px"><p style="color:#555;font-size:13px">${esc(t.footer)}<br>${link(stopUrl, t.stop)}</p>`)
  return { subject: t.subject, html: `<div dir="${t.dir}" style="font-family:Arial,sans-serif">${parts.join('')}</div>` }
}

// The page shown after "Stop these emails" (no sign-in needed).
const STOP_PAGE = {
  he: { ask: 'להפסיק את המייל היומי מ-Evolora?', button: 'כן, להפסיק', done: 'המייל היומי הופסק. אפשר להפעיל אותו שוב בעמוד ההגדרות ב-Evolora.', bad: 'הקישור הזה לא תקין.' },
  ar: { ask: 'إيقاف البريد اليومي من Evolora؟', button: 'نعم، إيقاف', done: 'تم إيقاف البريد اليومي. يمكن تشغيله مجددًا في صفحة الإعدادات في Evolora.', bad: 'هذا الرابط غير صالح.' },
  en: { ask: 'Stop the daily email from Evolora?', button: 'Yes, stop it', done: 'The daily email is off. You can turn it on again on the Settings page in Evolora.', bad: 'This link is not valid.' },
}

export function stopPage(language, state, formAction) {
  const t = T[language] || T.he
  const s = STOP_PAGE[language] || STOP_PAGE.he
  const body =
    state === 'ask'
      ? `<p>${esc(s.ask)}</p><form method="post" action="${esc(formAction)}"><button type="submit" style="font-size:18px;padding:8px 20px">${esc(s.button)}</button></form>`
      : `<p>${esc(state === 'done' ? s.done : s.bad)}</p>`
  return `<!DOCTYPE html><html lang="${language in T ? language : 'he'}" dir="${t.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Evolora</title></head><body style="font-family:Arial,sans-serif;max-width:560px;margin:48px auto;padding:0 16px;font-size:18px"><h1 style="color:#0E6B73">Evolora</h1>${body}</body></html>`
}
