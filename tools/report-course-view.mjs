#!/usr/bin/env node
// Gil's report on the course page's two views (REQ-6.19, D-148): for each class, how many
// students opened a course page, how many now have "summaries at the end", and the visits in each
// view and presses of the switch. Counts only, no names.
//
//   node tools/report-course-view.mjs [--site test]

import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { chosenSite, connect, finish } from './lib/connect.mjs'

const { db } = await connect(chosenSite(process.argv))
const byClass = {}
for (const d of (await getDocs(collection(db, 'courseViews'))).docs) {
  const { view, byClass: counts = {} } = d.data()
  for (const [classId, c] of Object.entries(counts)) {
    const r = (byClass[classId] ||= { students: 0, chose: 0, inOrder: 0, atEnd: 0, switches: 0 })
    r.students++
    if (view === 'atEnd') r.chose++
    r.inOrder += c.inOrder || 0
    r.atEnd += c.atEnd || 0
    r.switches += c.switches || 0
  }
}
const rows = []
for (const [classId, r] of Object.entries(byClass)) {
  const cls = await getDoc(doc(db, `classes/${classId}`))
  rows.push({ class: cls.exists() ? cls.data().name || classId : classId, 'students': r.students, 'now at end': r.chose, 'visits in order': r.inOrder, 'visits at end': r.atEnd, 'switch presses': r.switches })
}
if (rows.length === 0) console.log('No course-page visits counted yet.')
else console.table(rows)
finish(0)
