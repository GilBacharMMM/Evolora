#!/usr/bin/env node
// Pulls lessons out of the test site at their creator's request (REQ-4.24, D-119).
//
//   node tools/pull-out-lesson.mjs <lesson-id> ...        shows what would be removed, changes nothing
//   node tools/pull-out-lesson.mjs <lesson-id> ... --go   removes it
//
// With --go, in this order:
// 1. Saves a copy of every record it will remove or change in ~/.evolora/backups (outside the
//    project: it may hold students' work).
// 2. Takes the lessons out of courses and out of the lessons given to classes.
// 3. Deletes the lessons with their versions and answers, their level, the students' work, time,
//    exam results and red flags on them, comments on them, and their pictures in file storage.
// 4. Reads everything again and reports anything still mentioning the lessons.
// It refuses if a real student (not a made-up .test address) has work on the lessons, unless
// --with-real-student-work is added (only after Gil agreed), and refuses if the lessons are
// mentioned anywhere it doesn't know how to clean.
// The lesson files themselves are moved by hand to pulled-out-lessons/, which is never pushed.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { collection, deleteDoc, doc, getDocs, setDoc, Timestamp } from 'firebase/firestore'
import { deleteObject, listAll, ref } from 'firebase/storage'
import { connect, finish } from './lib/connect.mjs'

const args = process.argv.slice(2)
const go = args.includes('--go')
const allowReal = args.includes('--with-real-student-work')
const ids = args.filter((a) => !a.startsWith('--'))
if (!ids.length) {
  console.log('Usage: node tools/pull-out-lesson.mjs <lesson-id> ... [--go]')
  finish(1)
}
const mentions = (v) => ids.some((id) => JSON.stringify(v).includes(id))
const isOurs = (docId) => ids.some((id) => docId === id || docId.endsWith(`__${id}`))

async function scan(db) {
  const read = async (p) => (await getDocs(collection(db, ...p.split('/')))).docs
  const plan = { deletes: [], updates: [], unknown: [], backup: {} }
  const keep = (p, s) => (plan.backup[`${p}/${s.id}`] = s.data())
  const users = Object.fromEntries((await read('users')).map((u) => [u.id, u.data()]))
  plan.realWork = 0

  for (const s of await read('lessons')) {
    if (!ids.includes(s.id)) continue
    for (const v of await read(`lessons/${s.id}/versions`)) {
      for (const a of await read(`lessons/${s.id}/versions/${v.id}/secret`)) (keep(`lessons/${s.id}/versions/${v.id}/secret`, a), plan.deletes.push(`lessons/${s.id}/versions/${v.id}/secret/${a.id}`))
      keep(`lessons/${s.id}/versions`, v)
      plan.deletes.push(`lessons/${s.id}/versions/${v.id}`)
    }
    keep('lessons', s)
    plan.deletes.push(`lessons/${s.id}`)
  }
  for (const c of ['lessonLevels', 'progress', 'examResults', 'lessonTime', 'flags', 'lessonComments']) {
    for (const s of await read(c)) {
      const d = s.data()
      if (!isOurs(s.id) && !ids.includes(d.lessonId)) {
        if (mentions(d)) plan.unknown.push(`${c}/${s.id}`)
        continue
      }
      const uid = d.uid || (s.id.includes('__') ? s.id.split('__')[0] : null)
      if (uid && users[uid] && !String(users[uid].email || '').endsWith('.test') && c !== 'lessonComments') plan.realWork++
      keep(c, s)
      plan.deletes.push(`${c}/${s.id}`)
    }
  }
  const strip = (list) => list.filter((x) => !ids.includes(typeof x === 'string' ? x : x.lessonId))
  for (const s of await read('courses')) {
    const d = s.data()
    if (!mentions(d)) continue
    const items = (d.items || []).filter((it) => !ids.includes(it.lessonId)).map((it) => (it.practice ? { ...it, practice: strip(it.practice) } : it))
    const next = { ...d, items, lessonIds: strip(d.lessonIds || []) }
    if (mentions(next)) plan.unknown.push(`courses/${s.id}`)
    keep('courses', s)
    plan.updates.push({ path: `courses/${s.id}`, data: next })
  }
  for (const cl of await read('classes')) {
    if (mentions(cl.data())) plan.unknown.push(`classes/${cl.id}`)
    for (const sub of ['assignments', 'openings', 'removals', 'notes', 'students', 'levels']) {
      for (const s of await read(`classes/${cl.id}/${sub}`)) {
        const d = s.data()
        if (!mentions(d) && !isOurs(s.id)) continue
        const p = `classes/${cl.id}/${sub}`
        keep(p, s)
        if (sub === 'assignments' && Array.isArray(d.lessonIds) && !mentions({ ...d, lessonIds: [] })) {
          const left = strip(d.lessonIds)
          if (left.length) plan.updates.push({ path: `${p}/${s.id}`, data: { ...d, lessonIds: left } })
          else plan.deletes.push(`${p}/${s.id}`)
        } else if ((sub === 'openings' || sub === 'removals') && (isOurs(s.id) || ids.includes(d.lessonId))) {
          plan.deletes.push(`${p}/${s.id}`)
        } else plan.unknown.push(`${p}/${s.id}`)
      }
    }
  }
  for (const cv of await read('conversations')) {
    if (mentions(cv.data())) plan.unknown.push(`conversations/${cv.id}`)
    for (const s of await read(`conversations/${cv.id}/messages`)) if (mentions(s.data())) plan.unknown.push(`conversations/${cv.id}/messages/${s.id}`)
  }
  for (const c of ['users', 'memberships']) for (const s of await read(c)) if (mentions(s.data())) plan.unknown.push(`${c}/${s.id}`)
  return plan
}

async function pictures(storage) {
  const all = []
  const walk = async (r) => {
    const l = await listAll(r)
    all.push(...l.items)
    for (const p of l.prefixes) await walk(p)
  }
  for (const id of ids) await walk(ref(storage, `lessons/${id}`))
  return all
}

// Hides students' user ids in what is printed.
const shown = (p) => p.replace(/^(progress|examResults|lessonTime|flags)\/[^/]+__/, '$1/<student>__')

async function main() {
  const { db, storage } = await connect('test')
  const plan = await scan(db)
  const pics = await pictures(storage)
  console.log(`Lessons: ${ids.join(', ')}`)
  console.log(`Records to delete (${plan.deletes.length}):`)
  plan.deletes.forEach((p) => console.log(`  ${shown(p)}`))
  console.log(`Records to change (${plan.updates.length}):`)
  plan.updates.forEach((u) => console.log(`  ${u.path}`))
  console.log(`Pictures to delete: ${pics.length}`)
  console.log(`Records with a real student's work: ${plan.realWork}`)
  if (plan.unknown.length) {
    console.log('Also mentioned in records this program does not know how to clean, so nothing was changed:')
    plan.unknown.forEach((p) => console.log(`  ${shown(p)}`))
    return finish(1)
  }
  if (plan.realWork && !allowReal) {
    console.log('Real students have work on these lessons. Nothing was changed: ask Gil first (--with-real-student-work).')
    return finish(1)
  }
  if (!go) {
    console.log('\nNothing changed (add --go to remove it).')
    return finish(0)
  }

  const dir = path.join(os.homedir(), '.evolora', 'backups')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `before-pull-out-${ids.join('+')}-${Date.now()}.json`)
  fs.writeFileSync(file, JSON.stringify(plan.backup, (k, v) => (v instanceof Timestamp ? { timestamp: v.toMillis() } : v)), { mode: 0o600 })
  console.log(`Copy of ${Object.keys(plan.backup).length} records saved outside the project.`)

  for (const u of plan.updates) await setDoc(doc(db, ...u.path.split('/')), u.data)
  // Deepest first: answers before versions, versions before the lesson.
  for (const p of [...plan.deletes].sort((a, b) => b.split('/').length - a.split('/').length)) await deleteDoc(doc(db, ...p.split('/')))
  for (const r of pics) await deleteObject(r)

  const after = await scan(db)
  const left = after.deletes.length + after.updates.length + after.unknown.length + (await pictures(storage)).length
  console.log(left ? `Still mentioned in ${left} places: check by running again without --go.` : 'Done: nothing on the test site mentions these lessons any more.')
  finish(left ? 1 : 0)
}

main().catch((e) => {
  console.error(e.message)
  finish(1)
})
