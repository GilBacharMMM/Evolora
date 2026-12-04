// Class-code guessing alerts (REQ-10.7, D-103): the parts that don't touch the database, so they
// can be tested on their own (codealerts.test.js).

const ZONE = 'Asia/Jerusalem'

// The date in Israel, as "YYYY-MM-DD", and its day of the week (0 = Sunday).
export function israelDay(ms) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value]),
  )
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday)
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday }
}

// A "YYYY-MM-DD" date moved by a number of days.
export function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

// A week runs Sunday to Saturday, Israel time. It is named by its Sunday.
export function weekKey(ms) {
  const { date, weekday } = israelDay(ms)
  return addDays(date, -weekday)
}

// Every week from `first` to `last`, both included (empty when first is after last).
export function weekRange(first, last) {
  const weeks = []
  for (let w = first; w <= last; w = addDays(w, 7)) weeks.push(w)
  return weeks
}

// The weekly comparison: the week that ended against the average of all earlier weeks since the
// counting started, once there are at least 4 earlier weeks. `counts` maps a week to its wrong codes.
// A week needs at least MIN_WEEK_WRONG wrong codes to be reported (Gil, D-103), so a few typing
// mistakes after quiet weeks (an average of 0) don't count as "more than twice the average".
export const MIN_EARLIER_WEEKS = 4
export const MIN_WEEK_WRONG = 10
export function weeklyCheck({ counts, firstWeek, endedWeek }) {
  if (!firstWeek || endedWeek < firstWeek) return { ready: false }
  const earlier = weekRange(firstWeek, addDays(endedWeek, -7))
  if (earlier.length < MIN_EARLIER_WEEKS) return { ready: false, earlierWeeks: earlier.length }
  const average = earlier.reduce((sum, w) => sum + (counts[w] || 0), 0) / earlier.length
  const count = counts[endedWeek] || 0
  return { ready: true, week: endedWeek, count, average, earlierWeeks: earlier.length, alert: count >= MIN_WEEK_WRONG && count > 2 * average }
}

// The alerts since the last email, one line per person: name, Google account, how many waits, when.
export function groupAlerts(alerts) {
  const byPerson = new Map()
  for (const a of alerts) {
    const key = a.uid || a.email || '?'
    const p = byPerson.get(key) || { uid: a.uid || null, name: a.name || '', email: a.email || '', times: [] }
    if (!p.name && a.name) p.name = a.name
    if (!p.email && a.email) p.email = a.email
    p.times.push(a.at || 0)
    byPerson.set(key, p)
  }
  const people = [...byPerson.values()]
  for (const p of people) p.times.sort((x, y) => x - y)
  return people.sort((x, y) => x.times[0] - y.times[0])
}

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])
const when = (ms) => new Intl.DateTimeFormat('he-IL', { timeZone: ZONE, day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ms))
const dayName = (date) => {
  const [y, m, d] = date.split('-')
  return `${Number(d)}.${Number(m)}.${y}`
}

// The morning email to the system admins (in Hebrew, like the other admin emails).
export function alertEmail({ people, weekly }) {
  const parts = []
  if (people.length) {
    parts.push('<p><b>מי נאלץ/ה לחכות אחרי 10 קודי כיתה שגויים ברצף:</b></p><ul>')
    for (const p of people) {
      const times = p.times.map(when).join(', ')
      parts.push(`<li>${esc(p.name || 'ללא שם')} (${esc(p.email || 'ללא כתובת')}): ${p.times.length === 1 ? 'פעם אחת' : `${p.times.length} פעמים`}, ב-${esc(times)}</li>`)
    }
    parts.push('</ul>')
  }
  if (weekly?.alert) {
    parts.push(`<p><b>שבוע חריג:</b> בשבוע שהתחיל ב-${dayName(weekly.week)} הוקלדו ${weekly.count} קודי כיתה שגויים בכל Evolora, יותר מפי שניים מהממוצע של השבועות הקודמים (${Math.round(weekly.average * 10) / 10} בשבוע, לפי ${weekly.earlierWeeks} שבועות).</p>`)
  }
  parts.push('<p>ייתכן שמישהו מנסה לנחש קודי כיתה. (REQ-10.7)</p>')
  const subject = people.length && weekly?.alert
    ? 'Evolora: ניסיונות לנחש קודי כיתה, ושבוע חריג'
    : people.length ? 'Evolora: ניסיונות לנחש קודי כיתה' : 'Evolora: שבוע חריג של קודי כיתה שגויים'
  return { subject, html: `<div dir="rtl">${parts.join('')}</div>` }
}
