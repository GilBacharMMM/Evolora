// Messages between a student and the teachers of a class (REQ-5.16, 6.16, 10.2, D-108).

import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { fullPlace } from '../lessonplace.js'
import { db, lessonForStudent, onCallAgreed, personName, requireClassTeacher, studentClasses, validId } from './common.js'

// While an exam locks all of Evolora (REQ-5.23), the student's messages are closed too.
async function requireNotLockedAll(uid) {
  const { classes } = await studentClasses(uid)
  if (classes.some((c) => c.lockedAll)) throw new HttpsError('failed-precondition', 'lockedByExam')
}

// Messages (REQ-5.16, 10.2): each student has one private conversation with the teachers of each
// class. All the class's teachers share it; nobody else can read it; students can't message each
// other. Stored in conversations/{classId}__{studentId}, with its messages under it.
const conversationId = (classId, studentId) => `${classId}__${studentId}`

// Who is writing: a teacher of the class (for a given student), or the student themself.
async function conversationSide(auth, classId, studentId) {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  if (!validId(classId)) throw new HttpsError('invalid-argument', 'Missing class.')
  const cls = await db.doc(`classes/${classId}`).get()
  if (!cls.exists) throw new HttpsError('not-found', 'No such class.')
  if ((cls.data().teacherIds || []).includes(auth.uid) && studentId) {
    await requireClassTeacher(auth, classId)
    if (!validId(studentId)) throw new HttpsError('invalid-argument', 'Missing student.')
    const s = await db.doc(`classes/${classId}/students/${studentId}`).get()
    if (!s.exists) throw new HttpsError('not-found', 'Not in this class.')
    return { from: 'teacher', studentId, studentName: s.data().name || '' }
  }
  const m = await db.doc(`memberships/${auth.uid}`).get()
  if (!(m.exists && (m.data().classIds || []).includes(classId))) throw new HttpsError('permission-denied', 'Not your class.')
  return { from: 'student', studentId: auth.uid, studentName: await personName(auth) }
}

export const sendMessage = onCallAgreed(async (request) => {
  const { classId, studentId, text } = request.data || {}
  const body = typeof text === 'string' ? text.trim().slice(0, 5000) : ''
  if (!body) throw new HttpsError('invalid-argument', 'Write a message.')
  const side = await conversationSide(request.auth, classId, studentId)
  if (side.from === 'student') await requireNotLockedAll(request.auth.uid)
  await postMessage(request.auth, classId, side, body, null)
  return { ok: true }
})

// A student's question about a marked part of a lesson (REQ-6.16, D-108): teaching and practice
// lessons only, to the teachers of a class that gave the student the lesson. It becomes a message
// in their conversation, with the lesson's name, the marked words and where they are.
export const askTeacher = onCallAgreed(async (request) => {
  const { lessonId, classId, place, quote, text } = request.data || {}
  const body = typeof text === 'string' ? text.trim().slice(0, 3000) : ''
  const marked = typeof quote === 'string' ? quote.replace(/\s+/g, ' ').trim().slice(0, 1000) : ''
  if (!body || !marked) throw new HttpsError('invalid-argument', 'Write a question.')
  const { lesson, classIds, v, hidden } = await lessonForStudent(request.auth, lessonId)
  if (!classIds.length) throw new HttpsError('permission-denied', 'Only students ask about a lesson given to them.')
  if (lesson.type === 'exam') throw new HttpsError('failed-precondition', 'No questions in exams.')
  const to = classId ?? (classIds.length === 1 ? classIds[0] : null)
  if (!to) throw new HttpsError('invalid-argument', 'Choose a class.')
  if (!classIds.includes(to)) throw new HttpsError('permission-denied', 'This class did not give you the lesson.')
  const side = await conversationSide(request.auth, to, null)
  if (side.from !== 'student') throw new HttpsError('permission-denied', 'Only students ask.')
  const studentPlace = /^\d+-\d+$/.test(String(place || '')) ? String(place) : null
  const about = { lessonId, lessonTitle: lesson.title || '', quote: marked, place: fullPlace(v, new Set(hidden), studentPlace), studentPlace }
  await postMessage(request.auth, to, side, body, about)
  return { ok: true, classId: to }
})

// Adds a message to a conversation and marks it unread for the other side.
async function postMessage(auth, classId, side, body, about) {
  const ref = db.doc(`conversations/${conversationId(classId, side.studentId)}`)
  const batch = db.batch()
  batch.set(ref.collection('messages').doc(), { from: side.from, byUid: auth.uid, byName: await personName(auth), text: body, ...(about ? { about } : {}), at: FieldValue.serverTimestamp() })
  batch.set(
    ref,
    {
      classId,
      uid: side.studentId,
      studentName: side.studentName,
      lastAt: FieldValue.serverTimestamp(),
      lastFrom: side.from,
      unreadByStudent: side.from === 'teacher',
      unreadByTeacher: side.from === 'student',
    },
    { merge: true },
  )
  await batch.commit()
}

// Opening the conversation marks the other side's messages as read.
export const markRead = onCallAgreed(async (request) => {
  const { classId, studentId } = request.data || {}
  const side = await conversationSide(request.auth, classId, studentId)
  const ref = db.doc(`conversations/${conversationId(classId, side.studentId)}`)
  if ((await ref.get()).exists) await ref.update(side.from === 'teacher' ? { unreadByTeacher: false } : { unreadByStudent: false })
  return { ok: true }
})
