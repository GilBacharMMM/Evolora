// Exams (REQ-4.26, 5.23, D-65, D-96, D-99, D-101, D-102).

import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { lessonGrade } from '../check.js'
import { EXAM_GRACE_MS, access, classStudents, db, examValue, examWindow, findQuestion, onCallAgreed, personName, progressId, removalsFor, requireClassTeacher, submitExam, validId, withSorting } from './common.js'

// An exam's questions for a student (REQ-4.26, D-96): only once the exam is open for them (opened
// early or inside its time window), or after they submitted it. The database rules don't let
// students read exam questions directly, so nobody can see them before the exam.
export const examVersion = onCallAgreed(async (request) => {
  const { lessonId } = request.data || {}
  if (!validId(lessonId)) throw new HttpsError('invalid-argument', 'Missing lesson.')
  const lessonRef = db.doc(`lessons/${lessonId}`)
  const lesson = (await lessonRef.get()).data()
  if (!lesson || lesson.type !== 'exam') throw new HttpsError('not-found', 'No such exam.')
  const classIds = await access(request.auth, lesson, lessonId)
  const p = (await db.doc(`progress/${progressId(request.auth.uid, lessonId)}`).get()).data()
  const teacher = !classIds.length
  if (!teacher && !p?.submitted && !(await examWindow(request.auth.uid, classIds, lessonId)).open) throw new HttpsError('failed-precondition', 'closed')
  const version = p?.version || lesson.currentVersion
  const v = await lessonRef.collection('versions').doc(String(version)).get()
  if (!v.exists) throw new HttpsError('not-found', 'No such version.')
  // Opening the exam starts it (D-99): its version is kept, and the teacher can no longer remove
  // questions (REQ-5.36), since the student has already seen them.
  if (!teacher && !p?.startedAt) {
    await db.doc(`progress/${progressId(request.auth.uid, lessonId)}`).set({ uid: request.auth.uid, lessonId, version, classIds, exam: true, startedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true })
  }
  return { version: await withSorting(v.data(), lessonId, version, request.auth.uid) }
})

export const examSave = onCallAgreed(async (request) => {
  const { lessonId, questionId, value } = request.data || {}
  if (!validId(lessonId) || !validId(questionId)) throw new HttpsError('invalid-argument', 'Missing details.')
  const lessonRef = db.doc(`lessons/${lessonId}`)
  const lesson = (await lessonRef.get()).data()
  if (!lesson || lesson.type !== 'exam') throw new HttpsError('not-found', 'No such exam.')
  const classIds = await access(request.auth, lesson, lessonId)
  const uid = request.auth.uid
  if (!(await examWindow(uid, classIds, lessonId)).open) throw new HttpsError('failed-precondition', 'closed')
  const removed = (await removalsFor(classIds, lessonId)).questions
  const ref = db.doc(`progress/${progressId(uid, lessonId)}`)
  // In a transaction with submitting, so an answer is never saved after the exam was graded (D-99).
  await db.runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data()
    if (p?.submitted) throw new HttpsError('failed-precondition', 'submitted')
    const version = p?.version || lesson.currentVersion
    const v = (await tx.get(lessonRef.collection('versions').doc(String(version)))).data()
    const found = findQuestion(v, questionId)
    const clean = found && examValue(found.q, value)
    if (clean === null || !found) throw new HttpsError('invalid-argument', 'invalid-answer')
    if (removed.has(questionId)) throw new HttpsError('failed-precondition', 'removed')
    tx.set(ref, { uid, lessonId, version, classIds, exam: true, examAnswers: { [questionId]: clean }, updatedAt: FieldValue.serverTimestamp(), ...(p?.startedAt ? {} : { startedAt: FieldValue.serverTimestamp() }) }, { merge: true })
  })
  return { ok: true }
})

export const examSubmit = onCallAgreed(async (request) => {
  const { lessonId } = request.data || {}
  if (!validId(lessonId)) throw new HttpsError('invalid-argument', 'Missing lesson.')
  const lesson = (await db.doc(`lessons/${lessonId}`).get()).data()
  if (!lesson || lesson.type !== 'exam') throw new HttpsError('not-found', 'No such exam.')
  const classIds = await access(request.auth, lesson, lessonId)
  const uid = request.auth.uid
  const p = (await db.doc(`progress/${progressId(uid, lessonId)}`).get()).data()
  // Only an exam the student started while it was open (D-99): opening or saving it marks the work
  // as an exam (`exam: true`), and both need the exam to be open.
  if (!p?.exam && !(await examWindow(uid, classIds, lessonId)).open) throw new HttpsError('failed-precondition', 'closed')
  // The answers on the screen are taken while the exam is open, and up to a minute after its end,
  // so a submit that leaves the computer as time runs out still counts them (D-99).
  const raw = request.data?.answers
  // The timer ran out on the student's screen, but the exam may still be open for them in another
  // class (REQ-5.23, D-102): then the answers are saved, and the screen gets the new end.
  if (request.data?.auto === true) {
    const w = await examWindow(uid, classIds, lessonId)
    if (w.open) {
      if (raw && typeof raw === 'object' && !Array.isArray(raw) && Object.keys(raw).length <= 300) await saveExamAnswers(uid, lessonId, lesson, classIds, raw)
      return { submitted: false, end: w.end }
    }
  }
  const late = await examWindow(uid, classIds, lessonId, Date.now() - EXAM_GRACE_MS)
  const finalAnswers = raw && typeof raw === 'object' && !Array.isArray(raw) && Object.keys(raw).length <= 300 && (late.open || (await examWindow(uid, classIds, lessonId)).open) ? raw : null
  await submitExam(uid, lessonId, lesson, classIds, await personName(request.auth), finalAnswers)
  return { submitted: true }
})

// Saves the answers on the student's screen while the exam stays open (D-102).
async function saveExamAnswers(uid, lessonId, lesson, classIds, answers) {
  const ref = db.doc(`progress/${progressId(uid, lessonId)}`)
  const removed = (await removalsFor(classIds, lessonId)).questions
  await db.runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data() || {}
    if (p.submitted) return
    const version = p.version || lesson.currentVersion
    const v = (await tx.get(db.doc(`lessons/${lessonId}/versions/${version}`))).data()
    const clean = {}
    for (const [id, value] of Object.entries(answers)) {
      const found = findQuestion(v, id)
      const c = found && !removed.has(id) ? examValue(found.q, value) : null
      if (c !== null && c !== undefined) clean[id] = c
    }
    if (Object.keys(clean).length) tx.set(ref, { examAnswers: clean, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
  })
}

export const releaseResults = onCallAgreed(async (request) => {
  const { classId, lessonId } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (!validId(lessonId)) throw new HttpsError('invalid-argument', 'Missing lesson.')
  const students = await classStudents(ref)
  const snaps = await db.getAll(...students.map((s) => db.doc(`examResults/${progressId(s.id, lessonId)}`)))
  const batch = db.batch()
  let n = 0
  for (const s of snaps) {
    if (!s.exists || !(s.data().classIds || []).includes(classId)) continue
    batch.update(s.ref, { released: true, releasedAt: FieldValue.serverTimestamp() })
    n++
  }
  if (n) await batch.commit()
  return { released: n }
})

export const allowRetake = onCallAgreed(async (request) => {
  const { classId, lessonId, studentId } = request.data || {}
  await requireClassTeacher(request.auth, classId)
  if (!validId(lessonId) || !validId(studentId)) throw new HttpsError('invalid-argument', 'Missing details.')
  const resultRef = db.doc(`examResults/${progressId(studentId, lessonId)}`)
  const r = await resultRef.get()
  if (!r.exists || !(r.data().classIds || []).includes(classId)) throw new HttpsError('not-found', 'No submitted exam.')
  const { previous = [], ...last } = r.data()
  const batch = db.batch()
  batch.set(resultRef, { uid: studentId, lessonId, classIds: last.classIds, previous: [...previous, last], finished: false, released: false, questions: {}, grade: lessonGrade({}) })
  // The retake starts again when the student opens it (D-99).
  batch.update(db.doc(`progress/${progressId(studentId, lessonId)}`), { submitted: false, finished: false, examAnswers: FieldValue.delete(), startedAt: FieldValue.delete(), retakeAt: Date.now(), updatedAt: FieldValue.serverTimestamp() })
  await batch.commit()
  return { ok: true }
})
