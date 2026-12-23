#!/usr/bin/env node
// Gil's report on the course page's two views (REQ-6.19, D-148): for each class, how many
// students opened a course page, split into three groups (Gil, 2026-12-23): never pressed the
// switch, tried "summaries at the end" and went back, and kept it. Also the visits in each view
// and presses of the switch. Counts only, no names.
//
// The choice is one per student (for all their courses), so a student in two classes is in the
// same group in both.
//
//   node tools/report-course-view.mjs [--site test]

import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { chosenSite, connect, finish } from './lib/connect.mjs'

const { db } = await connect(chosenSite(process.argv))
const byClass = {}
for (const d of (await getDocs(collection(db, 'courseViews'))).docs) {
  const { view, byClass: counts = {} } = d.data()
  const all = Object.values(counts)
  const presses = all.reduce((n, c) => n + (c.switches || 0), 0)
  const visitsAtEnd = all.reduce((n, c) => n + (c.atEnd || 0), 0)
  for (const [classId, c] of Object.entries(counts)) {
    const r = (byClass[classId] ||= { students: 0, never: 0, back: 0, backAfterVisit: 0, kept: 0, inOrder: 0, atEnd: 0, switches: 0 })
    r.students++
    if (view === 'atEnd') r.kept++
    else if (presses === 0) r.never++
    else {
      r.back++
      // Came back to a course page at least once while the new view was on, so not a quick
      // accidental double press.
      if (visitsAtEnd > 0) r.backAfterVisit++
    }
    r.inOrder += c.inOrder || 0
    r.atEnd += c.atEnd || 0
    r.switches += c.switches || 0
  }
}
const rows = []
for (const [classId, r] of Object.entries(byClass)) {
  const cls = await getDoc(doc(db, `classes/${classId}`))
  rows.push({
    class: cls.exists() ? cls.data().name || classId : classId,
    students: r.students,
    'never pressed': r.never,
    'tried, went back': r.back,
    '…after a visit with it on': r.backAfterVisit,
    'kept it': r.kept,
    'visits in order': r.inOrder,
    'visits at end': r.atEnd,
    'switch presses': r.switches,
  })
}
if (rows.length === 0) console.log('No course-page visits counted yet.')
else console.table(rows)
finish(0)
