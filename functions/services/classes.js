// Classes, class codes and assignments (REQ-5.1 to 5.9, 5.18, 5.20, 5.21, 5.38, 9.5, 9.6, system-design 2.6).
// Nobody's browser writes these records; only these functions do, after checking who asks.

import { getAuth } from 'firebase-admin/auth'
import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { CLASS_COLORS, ELEMENT_COLORS, validElement, WAIT_MS, afterWrong, makeCode, normalizeCode, validateCode, waitLeft } from '../classcode.js'
import { weekKey } from '../codealerts.js'
import { classWork, db, onCallAgreed, personName, requireClassTeacher, requireTeacher, validId } from './common.js'

// Saves a new, unused code for the class; the old one stops working. Returns the new code.
async function saveNewCode(classId, oldCode) {
  for (let tries = 0; tries < 10; tries++) {
    const code = makeCode()
    const ok = await db.runTransaction(async (tx) => {
      const ref = db.doc(`classCodes/${code}`)
      if ((await tx.get(ref)).exists) return false
      tx.set(ref, { classId, createdAt: FieldValue.serverTimestamp() })
      if (oldCode) tx.delete(db.doc(`classCodes/${oldCode}`))
      tx.set(db.doc(`classes/${classId}`), { code, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
      return true
    })
    if (ok) return code
  }
  throw new HttpsError('internal', 'Could not make a code. Please try again.')
}

export const createClass = onCallAgreed(async (request) => {
  const me = await requireTeacher(request.auth)
  const name = typeof request.data?.name === 'string' ? request.data.name.trim().replace(/\s+/g, ' ') : ''
  if (!name || name.length > 80) throw new HttpsError('invalid-argument', 'class-name')
  const ref = db.collection('classes').doc()
  const count = (await db.collection('classes').count().get()).data().count
  const element = validElement(request.data?.element)
  const baseColor = CLASS_COLORS[count % CLASS_COLORS.length]
  await ref.set({
    name,
    teacherIds: [request.auth.uid],
    teacherNames: [await personName(request.auth)],
    // The class colour: its element's, or one of the fixed set in turn (REQ-5.37, D-57).
    color: element ? ELEMENT_COLORS[element] : baseColor,
    baseColor,
    element,
    courseIds: [],
    joiningOpen: true,
    // The school of the teacher who created it (D-69).
    schoolId: me.schoolId || null,
    createdAt: FieldValue.serverTimestamp(),
  })
  const code = await saveNewCode(ref.id, null)
  return { classId: ref.id, code }
})

// Results: joined | already | closed | checkCode | noClass | wait (with minutes).
export const joinClass = onCallAgreed(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const uid = request.auth.uid
  const attemptsRef = db.doc(`joinAttempts/${uid}`)
  const now = Date.now()
  const attempts = (await attemptsRef.get()).data()
  const left = waitLeft(attempts, now)
  if (left) return { result: 'wait', minutes: Math.ceil(left / 60000) }

  const wrong = async (result) => {
    const after = afterWrong(attempts, now)
    await attemptsRef.set({ ...after.state, lastWrongAt: FieldValue.serverTimestamp() })
    // Guessing alerts (REQ-10.7, D-103): every wrong code counts for this week (a number only), and
    // a person who must now wait is noted for the next morning's email to the system admins.
    try {
      await db.doc(`codeStats/week-${weekKey(now)}`).set({ wrong: FieldValue.increment(1) }, { merge: true })
      if (after.mustWait) {
        await db.collection('codeAlerts').add({ uid, name: await personName(request.auth), email: request.auth.token.email || '', at: now, createdAt: FieldValue.serverTimestamp() })
      }
    } catch (e) {
      console.error('codeAlerts', e)
    }
    return after.mustWait ? { result: 'wait', minutes: Math.ceil(WAIT_MS / 60000) } : { result }
  }

  const code = normalizeCode(request.data?.code)
  if (validateCode(code) !== 'ok') return wrong('checkCode')
  const codeSnap = await db.doc(`classCodes/${code}`).get()
  if (!codeSnap.exists) return wrong('noClass')
  const classId = codeSnap.data().classId
  const classRef = db.doc(`classes/${classId}`)
  const cls = await classRef.get()
  if (!cls.exists) return wrong('noClass')
  // A right code: the count of wrong codes starts again.
  if (attempts) await attemptsRef.delete()
  const className = cls.data().name
  if (cls.data().joiningOpen === false) return { result: 'closed', className }

  const membershipRef = db.doc(`memberships/${uid}`)
  const membership = await membershipRef.get()
  if ((membership.exists ? membership.data().classIds || [] : []).includes(classId)) return { result: 'already', classId, className }
  const batch = db.batch()
  batch.set(membershipRef, { classIds: FieldValue.arrayUnion(classId) }, { merge: true })
  batch.set(
    classRef.collection('students').doc(uid),
    { name: await personName(request.auth), email: request.auth.token.email || '', joinedAt: FieldValue.serverTimestamp(), removed: FieldValue.delete(), removedAt: FieldValue.delete() },
    { merge: true },
  )
  await batch.commit()
  return { result: 'joined', classId, className }
})

export const newClassCode = onCallAgreed(async (request) => {
  const { data } = await requireClassTeacher(request.auth, request.data?.classId)
  const code = await saveNewCode(request.data.classId, data.code || null)
  return { code }
})

export const setJoining = onCallAgreed(async (request) => {
  const { ref } = await requireClassTeacher(request.auth, request.data?.classId)
  const open = request.data?.open === true
  await ref.update({ joiningOpen: open, updatedAt: FieldValue.serverTimestamp() })
  return { joiningOpen: open }
})

// The number of answers sent back for corrections, in one course, at which the dashboard warns
// (REQ-5.34, D-75). Default 10.
export const setSentBackLimit = onCallAgreed(async (request) => {
  const { ref } = await requireClassTeacher(request.auth, request.data?.classId)
  const limit = request.data?.limit
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new HttpsError('invalid-argument', 'A number from 1 to 100.')
  await ref.update({ sentBackWarnAt: limit, updatedAt: FieldValue.serverTimestamp() })
  return { limit }
})

// The number of times away in one lesson above which the student is "away a lot" (REQ-5.33, D-73).
// Default 5.
export const setAwayLimit = onCallAgreed(async (request) => {
  const { ref } = await requireClassTeacher(request.auth, request.data?.classId)
  const limit = request.data?.limit
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new HttpsError('invalid-argument', 'A number from 1 to 100.')
  await ref.update({ awayWarnAt: limit, updatedAt: FieldValue.serverTimestamp() })
  return { limit }
})

// The class language (REQ-9.5, D-76): Hebrew, Arabic, English or none, and whether students must
// use it inside the class.
export const setClassLanguage = onCallAgreed(async (request) => {
  const { ref } = await requireClassTeacher(request.auth, request.data?.classId)
  const { language, required } = request.data || {}
  if (language !== null && !['he', 'ar', 'en'].includes(language)) throw new HttpsError('invalid-argument', 'he, ar, en or none.')
  await ref.update({ language: language ? { code: language, required: required !== false } : FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() })
  return { language: language || null }
})

// The class element (REQ-5.37): fire, earth, air, water, or none. The class colour follows it;
// with none, the class gets back the colour it had before.
export const setClassElement = onCallAgreed(async (request) => {
  const { ref, data } = await requireClassTeacher(request.auth, request.data?.classId)
  const asked = request.data?.element
  const element = validElement(asked)
  if (asked !== null && asked !== undefined && !element) throw new HttpsError('invalid-argument', 'fire, earth, air, water or none.')
  const baseColor = data.baseColor || (data.element ? CLASS_COLORS[0] : data.color) || CLASS_COLORS[0]
  const color = element ? ELEMENT_COLORS[element] : baseColor
  await ref.update({ element, color, baseColor, updatedAt: FieldValue.serverTimestamp() })
  return { element, color }
})

// The student no longer sees the class; their work is kept for the teacher (REQ-5.4).
export const removeStudent = onCallAgreed(async (request) => {
  const { classId, studentId } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (typeof studentId !== 'string' || !studentId || studentId.includes('/')) throw new HttpsError('invalid-argument', 'Missing student.')
  const studentRef = ref.collection('students').doc(studentId)
  if (!(await studentRef.get()).exists) throw new HttpsError('not-found', 'Not in this class.')
  const batch = db.batch()
  batch.set(db.doc(`memberships/${studentId}`), { classIds: FieldValue.arrayRemove(classId) }, { merge: true })
  batch.update(studentRef, { removed: true, removedAt: FieldValue.serverTimestamp() })
  await batch.commit()
  return { ok: true }
})

// Gives a course, or one or more lessons, to the whole class or to chosen students (REQ-5.7).
// studentIds: null for the whole class (including students who join later), or a list.
export const assign = onCallAgreed(async (request) => {
  const { classId, courseId, lessonIds, studentIds, grades = 'usual', order = 'paired', due = null, afterDue = 'reduce', reduceBy = 10, redoCounts = false, minimumPerTopic = null, examStart = null, examEnd = null, examTimer = true, examLock = 'none', optional = null } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (!['usual', 'show', 'hide'].includes(grades)) throw new HttpsError('invalid-argument', 'Grades: usual, show or hide.')
  if (!['oneByOne', 'paired', 'any'].includes(order)) throw new HttpsError('invalid-argument', 'Order: oneByOne, paired or any.')
  if (due !== null && (!Number.isFinite(due) || due < 0)) throw new HttpsError('invalid-argument', 'Due date.')
  if ((examStart !== null || examEnd !== null) && !(Number.isFinite(examStart) && Number.isFinite(examEnd) && examEnd > examStart)) throw new HttpsError('invalid-argument', 'Exam window: a start before the end.')
  if (!['none', 'class', 'all'].includes(examLock)) throw new HttpsError('invalid-argument', 'Exam lock: none, class or all.')
  if (!['reduce', 'lock'].includes(afterDue) || !Number.isInteger(reduceBy) || reduceBy < 0 || reduceBy > 100) throw new HttpsError('invalid-argument', 'After the due date: reduce (0 to 100 points) or lock.')
  const validId = (s) => typeof s === 'string' && s.length > 0 && !s.includes('/')
  let ids
  let course = null
  if (courseId != null) {
    if (!validId(courseId)) throw new HttpsError('invalid-argument', 'Missing course.')
    const c = await db.doc(`courses/${courseId}`).get()
    if (!c.exists) throw new HttpsError('not-found', 'No such course.')
    course = c
    ids = c.data().lessonIds || []
    // The course's lines the teacher made optional for this class (REQ-5.38, D-131): lesson IDs of
    // its top lines. Not given: the course's own optional lines.
    if (optional !== null) {
      const tops = (c.data().items || []).map((it) => it.lessonId)
      if (!Array.isArray(optional) || !optional.every((l) => tops.includes(l))) throw new HttpsError('invalid-argument', 'Optional lines: lines of the course.')
    }
  } else {
    if (!Array.isArray(lessonIds) || lessonIds.length === 0 || lessonIds.length > 50 || !lessonIds.every(validId)) {
      throw new HttpsError('invalid-argument', 'Choose a course or lessons.')
    }
    ids = [...new Set(lessonIds)]
    const snaps = await db.getAll(...ids.map((l) => db.doc(`lessons/${l}`)))
    if (snaps.some((s) => !s.exists)) throw new HttpsError('not-found', 'No such lesson.')
  }
  const everyone = studentIds == null
  let chosen = []
  if (!everyone) {
    if (!Array.isArray(studentIds) || studentIds.length === 0 || studentIds.length > 500 || !studentIds.every(validId)) {
      throw new HttpsError('invalid-argument', 'Choose students.')
    }
    chosen = [...new Set(studentIds)]
    const snaps = await db.getAll(...chosen.map((s) => ref.collection('students').doc(s)))
    if (snaps.some((s) => !s.exists || s.data().removed)) throw new HttpsError('invalid-argument', 'A chosen student is not in the class.')
  }
  const assignmentRef = ref.collection('assignments').doc()
  const batch = db.batch()
  batch.set(assignmentRef, {
    kind: course ? 'course' : 'lessons',
    courseId: course ? course.id : null,
    lessonIds: ids,
    everyone,
    studentIds: chosen,
    // Whether students see grades (REQ-5.22, D-59): usual (teaching hidden), show or hide.
    grades,
    // Course order (REQ-5.8) and due date with what happens after it (REQ-5.9, D-60).
    order,
    due,
    afterDue,
    reduceBy,
    extensions: {},
    // Whether the latest redo's grade replaces the old one (REQ-5.9, 6.5).
    redoCounts: redoCounts === true,
    // The minimum questions per topic, when the teacher changes the lesson's default (REQ-4.21, 5.9).
    minimumPerTopic: Number.isInteger(minimumPerTopic) && minimumPerTopic >= 0 && minimumPerTopic <= 20 ? minimumPerTopic : null,
    // Exams (REQ-5.23): the time window, the timer, and locking the rest during the window.
    examStart,
    examEnd,
    examTimer: examTimer !== false,
    examLock,
    // Optional lines of the course (REQ-5.38, D-131); null: as the course marks them.
    optional: course && Array.isArray(optional) ? [...new Set(optional)] : null,
    createdBy: request.auth.uid,
    createdAt: FieldValue.serverTimestamp(),
  })
  // Opening the lessons (and the course) to the class lets its students read them (system-design 4.3).
  if (course) batch.update(course.ref, { classIds: FieldValue.arrayUnion(classId) })
  for (const l of ids) batch.update(db.doc(`lessons/${l}`), { classIds: FieldValue.arrayUnion(classId) })
  await batch.commit()
  return { assignmentId: assignmentRef.id }
})

// Opens one lesson of a course given to the class early, for the whole class or chosen students
// (REQ-5.20). It is open whatever comes before it (D-55).
export const openEarly = onCallAgreed(async (request) => {
  const { classId, lessonId, studentIds } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (!validId(lessonId)) throw new HttpsError('invalid-argument', 'Missing lesson.')
  const work = await classWork(ref)
  if (!work.courses.some((c) => c.order.includes(lessonId)) && !work.assignments.some((a) => (a.lessonIds || []).includes(lessonId))) throw new HttpsError('invalid-argument', 'The lesson was not given to the class.')
  const everyone = studentIds == null
  let chosen = []
  if (!everyone) {
    if (!Array.isArray(studentIds) || !studentIds.length || studentIds.length > 500 || !studentIds.every(validId)) throw new HttpsError('invalid-argument', 'Choose students.')
    chosen = [...new Set(studentIds)]
    const snaps = await db.getAll(...chosen.map((s) => ref.collection('students').doc(s)))
    if (snaps.some((s) => !s.exists || s.data().removed)) throw new HttpsError('invalid-argument', 'A chosen student is not in the class.')
  }
  const opening = ref.collection('openings').doc()
  await opening.set({ lessonId, everyone, studentIds: chosen, createdBy: request.auth.uid, createdAt: FieldValue.serverTimestamp() })
  return { openingId: opening.id }
})

export const setLevel = onCallAgreed(async (request) => {
  const { classId, studentId, level } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (!validId(studentId) || ![1, 2, 3].includes(level)) throw new HttpsError('invalid-argument', 'Level 1 to 3.')
  if (!(await ref.collection('students').doc(studentId).get()).exists) throw new HttpsError('not-found', 'Not in this class.')
  await ref.collection('levels').doc(studentId).set({ level, setBy: request.auth.uid, setAt: FieldValue.serverTimestamp() })
  return { level }
})

// Changing a due date (REQ-5.9): for the whole class, or extended for one student.
export const setDue = onCallAgreed(async (request) => {
  const { classId, assignmentId, due, studentId } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (!validId(assignmentId) || (due !== null && (!Number.isFinite(due) || due < 0))) throw new HttpsError('invalid-argument', 'Due date.')
  const a = ref.collection('assignments').doc(assignmentId)
  if (!(await a.get()).exists) throw new HttpsError('not-found', 'No such assignment.')
  if (studentId != null) {
    if (!validId(studentId)) throw new HttpsError('invalid-argument', 'Missing student.')
    await a.update({ [`extensions.${studentId}`]: due === null ? FieldValue.delete() : due })
  } else {
    await a.update({ due })
  }
  return { ok: true }
})

// Archiving a course in a class, or bringing it back (REQ-5.21). Students see it under
// "Archived courses"; its lessons and grades stay.
export const archiveCourse = onCallAgreed(async (request) => {
  const { classId, courseId, archived } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (!validId(courseId) || typeof archived !== 'boolean') throw new HttpsError('invalid-argument', 'Missing course.')
  const snap = await ref.collection('assignments').where('courseId', '==', courseId).get()
  if (snap.empty) throw new HttpsError('not-found', 'The course was not given to this class.')
  const batch = db.batch()
  for (const d of snap.docs) batch.update(d.ref, { archived })
  await batch.commit()
  return { archived }
})

// A teacher makes a line of a course the class has optional, or required again (REQ-5.38, D-131),
// from the class's "Courses in the class" tab. For the whole class: every assignment of the course
// in the class. Students' work is kept. Returns the course's optional lines for the class.
export const setOptionalLine = onCallAgreed(async (request) => {
  const { classId, courseId, lessonId, optional } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (!validId(courseId) || !validId(lessonId) || typeof optional !== 'boolean') throw new HttpsError('invalid-argument', 'Missing course or line.')
  const course = await db.doc(`courses/${courseId}`).get()
  if (!course.exists) throw new HttpsError('not-found', 'No such course.')
  const items = course.data().items || []
  if (!items.some((it) => it.lessonId === lessonId)) throw new HttpsError('invalid-argument', 'Not a line of the course.')
  const own = items.filter((it) => it.optional).map((it) => it.lessonId)
  const snap = await ref.collection('assignments').where('courseId', '==', courseId).get()
  const given = snap.docs.filter((d) => d.data().kind === 'course')
  if (!given.length) throw new HttpsError('not-found', 'The course was not given to this class.')
  const batch = db.batch()
  const lines = new Set()
  for (const d of given) {
    const now = Array.isArray(d.data().optional) ? d.data().optional : own
    const next = optional ? [...new Set([...now, lessonId])] : now.filter((l) => l !== lessonId)
    batch.update(d.ref, { optional: next })
    for (const l of next) lines.add(l)
  }
  await batch.commit()
  return { optional: items.map((it) => it.lessonId).filter((l) => lines.has(l)) }
})

// A teacher changes a student's interface language (REQ-9.6); it applies the next time the student
// opens Evolora (the website reads the saved language when they sign in, REQ-9.4).
export const setStudentLanguage = onCallAgreed(async (request) => {
  const { classId, studentId, language } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (!validId(studentId) || !['he', 'ar', 'en'].includes(language)) throw new HttpsError('invalid-argument', 'Language: he, ar or en.')
  const s = await ref.collection('students').doc(studentId).get()
  if (!s.exists || s.data().removed) throw new HttpsError('not-found', 'Not in this class.')
  await db.doc(`users/${studentId}`).set({ language }, { merge: true })
  return { language }
})

// Co-teachers (REQ-5.5): a teacher of the class adds another teacher by email. The other teacher
// must be on the staff list and have signed in once. All teachers of a class can do the same things.
export const addTeacher = onCallAgreed(async (request) => {
  const { classId, email } = request.data || {}
  const { ref, data } = await requireClassTeacher(request.auth, classId)
  const key = typeof email === 'string' ? email.trim().toLowerCase() : ''
  if (!key || !key.includes('@')) throw new HttpsError('invalid-argument', 'email')
  const staff = await db.doc(`staff/${key}`).get()
  if (!staff.exists || !['teacher', 'admin'].includes(staff.data().role)) return { result: 'notTeacher' }
  // Only teachers of the same school can be added (Gil, D-69). The system admin assigns schools.
  const me = await requireTeacher(request.auth)
  if (!me.schoolId || me.schoolId !== staff.data().schoolId) return { result: 'otherSchool' }
  // Found by the sign-in account, not by the email saved in a profile: people can change that one
  // themselves, so a student could otherwise be added in a teacher's place (REQ-5.5, QA 2026-12-14).
  let account
  try {
    account = await getAuth().getUserByEmail(key)
  } catch (e) {
    if (e && e.code === 'auth/user-not-found') return { result: 'notSignedIn' }
    throw e
  }
  // Only an account whose address is proven (verified, or a Google sign-in): otherwise a student could
  // make an unverified password account with a teacher's address before the teacher first signs
  // in, and be added in their place (REQ-5.5, code review 2026-12-15).
  if (!account.emailVerified && !(account.providerData || []).some((p) => p.providerId === 'google.com')) return { result: 'notSignedIn' }
  const user = await db.doc(`users/${account.uid}`).get()
  if (!user.exists) return { result: 'notSignedIn' }
  if ((data.teacherIds || []).includes(user.id)) return { result: 'already' }
  await ref.update({
    teacherIds: FieldValue.arrayUnion(user.id),
    teacherNames: FieldValue.arrayUnion(user.data().name || staff.data().name || key),
    updatedAt: FieldValue.serverTimestamp(),
  })
  return { result: 'added', name: user.data().name || key }
})

// Removing a co-teacher from a class (REQ-5.5, D-62). A class always keeps at least one teacher.
export const removeTeacher = onCallAgreed(async (request) => {
  const { classId, teacherId } = request.data || {}
  const { ref, data } = await requireClassTeacher(request.auth, classId)
  const ids = data.teacherIds || []
  const names = data.teacherNames || []
  const i = ids.indexOf(teacherId)
  if (i < 0) throw new HttpsError('not-found', 'Not a teacher of this class.')
  if (ids.length <= 1) throw new HttpsError('failed-precondition', 'last-teacher')
  // Ids and names are kept in the same order.
  await ref.update({ teacherIds: ids.filter((_, k) => k !== i), teacherNames: names.filter((_, k) => k !== i), updatedAt: FieldValue.serverTimestamp() })
  return { ok: true, self: teacherId === request.auth.uid }
})
