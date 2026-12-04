// The teachers' daily email (REQ-5.31, D-104). Run: npm test (in this folder)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_PREFS, digestEmail, israelHour, isDue, isLastEmailDay, readPrefs, stopPage, validPrefs } from './digest.js'

// Thursday 3 December 2026, 16:00 in Israel (14:00 UTC)
const THU_16 = Date.UTC(2026, 11, 3, 14)
// Friday 4 December 2026, 16:00 in Israel
const FRI_16 = Date.UTC(2026, 11, 4, 14)

test('a new teacher: on, Sunday to Thursday, 16:00', () => {
  assert.deepEqual(readPrefs(undefined), DEFAULT_PREFS)
  assert.deepEqual(readPrefs({}), { on: true, days: [0, 1, 2, 3, 4], hour: 16 })
})

test('saved settings are kept; broken values fall back', () => {
  assert.deepEqual(readPrefs({ on: false, days: [5, 1, 1], hour: 7 }), { on: false, days: [1, 5], hour: 7 })
  assert.deepEqual(readPrefs({ days: 'x', hour: 40 }), DEFAULT_PREFS)
})

test('the Settings page can only save sensible values', () => {
  assert.deepEqual(validPrefs({ on: true, days: [4, 0], hour: 8 }), { on: true, days: [0, 4], hour: 8 })
  assert.equal(validPrefs({ on: true, days: [7], hour: 8 }), null)
  assert.equal(validPrefs({ on: true, days: [1], hour: 8.5 }), null)
  assert.equal(validPrefs({ on: 'yes', days: [1], hour: 8 }), null)
})

test('the hour is Israel time', () => {
  assert.equal(israelHour(THU_16), 16)
})

test('due at the chosen hour on a chosen day, once a day', () => {
  assert.equal(isDue(DEFAULT_PREFS, THU_16, null), true)
  assert.equal(isDue(DEFAULT_PREFS, THU_16, '2026-12-03'), false, 'already done today')
  assert.equal(isDue(DEFAULT_PREFS, THU_16 + 3600 * 1000, null), false, '17:00 is not the hour')
  assert.equal(isDue(DEFAULT_PREFS, FRI_16, null), false, 'Friday is off by default')
  assert.equal(isDue({ ...DEFAULT_PREFS, on: false }, THU_16, null), false, 'turned off')
  assert.equal(isDue({ ...DEFAULT_PREFS, days: [] }, THU_16, null), false, 'no days is off')
})

test('the weekly list comes on the last email day of the week', () => {
  assert.equal(isLastEmailDay(DEFAULT_PREFS, THU_16), true)
  assert.equal(isLastEmailDay({ ...DEFAULT_PREFS, days: [0, 1, 2, 3, 4, 5] }, THU_16), false)
  assert.equal(isLastEmailDay({ ...DEFAULT_PREFS, days: [0, 1, 2, 3, 4, 5] }, FRI_16), true)
})

const empty = { name: 'Empty class', flags: [], grading: [], messages: [], exams: [], finished: [] }
const busy = {
  name: 'Class 7A',
  flags: [{ studentName: 'Dana', lessonTitle: 'Circles', link: 'https://x/teacher/class/c/student/s1' }],
  grading: [{ lessonTitle: 'Circles', count: 3, oldest: THU_16, link: 'https://x/teacher/class/c/lesson/l/grade' }],
  messages: [{ studentName: 'Omar', link: 'https://x/teacher/class/c/student/s2' }],
  exams: [{ lessonTitle: 'Circles exam', count: 2, link: 'https://x/teacher/class/c/lesson/e' }],
  finished: [{ lessonTitle: 'Density', count: 5, link: 'https://x/teacher/class/c/lesson/d' }],
}

test('nothing new: no email', () => {
  assert.equal(digestEmail({ language: 'en', teacherName: 'T', classes: [empty], stopUrl: 'https://stop' }), null)
})

test('the email lists every kind of news per class, with links, and the stop link', () => {
  const m = digestEmail({ language: 'en', teacherName: 'Ms T', classes: [busy, empty], stopUrl: 'https://stop?u=1&t=2' })
  assert.match(m.subject, /what's new/)
  for (const s of ['New red flags', 'Answers waiting to be graded', '3 answers in Circles', 'Unread messages', 'Exams handed in', 'Circles exam: 2 students', 'Lessons finished this week', 'Density: 5 students', 'Stop these emails']) assert.ok(m.html.includes(s), s)
  assert.ok(m.html.includes('href="https://x/teacher/class/c/lesson/l/grade"'))
  assert.ok(m.html.includes('href="https://stop?u=1&amp;t=2"'))
  assert.ok(!m.html.includes('Empty class'), 'a class with nothing new is left out')
  assert.match(m.html, /dir="ltr"/)
})

test("the email is in the teacher's language; Hebrew when unknown", () => {
  assert.match(digestEmail({ language: 'he', teacherName: 'T', classes: [busy], stopUrl: 's' }).html, /דגלים אדומים חדשים/)
  assert.match(digestEmail({ language: 'ar', teacherName: 'T', classes: [busy], stopUrl: 's' }).html, /أعلام حمراء جديدة/)
  assert.match(digestEmail({ language: undefined, teacherName: 'T', classes: [busy], stopUrl: 's' }).html, /dir="rtl"/)
})

test('names are escaped', () => {
  const m = digestEmail({ language: 'en', teacherName: '<b>', classes: [{ ...busy, flags: [{ studentName: '<script>', lessonTitle: null, link: 'l' }] }], stopUrl: 's' })
  assert.ok(!m.html.includes('<script>'))
})

test('the stop page asks first, then confirms', () => {
  assert.match(stopPage('en', 'ask', '?u=1&t=2'), /<form method="post"/)
  assert.match(stopPage('en', 'done', ''), /The daily email is off/)
  assert.match(stopPage('he', 'bad', ''), /לא תקין/)
})
