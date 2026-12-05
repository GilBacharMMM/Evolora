#!/usr/bin/env node
// One-time move of the test site's records to the new lesson names (REQ-4.35, D-112):
// circles-teaching-1 becomes circles-teaching-he-1, and so on.
//
//   node tools/rename-lessons.mjs          shows what would change, and changes nothing
//   node tools/rename-lessons.mjs --go     makes the change
//
// With --go, in this order:
// 1. Saves a copy of every record it reads in ~/.evolora/backups (outside the project: it holds names).
// 2. Copies each record named after a lesson (the lesson with its versions and answers, its level,
//    student work, exam results, time on lessons, questions removed for a class) to the new name,
//    and copies the lesson's pictures in file storage to the new name.
// 3. Changes every mention of the old names in other records (courses, given lessons, lessons opened
//    early, red flags, messages, comments) to the new names.
// 4. Reads everything back and compares. Only if all of it matches, deletes the records under the old
//    names. Pictures under the old names are kept.
// Student work and red flags may be written only by the checking service, so the database rules must
// let the loading program write them for the time of the move (D-112); they are put back right after.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { collection, deleteDoc, doc, getDoc, getDocs, Timestamp } from 'firebase/firestore'
import { getBytes, getMetadata, ref, uploadBytes } from 'firebase/storage'
import { connect, finish } from './lib/connect.mjs'

export const RENAMES = {
  'archimedes-density-teaching-1': 'archimedes-density-teaching-he-1',
  'archimedes-density-practice-1': 'archimedes-density-practice-he-1',
  'archimedes-density-practice-2': 'archimedes-density-practice-he-2',
  'circles-teaching-1': 'circles-teaching-he-1',
  'circles-practice-1': 'circles-practice-he-1',
  'circles-exam-1': 'circles-exam-he-1',
  'particle-model-teaching-1': 'particle-model-teaching-he-1',
  'powers-roots-teaching-1': 'powers-roots-teaching-he-1',
  'present-tenses-teaching-1': 'present-tenses-teaching-en-1',
  'present-tenses-practice-1': 'present-tenses-practice-en-1',
  'test-teaching-1': 'test-teaching-en-1',
  'blanks-test-teaching-1': 'blanks-test-teaching-he-1',
  'removal-test-teaching-1': 'removal-test-teaching-he-1',
  'removal-test-exam-1': 'removal-test-exam-he-1',
}

// The new name for a record's name, or null if it keeps its name.
export function renamedId(id) {
  if (RENAMES[id]) return RENAMES[id]
  const m = /^(.+)__(.+)$/.exec(id)
  if (m && RENAMES[m[2]]) return `${m[1]}__${RENAMES[m[2]]}`
  return null
}

// Changes every old lesson name inside a record: values, map keys, picture addresses and
// "<uid>__<lesson>" names. Returns the new data, and the pictures to copy.
export function renamedData(value, pictures = []) {
  if (typeof value === 'string') {
    const id = renamedId(value)
    if (id) return id
    const m = /^lessons\/([^/]+)\/(.+)$/.exec(value)
    if (m && RENAMES[m[1]]) {
      const to = `lessons/${RENAMES[m[1]]}/${m[2]}`
      pictures.push([value, to])
      return to
    }
    return value
  }
  if (Array.isArray(value)) return value.map((v) => renamedData(v, pictures))
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [renamedId(k) || k, renamedData(v, pictures)]))
  }
  return value // Timestamps and other database values stay as they are
}

// Compares two records whatever the order of their fields.
const canonical = (v) => {
  if (v instanceof Timestamp) return { t: v.toMillis() }
  if (Array.isArray(v)) return v.map(canonical)
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])]))
  }
  return v
}
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))

// Student work keeps each attempt as a list inside a list. The database holds that, but the browser
// library refuses to write it, so records are written through the database's web interface instead,
// signed in as the loading program, under the same rules.
function restValue(v) {
  if (v === null || v === undefined) return { nullValue: null }
  if (v instanceof Timestamp) return { timestampValue: v.toDate().toISOString() }
  if (typeof v === 'string') return { stringValue: v }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(restValue) } }
  if (typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, restValue(x)])) } }
  }
  throw new Error(`Unexpected value in a record: ${Object.prototype.toString.call(v)}`)
}
async function restSet(conn, p, data) {
  const token = await conn.auth.currentUser.getIdToken()
  const url = `https://firestore.googleapis.com/v1/projects/${conn.config.projectId}/databases/(default)/documents/${p.split('/').map(encodeURIComponent).join('/')}`
  const r = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: restValue(data).mapValue.fields }),
  })
  if (!r.ok) throw new Error(`Writing ${p} failed: ${r.status} ${(await r.text()).slice(0, 200)}`)
}

async function main() {
  const go = process.argv.includes('--go')
  const conn = await connect('test')
  const { db, storage } = conn
  const backup = {}
  const copies = [] // { from: path, to: path, data }
  const updates = [] // { path, data }
  const pictures = new Map()

  const read = async (p) => {
    const snaps = (await getDocs(collection(db, ...p.split('/')))).docs
    backup[p] = Object.fromEntries(snaps.map((s) => [s.id, s.data()]))
    return snaps
  }
  const plan = (p, s) => {
    const pics = []
    const data = renamedData(s.data(), pics)
    pics.forEach(([a, b]) => pictures.set(a, b))
    const to = renamedId(s.id)
    if (to) copies.push({ from: `${p}/${s.id}`, to: `${p}/${to}`, data })
    else if (!same(data, s.data())) updates.push({ path: `${p}/${s.id}`, data })
    return to
  }

  // Lessons, with their versions and answers
  for (const s of await read('lessons')) {
    const to = plan('lessons', s)
    // A lesson already under the new name must be this lesson's own copy (from a move that stopped halfway).
    const there = to && (await getDoc(doc(db, 'lessons', to)))
    if (there && there.exists() && !same(there.data(), copies.at(-1).data)) throw new Error(`A different lesson named ${to} is already there; nothing was changed.`)
    for (const v of await read(`lessons/${s.id}/versions`)) {
      const vPath = `lessons/${to || s.id}/versions`
      const pics = []
      const data = renamedData(v.data(), pics)
      pics.forEach(([a, b]) => pictures.set(a, b))
      if (to) copies.push({ from: `lessons/${s.id}/versions/${v.id}`, to: `${vPath}/${v.id}`, data })
      else if (!same(data, v.data())) updates.push({ path: `${vPath}/${v.id}`, data })
      for (const a of await read(`lessons/${s.id}/versions/${v.id}/secret`)) {
        const sd = renamedData(a.data())
        if (to) copies.push({ from: `lessons/${s.id}/versions/${v.id}/secret/${a.id}`, to: `${vPath}/${v.id}/secret/${a.id}`, data: sd })
        else if (!same(sd, a.data())) updates.push({ path: `${vPath}/${v.id}/secret/${a.id}`, data: sd })
      }
    }
  }
  for (const c of ['lessonLevels', 'progress', 'examResults', 'lessonTime', 'flags', 'courses', 'lessonComments', 'users', 'memberships']) {
    for (const s of await read(c)) plan(c, s)
  }
  for (const cl of await read('classes')) {
    plan('classes', cl)
    for (const sub of ['assignments', 'openings', 'removals', 'notes', 'students', 'levels']) {
      for (const s of await read(`classes/${cl.id}/${sub}`)) plan(`classes/${cl.id}/${sub}`, s)
    }
  }
  for (const cv of await read('conversations')) {
    plan('conversations', cv)
    for (const s of await read(`conversations/${cv.id}/messages`)) plan(`conversations/${cv.id}/messages`, s)
  }

  const byKind = (list, key) => list.reduce((m, x) => { const k = x[key].split('/').filter((_, i) => i % 2 === 0).join('/'); m[k] = (m[k] || 0) + 1; return m }, {})
  console.log('Records to copy to a new name:', byKind(copies, 'from'))
  console.log('Records to change in place:', byKind(updates, 'path'))
  console.log(`Pictures to copy: ${pictures.size}`)
  if (!go) { console.log('\nNothing changed (add --go to make the change).'); return }

  const dir = path.join(os.homedir(), '.evolora', 'backups')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `before-rename-lessons-${Date.now()}.json`)
  fs.writeFileSync(file, JSON.stringify(backup, (k, v) => (v instanceof Timestamp ? { timestamp: v.toMillis() } : v)), { mode: 0o600 })
  console.log(`Copy of the records saved outside the project (${Object.keys(backup).length} lists).`)

  for (const [from, to] of pictures) {
    const meta = await getMetadata(ref(storage, from)).catch(() => null)
    if (!meta) { console.log(`  picture not found, left as is: ${from}`); continue }
    const bytes = await getBytes(ref(storage, from))
    await uploadBytes(ref(storage, to), bytes, { contentType: meta.contentType, cacheControl: meta.cacheControl })
  }
  console.log('Pictures copied.')
  for (const c of copies) await restSet(conn, c.to, c.data)
  for (const u of updates) await restSet(conn, u.path, u.data)
  console.log(`Written: ${copies.length} copies, ${updates.length} changes.`)

  let bad = 0
  for (const x of [...copies.map((c) => ({ path: c.to, data: c.data })), ...updates]) {
    const s = await getDoc(doc(db, ...x.path.split('/')))
    if (!s.exists() || !same(s.data(), x.data)) { bad++; console.log(`  DOES NOT MATCH: ${x.path}`) }
  }
  if (bad) { console.log(`\n${bad} records don't match. Nothing old was deleted.`); process.exitCode = 1; return }
  console.log('Everything read back matches.')

  // Deepest first, so a lesson's answers go before its versions and the versions before the lesson.
  const old = copies.map((c) => c.from).sort((a, b) => b.split('/').length - a.split('/').length)
  for (const p of old) await deleteDoc(doc(db, ...p.split('/')))
  console.log(`Deleted ${old.length} records under the old names.`)
}

if (process.argv[1] && path.basename(process.argv[1]) === 'rename-lessons.mjs') {
  main().then(() => finish(process.exitCode || 0), (e) => { console.error(e.message); finish(1) })
}
