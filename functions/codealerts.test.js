// Class-code guessing alerts (REQ-10.7, D-103). Run: npm test (in this folder)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, alertEmail, groupAlerts, israelDay, weekKey, weekRange, weeklyCheck } from './codealerts.js'

test('weeks run Sunday to Saturday, Israel time, and are named by their Sunday', () => {
  // Thursday 3 December 2026, noon in Israel
  assert.equal(weekKey(Date.UTC(2026, 11, 3, 10)), '2026-11-29')
  // Saturday 5 December 2026, 23:30 in Israel (21:30 UTC) is still that week
  assert.equal(weekKey(Date.UTC(2026, 11, 5, 21, 30)), '2026-11-29')
  // Sunday 6 December 2026, 00:30 in Israel (Saturday 22:30 UTC) is the next week
  assert.equal(weekKey(Date.UTC(2026, 11, 5, 22, 30)), '2026-12-06')
  assert.equal(israelDay(Date.UTC(2026, 11, 5, 22, 30)).weekday, 0)
})

test('dates move across months and years', () => {
  assert.equal(addDays('2026-12-27', 7), '2027-01-03')
  assert.deepEqual(weekRange('2026-11-15', '2026-12-06'), ['2026-11-15', '2026-11-22', '2026-11-29', '2026-12-06'])
  assert.deepEqual(weekRange('2026-12-06', '2026-11-29'), [])
})

test('weekly: no comparison before 4 earlier weeks', () => {
  const r = weeklyCheck({ counts: { '2026-11-29': 100 }, firstWeek: '2026-11-08', endedWeek: '2026-11-29' })
  assert.equal(r.ready, false)
  assert.equal(r.earlierWeeks, 3)
})

test('weekly: average 20, then 45 is more than twice: alert (acceptance check)', () => {
  const counts = { '2026-11-01': 20, '2026-11-08': 20, '2026-11-15': 20, '2026-11-22': 20, '2026-11-29': 45 }
  const r = weeklyCheck({ counts, firstWeek: '2026-11-01', endedWeek: '2026-11-29' })
  assert.equal(r.ready, true)
  assert.equal(r.average, 20)
  assert.equal(r.alert, true)
})

test('weekly: exactly twice the average is not an alert; weeks with no wrong codes count as 0', () => {
  const counts = { '2026-11-01': 40, '2026-11-15': 40, '2026-11-29': 40 }
  // earlier weeks: 40, 0, 40, 0 -> average 20; 40 is not more than 40
  const r = weeklyCheck({ counts, firstWeek: '2026-11-01', endedWeek: '2026-11-29' })
  assert.equal(r.average, 20)
  assert.equal(r.alert, false)
})

test('weekly: after quiet weeks, fewer than 10 wrong codes is not an alert; 10 is', () => {
  const quiet = (n) => weeklyCheck({ counts: { '2026-11-29': n }, firstWeek: '2026-11-01', endedWeek: '2026-11-29' })
  assert.equal(quiet(9).average, 0)
  assert.equal(quiet(9).alert, false)
  assert.equal(quiet(1).alert, false)
  assert.equal(quiet(10).alert, true)
})

test('alerts are grouped per person, with every time', () => {
  const people = groupAlerts([
    { uid: 'b', name: 'B', email: 'b@x.test', at: 300 },
    { uid: 'a', name: 'A', email: 'a@x.test', at: 100 },
    { uid: 'b', name: 'B', email: 'b@x.test', at: 200 },
  ])
  assert.equal(people.length, 2)
  assert.equal(people[0].uid, 'a')
  assert.deepEqual(people[1].times, [200, 300])
})

test('the email names the person and their account, and escapes what they typed as a name', () => {
  const { subject, html } = alertEmail({ people: [{ name: '<Eve>', email: 'eve@x.test', times: [Date.UTC(2026, 11, 3, 10)] }], weekly: null })
  assert.match(subject, /קודי כיתה/)
  assert.match(html, /&lt;Eve&gt;/)
  assert.match(html, /eve@x\.test/)
  assert.doesNotMatch(html, /שבוע חריג/)
})

test('the email shows the weekly alert', () => {
  const { html } = alertEmail({ people: [], weekly: { alert: true, week: '2026-11-29', count: 45, average: 20, earlierWeeks: 4 } })
  assert.match(html, /שבוע חריג/)
  assert.match(html, /45/)
})
