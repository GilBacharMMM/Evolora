// The course editor (REQ-4.38, 4.39, D-123).

import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { assignmentLessons, buildCourse, namedLessons, newCourseId, validCourseId } from '../courses.js'
import { db, onCallAgreed, personName, requireAdmin, validId } from './common.js'

// The course editor (REQ-4.38, D-123), for system admins only.
//   saveCourse({ id?, revision, title, description, public, items: [{ lessonId, practice: [lessonId] }] })
// Saves the whole course: a new one when there is no id. Refused if the course was saved (in the
// editor or by loading its course file) since the editor opened it: its revision has moved on.
// Classes that already have the course get the added lessons, in the new order, as when loading
// a course file (REQ-4.10, D-72); lessons taken out stay open to them.
export const saveCourse = onCallAgreed(async (request) => {
  await requireAdmin(request.auth)
  const data = request.data || {}
  const isNew = data.id == null
  if (!isNew && !validCourseId(data.id)) throw new HttpsError('invalid-argument', 'Missing course.')
  const named = [...new Set(namedLessons(data.items))].filter(validId)
  if (named.length > 400) throw new HttpsError('invalid-argument', 'Too many lessons.')
  const snaps = named.length ? await db.getAll(...named.map((l) => db.doc(`lessons/${l}`))) : []
  const lessons = Object.fromEntries(snaps.filter((d) => d.exists).map((d) => [d.id, d.data()]))
  const built = buildCourse(data, lessons)
  if (!built.ok) throw new HttpsError('invalid-argument', built.reason, { reason: built.reason, lessonId: built.lessonId ?? null })
  const creator = isNew ? await personName(request.auth) : null

  let id = isNew ? newCourseId() : data.id
  for (let i = 0; isNew && i < 5 && (await db.doc(`courses/${id}`).get()).exists; i++) id = newCourseId()
  const ref = db.doc(`courses/${id}`)
  const saved = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (isNew && snap.exists) throw new HttpsError('already-exists', 'Try again.')
    if (!isNew && !snap.exists) throw new HttpsError('not-found', 'No such course.')
    const old = snap.exists ? snap.data() : {}
    if ((old.revision || 0) !== (Number(data.revision) || 0)) throw new HttpsError('failed-precondition', 'changedElsewhere', { reason: 'changedElsewhere' })
    const revision = (old.revision || 0) + 1
    tx.set(ref, {
      ...built.course,
      creator: old.creator || creator || '',
      licence: old.licence || 'CC BY-SA 4.0',
      classIds: old.classIds || [],
      fileFingerprint: old.fileFingerprint || null,
      editedInApp: true,
      revision,
      editedBy: request.auth.uid,
      ...(isNew ? { createdAt: FieldValue.serverTimestamp() } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { revision, classIds: old.classIds || [] }
  })

  // Classes that have the course (D-72).
  let reached = 0
  for (const classId of saved.classIds) {
    if (!validId(classId)) continue
    const given = await db.collection(`classes/${classId}/assignments`).where('courseId', '==', id).get()
    const batch = db.batch()
    const added = new Set()
    let changes = 0
    for (const a of given.docs) {
      if (a.data().kind !== 'course') continue
      const had = a.data().lessonIds || []
      const next = assignmentLessons(built.course.lessonIds, had)
      if (!next) continue
      batch.update(a.ref, { lessonIds: next })
      changes++
      for (const l of built.course.lessonIds) if (!had.includes(l)) added.add(l)
    }
    for (const l of added) batch.update(db.doc(`lessons/${l}`), { classIds: FieldValue.arrayUnion(classId) })
    if (changes) {
      await batch.commit()
      reached++
    }
  }
  return { id, revision: saved.revision, classes: saved.classIds.length, reached }
})
