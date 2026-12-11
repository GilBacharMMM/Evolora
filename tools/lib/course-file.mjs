// Course files from courses made or changed in the course editor (REQ-4.38, D-123).
// The course saved in Evolora is the master copy. Before every load, the loading program copies
// each course changed in the editor into its course file (courses/<name>.md), so loading never
// erases it. If the course file changed too since the last load, nothing is loaded: Claude asks
// Gil which to keep.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { collection, doc, getDocs, query, updateDoc, where } from 'firebase/firestore'

const SUB_TAGS = { practice: 'PRACTICE', summary: 'SUMMARY', materials: 'MATERIALS' }
const TOP_TAGS = { teaching: 'TEACHING', exam: 'EXAM', practice: 'PRACTICE' }

// The fingerprint of a course file's text, the same on every computer (line endings ignored).
export function courseFingerprint(text) {
  return crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex')
}

// The text of a course file for a course saved in Evolora (the format in lessons/README.md).
export function courseFileText(course) {
  const one = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
  const lines = [
    '---',
    `title: ${one(course.title)}`,
    ...(one(course.description) ? [`description: ${one(course.description)}`] : []),
    `language: ${one(course.language)}`,
    `subject: ${one(course.subject)}`,
    `grade: ${course.grade ?? ''}`,
    `creator: ${one(course.creator)}`,
    `licence: ${one(course.licence) || 'CC BY-SA 4.0'}`,
    `public: ${course.public ? 'yes' : 'no'}`,
    '---',
    '',
  ]
  ;(course.items || []).forEach((it, i) => {
    lines.push(`${i + 1}. [${TOP_TAGS[it.kind] || (it.type === 'exam' ? 'EXAM' : it.type === 'practice' ? 'PRACTICE' : 'TEACHING')}]${it.optional ? ' [OPTIONAL]' : ''} ${it.lessonId}`)
    for (const p of it.practice || []) lines.push(`   - [${SUB_TAGS[p.type] || 'PRACTICE'}] ${p.lessonId}`)
  })
  return lines.join('\n') + '\n'
}

// Copies the courses changed in the course editor into their course files. Returns report lines.
// Throws, before writing anything, if a course was changed both in the editor and in its file.
// `only`: just these courses (for the automatic test).
export async function pullAppCourses(db, root, { only = null } = {}) {
  const changed = await getDocs(query(collection(db, 'courses'), where('editedInApp', '==', true)))
  const plans = []
  const clashes = []
  for (const d of changed.docs) {
    if (only && !only.includes(d.id)) continue
    const course = d.data()
    const file = path.join(root, 'courses', `${d.id}.md`)
    const exists = fs.existsSync(file)
    if (exists && course.fileFingerprint && courseFingerprint(fs.readFileSync(file, 'utf8')) !== course.fileFingerprint) {
      clashes.push(d.id)
      continue
    }
    if (exists && !course.fileFingerprint) {
      // A course file the site has never recorded: keep it unless it is the same course already.
      const text = courseFileText(course)
      if (courseFingerprint(fs.readFileSync(file, 'utf8')) !== courseFingerprint(text)) {
        clashes.push(d.id)
        continue
      }
    }
    plans.push({ id: d.id, file, text: courseFileText(course), isNew: !exists })
  }
  if (clashes.length) {
    throw new Error(
      `These courses were changed both in the course editor and in their course file since the last load: ${clashes.map((c) => `courses/${c}.md`).join(', ')}. Nothing was loaded. Ask Gil which to keep (REQ-4.38, D-123).`,
    )
  }
  const report = []
  for (const p of plans) {
    fs.writeFileSync(p.file, p.text)
    await updateDoc(doc(db, 'courses', p.id), { editedInApp: false, fileFingerprint: courseFingerprint(p.text) })
    report.push(`course ${p.id}: ${p.isNew ? 'made' : 'changed'} in the course editor, copied into courses/${p.id}.md (commit it).`)
  }
  return report
}
