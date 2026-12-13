// Evolora checking service (system-design 5, D-17). Runs in Google Cloud, in Israel (me-west1).
// Students' browsers never hold a correct answer, hint or solution before they have earned it.
//
// Callable functions:
//   answer({ lessonId, questionId, value, checkAgain })   check one answer
//   openTip({ lessonId, questionId, tip })                note that a help tip was opened (REQ-6.15)
//   finishLesson({ lessonId })                            mark a lesson without questions finished (D-55)
//   and the class functions further down (REQ-5.1, 5.2, 5.4, 5.7)

import { initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https'
import { setGlobalOptions } from 'firebase-functions/v2'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { defineSecret } from 'firebase-functions/params'
import nodemailer from 'nodemailer'
import { getStorage } from 'firebase-admin/storage'
import { randomUUID } from 'node:crypto'
import { AUTO_KINDS, answerCheckAgain, answerMain, checkAgainLeft, commonRemovals, isFinished, judge, lessonFinished, lessonGrade, NO_REMOVALS, readRemovals, receives, sendBackForCorrections, teacherScore, topicMinimum, examBlanks, validBlanks, examSort, validSort, withSortStarts } from './check.js'
import { averageGrade, coursePosition, dueFor, gradesShown, withoutGrades,lateGrade, lessonCell, levelSuggestions, median, SUGGEST_FLAGS_WINDOW_MS, notMastered, sentBackLimit, sentBackTotals, studentStatus, toCsv, waitingAnswers } from './dashboard.js'
import { applyTimeReport, awayALot, awayLimit, timeSummary, validReport } from './time.js'
import { CLASS_COLORS, ELEMENT_COLORS, validElement, WAIT_MS, afterWrong, makeCode, normalizeCode, validateCode, waitLeft } from './classcode.js'
import { addDays, alertEmail, groupAlerts, israelDay, weekKey, weekRange, weeklyCheck } from './codealerts.js'
import { digestEmail, isDue, isLastEmailDay, readPrefs, stopPage, validPrefs } from './digest.js'
import { fullPlace } from './lessonplace.js'
import { assignmentLessons, buildCourse, namedLessons, newCourseId, optionalLineLessons, validCourseId } from './courses.js'
import { givenByName, isOptionalLevel, lessonLevelOf, level3DueFlags, notForLevel, optionalCell, orderWithout, questionLevel } from './levels.js'
import { applyLocks, classLessons, lessonAccess, neededIds, NO_PROGRESS, progressFromSummary } from './shared/classwork.ts'

// "public" lets the website reach the service; every call still checks who is signed in.
setGlobalOptions({ region: 'me-west1', maxInstances: 10, invoker: 'public' })
initializeApp()
const db = getFirestore()

const progressId = (uid, lessonId) => `${uid}__${lessonId}`

// Terms of use (REQ-10.8, D-75, D-76): every request is refused until the person has agreed to the
// current version, except agreeing itself. When no terms are loaded, nobody is asked.
let termsCache = { at: 0, version: null }
async function currentTermsVersion() {
  if (Date.now() - termsCache.at < 60 * 1000) return termsCache.version
  const snap = await db.doc('terms/current').get()
  termsCache = { at: Date.now(), version: snap.exists ? snap.data().version : null }
  return termsCache.version
}
async function requireTerms(auth) {
  if (!auth) return
  const version = await currentTermsVersion()
  if (!version) return
  const user = await db.doc(`users/${auth.uid}`).get()
  if (user.data()?.termsAccepted?.version !== version) throw new HttpsError('failed-precondition', 'terms')
}
function onCallAgreed(optionsOrFn, maybeFn) {
  const fn = maybeFn || optionsOrFn
  const wrapped = async (request) => {
    await requireTerms(request.auth)
    return fn(request)
  }
  return maybeFn ? onCall(optionsOrFn, wrapped) : onCall(wrapped)
}

// The student's level for a lesson (REQ-5.18, 6.10): their level in the classes the lesson is
// given to (the highest, if several); level 2 when the teacher hasn't set one. Teachers: all (3).
// The minimum questions per topic for this student (REQ-4.21, 5.9): the teacher's choice in the
// latest assignment that gives them the lesson and sets one; otherwise the lesson's default.
async function minimumFor(uid, classIds, lessonId, lesson) {
  let best = null
  for (const c of classIds) {
    const given = await db.collection(`classes/${c}/assignments`).where('lessonIds', 'array-contains', lessonId).get()
    for (const d of given.docs) {
      const a = d.data()
      if (!(a.everyone || (a.studentIds || []).includes(uid)) || !Number.isInteger(a.minimumPerTopic)) continue
      const at = a.createdAt?.toMillis?.() ?? 0
      if (!best || at > best.at) best = { at, value: a.minimumPerTopic }
    }
  }
  return best ? best.value : lesson.minimumPerTopic || 0
}

// Questions the teachers removed for the student's classes (REQ-5.36, D-92). Saved per class
// and lesson in classes/{classId}/removals/{lessonId}. With several classes, only what was
// removed in all of them.
async function removalsFor(classIds, lessonId) {
  if (!classIds?.length) return NO_REMOVALS
  const snaps = await db.getAll(...classIds.map((c) => db.doc(`classes/${c}/removals/${lessonId}`)))
  return commonRemovals(snaps.map((s) => (s.exists ? s.data() : {})))
}

// With a lesson: never below the lesson's own level (REQ-4.32), so a student given a harder lesson
// by name still gets its questions.
async function levelFor(uid, classIds, lessonId = null) {
  if (!classIds.length) return 3
  const snaps = await db.getAll(...classIds.map((c) => db.doc(`classes/${c}/levels/${uid}`)))
  const own = Math.max(...snaps.map((s) => (s.exists && [1, 2, 3].includes(s.data().level) ? s.data().level : 2)))
  return lessonId ? questionLevel(own, (await lessonLevels([lessonId]))[lessonId]) : own
}

// The levels of lessons (REQ-4.32, D-109): 2 or 3 for lessons that have one, 1 otherwise.
async function lessonLevels(lessonIds) {
  const ids = [...new Set(lessonIds)]
  if (!ids.length) return {}
  const snaps = await db.getAll(...ids.map((l) => db.doc(`lessonLevels/${l}`)))
  return Object.fromEntries(snaps.map((s, i) => [ids[i], lessonLevelOf(s.exists ? s.data() : null)]))
}

// May this person take this lesson? Teachers may take any lesson; students only lessons open to
// one of their classes (REQ-3.4). Returns the class IDs the lesson is open to for this student.
async function access(auth, lesson, lessonId) {
  return (await studentLesson(auth, lesson, lessonId)).classIds
}

// Everything the checks need about one person and one lesson, read once and side by side, so an
// answer is checked quickly (architecture review, item 4). The rules are the same as before:
// - classIds: the classes that give the lesson to this student: the whole class, or chosen students
//   including them (REQ-5.7, D-96), leaving out a class where the lesson is above the student's
//   level, unless given by name or already started (REQ-4.32, D-109). Teachers: [].
// - maxLevel: the questions the student gets (REQ-5.18, 6.10): their highest level in those
//   classes (2 when not set), never below the lesson's own level; teachers 3.
// - minimum: the teacher's minimum per topic in the latest assignment that gives them the lesson
//   and sets one, otherwise the lesson's default (REQ-4.21, 5.9).
// - removals: the questions removed in all of those classes (REQ-5.36, D-92).
// - progress: the student's work on the lesson (a snapshot), read with the rest.
async function studentLesson(auth, lesson, lessonId) {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const uid = auth.uid
  const membership = await db.doc(`memberships/${uid}`).get()
  const mine = membership.exists ? membership.data().classIds || [] : []
  const shared = (lesson.classIds || []).filter((c) => mine.includes(c))
  const progressRef = db.doc(`progress/${progressId(uid, lessonId)}`)
  const [assignmentSnaps, levelSnap, progress, classLevelSnaps, removalSnaps] = await Promise.all([
    Promise.all(shared.map((c) => db.collection(`classes/${c}/assignments`).where('lessonIds', 'array-contains', lessonId).get())),
    shared.length ? db.doc(`lessonLevels/${lessonId}`).get() : null,
    progressRef.get(),
    shared.length ? db.getAll(...shared.map((c) => db.doc(`classes/${c}/levels/${uid}`))) : [],
    shared.length ? db.getAll(...shared.map((c) => db.doc(`classes/${c}/removals/${lessonId}`))) : [],
  ])
  const assignmentsOf = Object.fromEntries(shared.map((c, i) => [c, assignmentSnaps[i].docs.map((d) => ({ id: d.id, ...d.data() }))]))
  const levelOf = Object.fromEntries(
    shared.map((c, i) => {
      const s = classLevelSnaps[i]
      return [c, s.exists && [1, 2, 3].includes(s.data().level) ? s.data().level : 2]
    }),
  )
  const removalOf = Object.fromEntries(shared.map((c, i) => [c, removalSnaps[i].exists ? removalSnaps[i].data() : {}]))
  const lessonLevel = lessonLevelOf(levelSnap?.exists ? levelSnap.data() : null)
  const started = progress.exists
  const given = shared.filter((c) => assignmentsOf[c].some((a) => a.everyone || (a.studentIds || []).includes(uid)))
  const kept = lessonLevel === 1 ? given : given.filter((c) => !notForLevel({ lessonLevel, studentLevel: levelOf[c], byName: givenByName(assignmentsOf[c], uid, lessonId), started }))
  if (kept.length) {
    let best = null
    for (const c of kept) {
      for (const a of assignmentsOf[c]) {
        if (!(a.everyone || (a.studentIds || []).includes(uid)) || !Number.isInteger(a.minimumPerTopic)) continue
        const at = a.createdAt?.toMillis?.() ?? 0
        if (!best || at > best.at) best = { at, value: a.minimumPerTopic }
      }
    }
    return {
      classIds: kept,
      assignmentsOf,
      maxLevel: questionLevel(Math.max(...kept.map((c) => levelOf[c])), lessonLevel),
      minimum: best ? best.value : lesson.minimumPerTopic || 0,
      removals: commonRemovals(kept.map((c) => removalOf[c])),
      progress,
      progressRef,
    }
  }
  const email = auth.token.email
  if (email && auth.token.email_verified) {
    const staff = await db.doc(`staff/${email.toLowerCase()}`).get()
    if (staff.exists && ['teacher', 'admin'].includes(staff.data().role)) {
      return { classIds: [], assignmentsOf: {}, maxLevel: 3, minimum: lesson.minimumPerTopic || 0, removals: NO_REMOVALS, progress, progressRef }
    }
  }
  throw new HttpsError('permission-denied', 'This lesson is not open to you.')
}

// Lesson versions never change once loaded (REQ-4.7, D-6), so each copy of the service keeps the
// ones it has read for a while instead of reading them for every answer. The key includes the
// lesson's last loading time, so a lesson pulled out and loaded again is never mixed up.
const VERSION_CACHE_MS = 10 * 60 * 1000
const versionCache = new Map()
async function lessonVersion(lessonId, lesson, version) {
  const key = `${lessonId}|${version}|${lesson.updatedAt?.toMillis?.() ?? ''}`
  const hit = versionCache.get(key)
  if (hit && Date.now() - hit.at < VERSION_CACHE_MS) return hit.value
  const vRef = db.doc(`lessons/${lessonId}/versions/${version}`)
  const [v, s] = await Promise.all([vRef.get(), vRef.collection('secret').doc('answers').get()])
  const value = { v: v.exists ? v.data() : null, secret: s.exists ? s.data() : null }
  if (value.v && value.secret) {
    if (versionCache.size >= 200) versionCache.delete(versionCache.keys().next().value)
    versionCache.set(key, { at: Date.now(), value })
  }
  return value
}

function findQuestion(version, questionId) {
  for (const topic of version.topics) {
    for (const block of topic.blocks) {
      if (block.type === 'question' && block.id === questionId) return { q: block, topic }
    }
  }
  return null
}

// The last question that is checked automatically in a topic, used to tell whether a student
// ran out of extra practice questions without reaching the minimum (REQ-4.21).
function lastAutoQuestionId(topic, maxLevel = 3, removals = NO_REMOVALS) {
  const auto = topic.blocks.filter((b) => b.type === 'question' && AUTO_KINDS.includes(b.kind) && receives(b, maxLevel) && !removals.questions.has(b.id))
  return auto.length ? auto[auto.length - 1].id : null
}

export const answer = onCallAgreed({ enforceAppCheck: false }, async (request) => {
  const { lessonId, questionId, value, checkAgain } = request.data || {}
  if (typeof lessonId !== 'string' || typeof questionId !== 'string') throw new HttpsError('invalid-argument', 'Missing lesson or question.')
  // The website gives every check its own id and sends the same id again when it retries after a
  // lost reply, so a retry gets the first reply back instead of using another attempt (D-99).
  const requestId = typeof request.data?.requestId === 'string' && request.data.requestId.length <= 64 ? request.data.requestId : null
  const lessonRef = db.doc(`lessons/${lessonId}`)
  const lessonSnap = await lessonRef.get()
  if (!lessonSnap.exists) throw new HttpsError('not-found', 'No such lesson.')
  const lesson = lessonSnap.data()
  // What the student's pages show as open is read side by side with the rest (D-133).
  const pending = request.auth && lesson.type !== 'exam' ? studentClasses(request.auth.uid) : null
  pending?.catch(() => {})
  const { classIds, maxLevel, minimum: baseMinimum, removals, progressRef } = await studentLesson(request.auth, lesson, lessonId)
  const uid = request.auth.uid
  // Exams are answered with examSave and examSubmit (REQ-4.26).
  if (lesson.type === 'exam') throw new HttpsError('failed-precondition', 'exam')
  // A lesson the student's pages show as locked can't be answered (D-133).
  await requireOpen(uid, lessonId, lesson, classIds, pending)

  // A sent recording gets its private link (REQ-6.6, D-67).
  const { value: sentValue } = request.data
  const audioUrl = typeof sentValue === 'string' && sentValue.startsWith(`recordings/${uid}/${lessonId}/${questionId}/`) && !sentValue.includes('..') ? await recordingLink(sentValue) : null

  let flagToRaise = null
  const result = await db.runTransaction(async (tx) => {
    flagToRaise = null
    const pSnap = await tx.get(progressRef)
    const progress = pSnap.exists ? pSnap.data() : null
    // A student keeps the version they started (REQ-4.7, system-design 3.2).
    const version = progress?.version || lesson.currentVersion
    const { v: versionData, secret: secretData } = await lessonVersion(lessonId, lesson, version)
    if (!versionData || !secretData) throw new HttpsError('not-found', 'No such lesson version.')
    const found = findQuestion(versionData, questionId)
    if (!found) throw new HttpsError('not-found', 'No such question.')
    const { q, topic } = found
    // A recorded answer is a file the student uploaded to their own place in file storage (REQ-6.6).
    if (q.kind === 'audio' && !checkAgain && !(typeof value === 'string' && value.startsWith(`recordings/${uid}/${lessonId}/${questionId}/`) && !value.includes('..'))) throw new HttpsError('invalid-argument', 'invalid-answer')
    if (!receives(q, maxLevel)) throw new HttpsError('failed-precondition', 'Not one of your questions.')
    // A question the teacher removed for the class is not asked (REQ-5.36).
    if (removals.questions.has(questionId)) throw new HttpsError('failed-precondition', 'removed')
    const secret = secretData.questions[questionId] || {}
    const questions = progress?.questions || {}
    const before = questions[questionId]
    if (requestId && before?.lastRequest?.id === requestId) {
      return { reply: before.lastRequest.reply, state: before, topicCorrect: progress?.topics?.[topic.number]?.correct ?? 0 }
    }

    // Only check-again questions the teacher didn't remove are given (REQ-5.36); one already given stays answerable.
    const outcome = checkAgain
      ? answerCheckAgain(before, secret, value)
      : answerMain(before, q, { ...secret, checkAgain: checkAgainLeft(secret.checkAgain, removals, questionId) }, value, (bank) => bank[Math.floor(Math.random() * bank.length)])
    if (outcome.invalid) throw new HttpsError('invalid-argument', 'invalid-answer')
    if (outcome.reply.already) return { reply: outcome.reply, state: before }

    const topics = progress?.topics || {}
    const t = { correct: 0, flagged: false, ...(topics[topic.number] || {}) }
    if (outcome.countsCorrect) t.correct += 1
    if (outcome.flag) flagToRaise = { kind: outcome.flagKind || 'checkAgainWrong', questionId, topicNumber: topic.number, topicName: topic.name }

    const newState = outcome.state
    if (q.kind === 'audio' && audioUrl) newState.audioUrl = audioUrl
    // The time of every attempt, so time on the lesson can be worked out later (REQ-5.33, D-75).
    newState.answeredAt = [...(before?.answeredAt || []), Date.now()]
    if (requestId) newState.lastRequest = { id: requestId, reply: outcome.reply }
    const minimum = baseMinimum
    const thisTopicMinimum = topicMinimum(topic, minimum, removals)
    if (thisTopicMinimum && isFinished(newState) && lastAutoQuestionId(topic, maxLevel, removals) === questionId && t.correct < thisTopicMinimum && !t.flagged) {
      t.flagged = true
      flagToRaise = flagToRaise || { kind: 'minimumNotReached', questionId, topicNumber: topic.number, topicName: topic.name }
      if (outcome.flag) flagToRaise.alsoMinimum = true
    }

    const nextQuestions = { ...questions, [questionId]: newState }
    const grade = lessonGrade(nextQuestions, {}, removals.questions)
    const update = {
      uid,
      lessonId,
      version,
      classIds,
      questions: nextQuestions,
      topics: { ...topics, [topic.number]: t },
      grade,
      updatedAt: FieldValue.serverTimestamp(),
    }
    if (!progress) update.startedAt = FieldValue.serverTimestamp()
    // Finished when every question the student received is answered (D-55).
    const nextTopics = update.topics
    const redoing = progress?.redo?.active === true
    if ((!progress?.finished || redoing) && lessonFinished(versionData, nextQuestions, nextTopics, minimum, maxLevel, removals)) {
      update.finished = true
      // A redo is finished (REQ-6.5). The lesson keeps its first finishing time, which the due date
      // and lateness go by; the redo's own time is kept with the redo (D-99).
      if (redoing) update.redo = { ...progress.redo, active: false, finishedAt: Date.now() }
      if (!(redoing && progress?.finishedAt)) update.finishedAt = FieldValue.serverTimestamp()
      // Questions sent back for corrections are all answered again (REQ-5.14).
      if (progress?.sentBack && progress.sentBack.mode === 'corrections' && !progress.sentBack.done) update.sentBack = { ...progress.sentBack, done: true, doneAt: Date.now() }
    }
    tx.set(progressRef, update, { merge: true })
    return { reply: outcome.reply, state: newState, topicCorrect: t.correct }
  })

  // Red flags for the class's teachers (REQ-4.17, 4.21, 1.3).
  if (flagToRaise && classIds.length) {
    const user = await db.doc(`users/${uid}`).get()
    const batch = db.batch()
    for (const classId of classIds) {
      batch.set(db.collection('flags').doc(), {
        classId,
        uid,
        studentName: user.exists ? user.data().name || '' : '',
        lessonId,
        lessonTitle: lesson.title,
        ...flagToRaise,
        open: true,
        createdAt: FieldValue.serverTimestamp(),
      })
    }
    await batch.commit()
  }
  // The question's marks aren't sent with the reply (D-106): the student's page gets them from
  // myProgress, and only when the lesson's grades are shown to them.
  if (result.state && typeof result.state === 'object') {
    const { score, lastRequest, ...state } = result.state
    if (state.checkAgain && typeof state.checkAgain === 'object') {
      const { score: s2, ...ca } = state.checkAgain
      state.checkAgain = ca
    }
    return { ...result, state }
  }
  return result
})

export const openTip = onCallAgreed(async (request) => {
  const { lessonId, questionId, tip } = request.data || {}
  if (typeof lessonId !== 'string' || typeof questionId !== 'string' || !Number.isInteger(tip)) throw new HttpsError('invalid-argument', 'Missing details.')
  const lessonSnap = await db.doc(`lessons/${lessonId}`).get()
  if (!lessonSnap.exists) throw new HttpsError('not-found', 'No such lesson.')
  // Exams have no help tips, and only the exam services may start an exam's work (D-99).
  if (lessonSnap.data().type === 'exam') throw new HttpsError('failed-precondition', 'exam')
  await requireOpen(request.auth.uid, lessonId, lessonSnap.data(), await access(request.auth, lessonSnap.data(), lessonId))
  const ref = db.doc(`progress/${progressId(request.auth.uid, lessonId)}`)
  await ref.set(
    { uid: request.auth.uid, lessonId, tipsOpened: { [questionId]: FieldValue.increment(1) }, updatedAt: FieldValue.serverTimestamp() },
    { merge: true },
  )
  return { ok: true }
})

// A lesson without questions is finished when the student reaches its end (D-55).
// The lesson player asks for this; the service checks it again itself.
export const finishLesson = onCallAgreed(async (request) => {
  const { lessonId } = request.data || {}
  if (typeof lessonId !== 'string') throw new HttpsError('invalid-argument', 'Missing lesson.')
  const lessonRef = db.doc(`lessons/${lessonId}`)
  const lessonSnap = await lessonRef.get()
  if (!lessonSnap.exists) throw new HttpsError('not-found', 'No such lesson.')
  const lesson = lessonSnap.data()
  const { classIds, maxLevel, minimum, removals, progress: snap, progressRef: ref } = await studentLesson(request.auth, lesson, lessonId)
  await requireOpen(request.auth.uid, lessonId, lesson, classIds)
  const progress = snap.exists ? snap.data() : null
  if (progress?.finished) return { finished: true }
  const version = progress?.version || lesson.currentVersion
  const { v } = await lessonVersion(lessonId, lesson, version)
  if (!v || !lessonFinished(v, progress?.questions || {}, progress?.topics || {}, minimum, maxLevel, removals)) return { finished: false }
  const update = { uid: request.auth.uid, lessonId, version, classIds, finished: true, finishedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }
  if (!progress) update.startedAt = FieldValue.serverTimestamp()
  await ref.set(update, { merge: true })
  return { finished: true }
})

// ---------------------------------------------------------------------------------------------
// Classes, class codes and assignments (REQ-5.1, 5.2, 5.4, 5.7, system-design 2.6).
// Nobody's browser writes these records; only these functions do, after checking who asks.
//
//   createClass({ name, element })                          a teacher creates a class
//   setClassElement({ classId, element })                   the teacher picks the class element
//   joinClass({ code })                                     a student joins with a class code
//   newClassCode({ classId })                               the teacher makes a new code
//   setJoining({ classId, open })                           the teacher turns joining on or off
//   removeStudent({ classId, studentId })                   the teacher removes a student
//   assign({ classId, courseId | lessonIds, studentIds })   the teacher gives lessons or a course

async function requireTeacher(auth) {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const email = auth.token.email
  const staff = email && auth.token.email_verified ? await db.doc(`staff/${email.toLowerCase()}`).get() : null
  if (!staff?.exists || !['teacher', 'admin'].includes(staff.data().role)) throw new HttpsError('permission-denied', 'For teachers only.')
  return staff.data()
}

// The class, if this person is one of its teachers.
async function requireClassTeacher(auth, classId) {
  await requireTeacher(auth)
  if (typeof classId !== 'string' || !classId || classId.includes('/')) throw new HttpsError('invalid-argument', 'Missing class.')
  const ref = db.doc(`classes/${classId}`)
  const snap = await ref.get()
  if (!snap.exists || !(snap.data().teacherIds || []).includes(auth.uid)) throw new HttpsError('permission-denied', 'Not your class.')
  return { ref, data: snap.data() }
}

async function personName(auth) {
  const user = await db.doc(`users/${auth.uid}`).get()
  return (user.exists && user.data().name) || auth.token.name || auth.token.email || ''
}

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

// ---------------------------------------------------------------------------------------------
// Following and grading (stage 1, part 4: REQ-5.27, 5.10, 5.24, 5.19, 5.20, 5.12, 5.13, 5.11,
// system-design 2.7). Teachers read their class's work through these, after the same check.
//
//   teacherHome()                                                  counts and "To do" for all classes
//   classOverview({ classId })                                     dashboard, progress map, grade table, CSV
//   lessonResults({ classId, lessonId })                           each student's answers in one lesson
//   gradeAnswer({ classId, lessonId, studentId, questionId, score, comment })   grade an open answer
//   clearFlag({ flagId, note })                                    clear a red flag
//   openEarly({ classId, lessonId, studentIds })                   open a course lesson early
//   setLevel({ classId, studentId, level })                        change a student's level

const toMillis = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : null)
const validId = (s) => typeof s === 'string' && s.length > 0 && !s.includes('/')

// What the class was given, read once: courses (in course order, D-55), single lessons, openings.
async function classWork(classRef) {
  const [assignSnap, openSnap, excuseSnap] = await Promise.all([classRef.collection('assignments').get(), classRef.collection('openings').get(), classRef.collection('excuses').get()])
  const assignments = assignSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (toMillis(a.createdAt) || 0) - (toMillis(b.createdAt) || 0))
  const lessonIds = [...new Set(assignments.flatMap((a) => a.lessonIds || []))]
  const lessonSnaps = lessonIds.length ? await db.getAll(...lessonIds.map((l) => db.doc(`lessons/${l}`))) : []
  // Each lesson's level is for the teachers only (REQ-4.32).
  const levels = await lessonLevels(lessonIds)
  const lessons = Object.fromEntries(lessonSnaps.filter((s) => s.exists).map((s) => [s.id, { title: s.data().title, type: s.data().type, language: s.data().language, level: levels[s.id] }]))
  const courseIds = [...new Set(assignments.filter((a) => a.kind === 'course' && a.courseId).map((a) => a.courseId))]
  const courseSnaps = courseIds.length ? await db.getAll(...courseIds.map((c) => db.doc(`courses/${c}`))) : []
  // Lessons in a course's optional lines for this class (REQ-5.38, D-131): open from the start, not
  // required, never late, never in the average. A lesson optional in one course the class has is
  // optional for the class.
  const free = new Set()
  for (const a of assignments.filter((x) => x.kind === 'course')) {
    const snap = courseSnaps.find((s) => s.id === a.courseId && s.exists)
    if (snap) for (const l of optionalLineLessons(snap.data().items, a.optional)) free.add(l)
  }
  // Level 3 lessons are optional (REQ-4.32, D-120), with a red flag at the due date, unless in an
  // optional line; so are the lessons of optional lines.
  const level3 = (l) => isOptionalLevel(levels[l]) && !free.has(l)
  const optional = (l) => isOptionalLevel(levels[l]) || free.has(l)
  const courses = courseSnaps
    .filter((s) => s.exists)
    .map((s) => {
      const c = s.data()
      return {
        courseId: s.id,
        title: c.title,
        language: c.language,
        items: c.items,
        order: c.items.flatMap((it) => [it.lessonId, ...it.practice.map((p) => p.lessonId)]),
        // The lessons that count for a student's place in the course: summaries, teaching materials
        // and level 3 lessons are not required (REQ-4.36, 4.37, 4.32, D-120).
        required: c.items.flatMap((it) => [it.lessonId, ...it.practice.filter((p) => p.type !== 'summary' && p.type !== 'materials').map((p) => p.lessonId)]).filter((l) => !optional(l)),
        // Archived when every assignment of this course in the class is archived (REQ-5.21).
        archived: assignments.filter((a) => a.kind === 'course' && a.courseId === s.id).every((a) => a.archived === true),
      }
    })
  const openings = openSnap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))
  // The lessons each student was given: whole-class assignments, and those that name them.
  const givenTo = (uid) => {
    const mine = assignments.filter((a) => a.everyone || (a.studentIds || []).includes(uid))
    return {
      courseIds: [...new Set(mine.filter((a) => a.kind === 'course').map((a) => a.courseId))].filter((c) => courses.some((k) => k.courseId === c)),
      lessonIds: [...new Set(mine.flatMap((a) => a.lessonIds || []))].filter((l) => lessons[l]),
    }
  }
  // The lessons skipped for a student (REQ-4.32, D-109): above their level, not given to them by
  // name, not started. started(lessonId) says whether they have work on it.
  const skippedFor = (uid, studentLevel, started) =>
    new Set(givenTo(uid).lessonIds.filter((l) => notForLevel({ lessonLevel: levels[l] || 1, studentLevel, byName: givenByName(assignments, uid, l), started: started(l) })))
  // Students excused from a level 3 lesson (REQ-5.19, D-121), by "<uid>__<lessonId>".
  const excuses = Object.fromEntries(excuseSnap.docs.map((d) => [d.id, d.data()]))
  const excuseOf = (uid, l) => excuses[progressId(uid, l)] || null
  // The assignment that sets a lesson's due date for a student (D-60): the latest one given to them
  // that includes the lesson and has a due date; otherwise the latest one that includes it.
  const ruleFor = (uid, l) => {
    const mine = assignments.filter((a) => (a.everyone || (a.studentIds || []).includes(uid)) && (a.lessonIds || []).includes(l)).reverse()
    // An extension counts only for the student it was given to (D-60, D-101).
    return mine.find((a) => a.due || a.extensions?.[uid] != null) || mine[0]
  }
  return { assignments, courses, lessons, openings, givenTo, skippedFor, optional, level3, free, excuseOf, ruleFor }
}

async function classStudents(classRef) {
  const [list, levels] = await Promise.all([classRef.collection('students').get(), classRef.collection('levels').get()])
  const levelOf = Object.fromEntries(levels.docs.map((d) => [d.id, d.data().level]))
  return list.docs
    .map((d) => ({ id: d.id, name: d.data().name || '', email: d.data().email || '', removed: d.data().removed === true, level: levelOf[d.id] ?? 2 }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// Students' work, as the teacher sees it. For exams, the graded results (kept apart until they
// are released, REQ-4.26) are laid over the student's saved answers.
// With `linkClass`: work the student did for another class on a lesson this class gives them too
// counts for this class as well (Q-49, Gil): the class is added to the work's classes, so this
// class's teachers can see it, grade it and send it back like their own (D-100).
async function progressMap(pairs, examLessons = new Set(), linkClass = null) {
  if (!pairs.length) return {}
  const snaps = await db.getAll(...pairs.map(([uid, l]) => db.doc(`progress/${progressId(uid, l)}`)))
  const out = Object.fromEntries(snaps.filter((s) => s.exists).map((s) => [s.id, s.data()]))
  const batch = db.batch()
  let links = 0
  const link = (snap) => {
    if (!linkClass || !snap.exists || (snap.data().classIds || []).includes(linkClass)) return false
    batch.update(snap.ref, { classIds: FieldValue.arrayUnion(linkClass) })
    links++
    return true
  }
  for (const s of snaps) if (link(s)) out[s.id] = { ...out[s.id], classIds: [...(out[s.id].classIds || []), linkClass] }
  const examPairs = pairs.filter(([, l]) => examLessons.has(l))
  if (examPairs.length) {
    const results = await db.getAll(...examPairs.map(([uid, l]) => db.doc(`examResults/${progressId(uid, l)}`)))
    for (const r of results) {
      link(r)
      if (r.exists && r.data().finished && out[r.id]) out[r.id] = { ...out[r.id], ...r.data(), classIds: out[r.id].classIds, updatedAt: out[r.id].updatedAt }
    }
  }
  if (links) await batch.commit()
  return out
}

export const classOverview = onCallAgreed(async (request) => {
  const classId = request.data?.classId
  const { ref, data } = await requireClassTeacher(request.auth, classId)
  const [work, students] = await Promise.all([classWork(ref), classStudents(ref)])
  // Exams whose time window has ended are submitted for the students still working (REQ-5.23).
  await submitExpired(classId, work, students)
  const flagSnap = await db.collection('flags').where('classId', '==', classId).get()
  const current = students.filter((s) => !s.removed)
  // Removed students too: their page stays open to the teacher, with their work (REQ-5.4).
  const given = Object.fromEntries(students.map((s) => [s.id, work.givenTo(s.id)]))
  const exams = new Set(Object.keys(work.lessons).filter((l) => work.lessons[l].type === 'exam'))
  const progress = await progressMap(students.flatMap((s) => given[s.id].lessonIds.map((l) => [s.id, l])), exams, classId)
  const p = (uid, l) => progress[progressId(uid, l)]
  // Lessons a student doesn't get because of their level show as "not for this level" (REQ-4.32).
  const skipped = Object.fromEntries(students.map((s) => [s.id, work.skippedFor(s.id, s.level, (l) => !!p(s.id, l))]))
  const orderOf = (uid, c) => orderWithout(c.required, skipped[uid])
  // Time on each lesson (REQ-5.33).
  const timePairs = students.flatMap((s) => given[s.id].lessonIds.map((l) => progressId(s.id, l)))
  const timeSnaps = timePairs.length ? await db.getAll(...timePairs.map((id) => db.doc(`lessonTime/${id}`))) : []
  const lessonTimes = Object.fromEntries(timeSnaps.filter((x) => x.exists).map((x) => [x.id, x.data()]))
  const flags = flagSnap.docs
    .map((d) => {
      const f = d.data()
      return {
        id: d.id,
        uid: f.uid,
        studentName: f.studentName,
        lessonId: f.lessonId,
        lessonTitle: f.lessonTitle,
        questionId: f.questionId,
        topicName: f.topicName || null,
        kind: f.kind,
        awayCount: f.awayCount ?? null,
        reasons: f.reasons || null,
        alsoMinimum: !!f.alsoMinimum,
        open: f.open !== false,
        createdAt: toMillis(f.createdAt),
        clearedAt: toMillis(f.clearedAt),
        clearNote: f.clearNote || null,
        excused: f.excused || null,
      }
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  // Level 3 lessons not finished by their due date: a red flag for the teacher (D-120).
  flags.unshift(...(await raiseLevel3Flags(classId, work, current, given, skipped, p, flags)))

  // The middle of the class in each course (REQ-5.10): the median number of finished lessons.
  const middles = Object.fromEntries(
    work.courses.map((c) => {
      const counts = current.filter((s) => given[s.id].courseIds.includes(c.courseId)).map((s) => coursePosition(orderOf(s.id, c), (l) => p(s.id, l)).done)
      return [c.courseId, median(counts)]
    }),
  )

  const now = Date.now()
  const warnAt = sentBackLimit(data)
  const awayAt = awayLimit(data)
  const ruleFor = work.ruleFor
  const allRows = students.map((s) => {
    const mine = given[s.id]
    let pastDue = false
    const cells = Object.fromEntries(
      mine.lessonIds.map((l) => {
        if (skipped[s.id].has(l)) return [l, { kind: 'notForLevel', percent: null, started: false, waiting: 0, tips: 0, sentBackCount: 0, time: null, due: null, late: false }]
        const pr = p(s.id, l)
        // A summary, teaching materials or a level 3 lesson is never late (REQ-4.36, D-113, REQ-4.37, D-120).
        const optional = work.optional(l)
        const isSummary = ['summary', 'materials'].includes(work.lessons[l]?.type) || optional
        const rule = isSummary ? {} : ruleFor(s.id, l) || {}
        const due = isSummary ? null : dueFor(rule, s.id)
        const finishedAt = toMillis(pr?.finishedAt)
        // A level 3 lesson not finished: "not done" with no number, or "excused" (D-120, D-121).
        const plain = lessonCell(pr, work.lessons[l]?.type)
        const optCell = optional ? optionalCell(plain, work.excuseOf(s.id, l)) : plain
        // An optional line's grade never counts in the average (REQ-5.38, D-131).
        const base = work.free.has(l) ? { ...optCell, noAverage: true } : optCell
        if (due && !pr?.finished && now > due) pastDue = true
        const late = !!due && (finishedAt ? finishedAt > due : now > due)
        const cell = base.kind === 'grade' ? { ...base, percent: lateGrade(base.percent, rule, due, finishedAt) } : base
        return [l, { ...cell, due, late, finishedAt, started: !!pr, sentBack: pr?.sentBack && !pr.sentBack.done ? pr.sentBack.mode : null, sentBackCount: pr?.sentBackCount || 0, time: timeSummary(lessonTimes[progressId(s.id, l)], pr?.finished ? finishedAt : null), waiting: waitingAnswers(pr).length, tips: Object.values(pr?.tipsOpened || {}).reduce((a, b) => a + b, 0) }]
      }),
    )
    const positions = Object.fromEntries(mine.courseIds.map((c) => { const order = orderOf(s.id, work.courses.find((k) => k.courseId === c)); return [c, { ...coursePosition(order, (l) => p(s.id, l)), total: order.length }] }))
    const openFlags = flags.filter((f) => f.uid === s.id && f.open).length
    const sentBack = sentBackTotals(work.courses.filter((c) => mine.courseIds.includes(c.courseId)), (l) => cells[l]?.sentBackCount, warnAt)
    const active = (c) => !work.courses.find((k) => k.courseId === c)?.archived
    const { status, star } = studentStatus({ openFlags, pastDue, courses: mine.courseIds.filter(active).map((c) => ({ mine: positions[c].done, middle: middles[c] })) })
    const times = mine.lessonIds.map((l) => toMillis(p(s.id, l)?.updatedAt)).filter(Boolean)
    return {
      ...s,
      courseIds: mine.courseIds,
      lessonIds: mine.lessonIds,
      cells,
      positions,
      average: averageGrade(Object.values(cells)),
      openFlags,
      sentBackTotals: sentBack.totals,
      // Lessons in which the student was away more times than the class's number (REQ-5.33).
      awayLessons: mine.lessonIds.filter((l) => awayALot(cells[l]?.time, awayAt)),
      sentBackWarnings: sentBack.warnings,
      lastWorked: times.length ? Math.max(...times) : null,
      status,
      star,
    }
  })

  const rows = allRows.filter((r) => !r.removed)
  const removedRows = allRows.filter((r) => r.removed)

  // Level suggestions (REQ-5.18, D-98), shown on the dashboard until the teacher accepts or ignores them.
  const activeCourses = work.courses.filter((c) => !c.archived)
  const courseAverages = activeCourses.map((c) => {
    const counts = rows.filter((r) => r.courseIds.includes(c.courseId)).map((r) => r.positions[c.courseId].done)
    return { courseId: c.courseId, average: counts.length ? counts.reduce((a, b) => a + b, 0) / counts.length : null }
  })
  const flagsSince = now - SUGGEST_FLAGS_WINDOW_MS
  const suggestions = levelSuggestions(
    rows.map((r) => ({
      id: r.id,
      level: r.level,
      graded: Object.values(r.cells).filter((c) => c.kind === 'grade' && !c.noAverage).map((c) => ({ percent: c.percent, finishedAt: c.finishedAt })),
      done: Object.fromEntries(activeCourses.filter((c) => r.courseIds.includes(c.courseId)).map((c) => [c.courseId, r.positions[c.courseId].done])),
      flags: flags.filter((f) => f.uid === r.id && f.kind !== 'levelMixed' && (f.createdAt ?? now) >= flagsSince).length,
    })),
    courseAverages,
  )
  // The course's name goes with each pace reason, so the screens can write it.
  const courseTitle = Object.fromEntries(work.courses.map((c) => [c.courseId, c.title || c.courseId]))
  for (const sug of Object.values(suggestions)) for (const x of sug.reasons || sug.mixed) if (x.courseId) x.courseTitle = courseTitle[x.courseId]
  for (const r of rows) {
    const sug = suggestions[r.id]
    r.suggestion = sug?.level ?? null
    r.suggestionReasons = sug?.level ? sug.reasons : null
  }
  // Reasons that disagree: a red flag for the teacher instead of a suggestion, not while one is open
  // and not within 4 weeks of the last one (D-98).
  const mixedNew = rows.filter((r) => suggestions[r.id]?.mixed && !flags.some((f) => f.uid === r.id && f.kind === 'levelMixed' && (f.open || (f.createdAt ?? now) >= flagsSince)))
  if (mixedNew.length) {
    const batch = db.batch()
    for (const r of mixedNew) {
      const ref = db.collection('flags').doc()
      const reasons = suggestions[r.id].mixed
      batch.set(ref, { classId, uid: r.id, studentName: r.name || '', lessonId: null, lessonTitle: null, questionId: null, kind: 'levelMixed', reasons, open: true, createdAt: FieldValue.serverTimestamp() })
      flags.unshift({ id: ref.id, uid: r.id, studentName: r.name || '', lessonId: null, lessonTitle: null, questionId: null, topicName: null, kind: 'levelMixed', reasons, awayCount: null, alsoMinimum: false, open: true, createdAt: now, clearedAt: null, clearNote: null })
      r.openFlags += 1
      r.status = 'red'
    }
    await batch.commit()
  }

  // The grade table as a CSV file (REQ-5.11): a row per student, a column per lesson.
  const columns = [...work.courses.flatMap((c) => c.order), ...Object.keys(work.lessons)].filter((l, i, all) => all.indexOf(l) === i && work.lessons[l])
  const csv = toCsv([
    ['Student', 'Email', 'Average', ...columns.map((l) => work.lessons[l].title)],
    ...rows.map((r) => [
      r.name,
      r.email,
      r.average ?? '',
      ...columns.map((l) => {
        const c = r.cells[l]
        if (!c) return ''
        return c.kind === 'notForLevel' ? 'not for this level' : c.kind === 'notDone' ? 'not done (0)' : c.kind === 'pending' ? 'pending' : c.kind === 'doneNoGrade' || c.kind === 'summaryDone' ? 'done' : c.kind === 'summaryNotDone' || c.kind === 'optionalNotDone' ? 'not done' : c.kind === 'excused' ? 'excused' : c.percent
      }),
    ]),
  ])

  return {
    name: data.name,
    color: data.color || '#0E6B73',
    element: validElement(data.element),
    teacherNames: data.teacherNames || [],
    sentBackWarnAt: warnAt,
    awayWarnAt: awayAt,
    courses: work.courses.map((c) => ({ ...c, middle: middles[c.courseId] })),
    lessons: work.lessons,
    columns,
    openings: work.openings,
    students: rows,
    removedStudents: removedRows,
    flags,
    csv,
  }
})

export const teacherHome = onCallAgreed(async (request) => {
  await requireTeacher(request.auth)
  const classes = await db.collection('classes').where('teacherIds', 'array-contains', request.auth.uid).get()
  const out = []
  const todo = []
  for (const c of classes.docs) {
    const [flags, work, students] = await Promise.all([
      db.collection('flags').where('classId', '==', c.id).where('open', '==', true).get(),
      db.collection('progress').where('classIds', 'array-contains', c.id).get().then(async (p) => ({ docs: [...p.docs, ...(await db.collection('examResults').where('classIds', 'array-contains', c.id).get()).docs] })),
      classStudents(c.ref),
    ])
    const removed = new Set(students.filter((s) => s.removed).map((s) => s.id))
    const openFlags = flags.docs.filter((f) => !removed.has(f.data().uid))
    for (const f of openFlags) {
      const d = f.data()
      todo.push({ kind: 'flag', classId: c.id, className: c.data().name, flagId: f.id, studentId: d.uid, studentName: d.studentName, lessonTitle: d.lessonTitle, flagKind: d.kind, topicName: d.topicName || null, at: toMillis(d.createdAt) })
    }
    const waitingByLesson = {}
    let waiting = 0
    for (const w of work.docs) {
      const n = waitingAnswers(w.data()).length
      if (!n) continue
      waiting += n
      const l = w.data().lessonId
      waitingByLesson[l] = waitingByLesson[l] || { count: 0, at: 0 }
      waitingByLesson[l].count += n
      waitingByLesson[l].at = Math.max(waitingByLesson[l].at, toMillis(w.data().updatedAt) || 0)
    }
    const lessonIds = Object.keys(waitingByLesson)
    const titles = lessonIds.length ? await db.getAll(...lessonIds.map((l) => db.doc(`lessons/${l}`))) : []
    for (const s of titles) {
      todo.push({ kind: 'grade', classId: c.id, className: c.data().name, lessonId: s.id, lessonTitle: s.exists ? s.data().title : s.id, count: waitingByLesson[s.id].count, at: waitingByLesson[s.id].at })
    }
    // Unread messages from students (REQ-5.16, 5.27)
    const unread = (await db.collection('conversations').where('classId', '==', c.id).where('unreadByTeacher', '==', true).get()).docs.filter((d) => !removed.has(d.data().uid))
    for (const d of unread) todo.push({ kind: 'message', classId: c.id, className: c.data().name, studentId: d.data().uid, studentName: d.data().studentName, at: toMillis(d.data().lastAt) })
    out.push({ id: c.id, name: c.data().name, color: c.data().color || '#0E6B73', element: validElement(c.data().element), students: students.filter((s) => !s.removed).length, openFlags: openFlags.length, waiting, unread: unread.length })
  }
  todo.sort((a, b) => (a.at || 0) - (b.at || 0))
  return { classes: out, todo }
})

export const lessonResults = onCallAgreed(async (request) => {
  const { classId, lessonId } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (!validId(lessonId)) throw new HttpsError('invalid-argument', 'Missing lesson.')
  const lessonRef = db.doc(`lessons/${lessonId}`)
  const lessonSnap = await lessonRef.get()
  if (!lessonSnap.exists || !(lessonSnap.data().classIds || []).includes(classId)) throw new HttpsError('not-found', 'This lesson was not given to the class.')
  const lesson = lessonSnap.data()
  const [work, students] = await Promise.all([classWork(ref), classStudents(ref)])
  const withLesson = students.filter((s) => !s.removed && work.givenTo(s.id).lessonIds.includes(lessonId))
  const isExam = lesson.type === 'exam'
  if (isExam) await submitExpired(classId, work, students)
  const progress = await progressMap(withLesson.map((s) => [s.id, lessonId]), new Set(isExam ? [lessonId] : []), classId)
  // Students who don't get the lesson because of their level are listed apart (REQ-4.32).
  const notForLevelIds = new Set(withLesson.filter((s) => work.skippedFor(s.id, s.level, (l) => l === lessonId && !!progress[progressId(s.id, l)]).has(lessonId)).map((s) => s.id))
  // The questions of every version the students have, with the grading instructions (REQ-5.12).
  const versions = [...new Set([lesson.currentVersion, ...Object.values(progress).map((p) => p.version).filter(Boolean)])]
  const questions = []
  for (const v of versions) {
    const vRef = lessonRef.collection('versions').doc(String(v))
    const [vs, ss] = await Promise.all([vRef.get(), vRef.collection('secret').doc('answers').get()])
    if (!vs.exists) continue
    const secret = ss.exists ? ss.data().questions || {} : {}
    for (const topic of vs.data().topics) {
      for (const b of topic.blocks) {
        if (b.type !== 'question' || questions.some((q) => q.id === b.id)) continue
        questions.push({
          id: b.id,
          kind: b.kind,
          prompt: b.prompt,
          extra: !!b.extra,
          level: b.level ?? null,
          choices: b.choices || [],
          unit: b.unit || null,
          topic: topic.number,
          topicName: topic.name || null,
          gradingInstructions: secret[b.id]?.gradingInstructions || null,
          image: b.kind !== 'drag' && b.image ? b.image : null,
          ...(b.kind === 'match' ? { left: b.left || [], right: b.right || [] } : {}),
          ...(b.kind === 'sort' ? { items: b.items || [] } : {}),
        })
      }
    }
  }
  return {
    lessonId,
    title: lesson.title,
    language: lesson.language,
    type: lesson.type,
    isExam,
    questions,
    level: work.lessons[lessonId]?.level || 1,
    notForLevel: withLesson.filter((s) => notForLevelIds.has(s.id)).map((s) => ({ id: s.id, name: s.name, level: s.level })),
    students: withLesson.filter((s) => !notForLevelIds.has(s.id)).map((s) => {
      const pr = progress[progressId(s.id, lessonId)]
      const states = Object.fromEntries(
        Object.entries(pr?.questions || {}).map(([id, st]) => [
          id,
          { attempts: st.attempts || [], result: st.result, score: st.score, graded: !!st.graded, changedByTeacher: !!st.changedByTeacher, teacherComment: st.teacherComment || null, markup: st.markup || null, teacherAudio: st.teacherAudio || null, audioUrl: st.audioUrl || null, checkAgain: st.checkAgain ? { result: st.checkAgain.result } : null },
        ]),
      )
      return { id: s.id, name: s.name, cell: work.optional(lessonId) ? optionalCell(lessonCell(pr, lesson.type), work.excuseOf(s.id, lessonId)) : lessonCell(pr, lesson.type), states, submitted: !!pr?.submitted, released: !!pr?.released, sentBack: pr?.sentBack || null, earlier: Object.fromEntries(Object.entries(pr?.history || {}).map(([q, h]) => [q, h.length])),
        // The last answer before it was sent back for corrections, with the teacher's marks (D-77).
        previous: Object.fromEntries(
          Object.entries(pr?.history || {}).map(([q, h]) => {
            const last = h[h.length - 1] || {}
            return [q, { answer: last.attempts?.length ? String(last.attempts[last.attempts.length - 1]) : '', markup: last.markup || null, teacherComment: last.teacherComment || null, teacherAudio: last.teacherAudio || null, audioUrl: last.audioUrl || null, score: last.score ?? null }]
          }),
        ),
      }
    }),
  }
})

export const gradeAnswer = onCallAgreed(async (request) => {
  const { classId, lessonId, studentId, questionId, score, comment, markup, audioData } = request.data || {}
  await requireClassTeacher(request.auth, classId)
  if (![lessonId, studentId, questionId].every(validId)) throw new HttpsError('invalid-argument', 'Missing details.')
  // Exam answers are graded in the exam results (REQ-4.26).
  const isExam = (await db.doc(`lessons/${lessonId}`).get()).data()?.type === 'exam'
  const ref = db.doc(`${isExam ? 'examResults' : 'progress'}/${progressId(studentId, lessonId)}`)
  // A recorded comment (REQ-5.13, D-67) is saved first; '' removes the one saved before.
  const teacherAudio = typeof audioData === 'string' && audioData ? await saveComment(studentId, lessonId, questionId, audioData) : audioData === '' ? '' : undefined
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists || !(snap.data().classIds || []).includes(classId)) throw new HttpsError('not-found', 'No such answer in this class.')
    const p = snap.data()
    const outcome = teacherScore(p.questions?.[questionId], score, comment, markup)
    if (outcome.invalid) throw new HttpsError('invalid-argument', 'invalid-grade')
    if (teacherAudio) outcome.state.teacherAudio = teacherAudio
    else if (teacherAudio === '') delete outcome.state.teacherAudio
    outcome.state.gradedBy = request.auth.uid
    outcome.state.gradedAt = Date.now()
    const questions = { ...p.questions, [questionId]: outcome.state }
    const grade = lessonGrade(questions, {}, (await removalsFor(p.classIds || [], lessonId)).questions)
    tx.update(ref, { questions, grade, updatedAt: FieldValue.serverTimestamp() })
    return { state: outcome.state, grade }
  })
})

// With `excuse` ('open' or 'hide'), clearing the red flag of a level 3 lesson not finished by its
// due date also excuses the student from it (REQ-5.19, D-121): 'open' keeps the lesson open for
// them, 'hide' takes it off their pages (unless they started it).
export const clearFlag = onCallAgreed(async (request) => {
  const { flagId, note, excuse = null } = request.data || {}
  if (!validId(flagId)) throw new HttpsError('invalid-argument', 'Missing flag.')
  if (excuse !== null && excuse !== 'open' && excuse !== 'hide') throw new HttpsError('invalid-argument', 'Unknown excuse.')
  const ref = db.doc(`flags/${flagId}`)
  const snap = await ref.get()
  if (!snap.exists) throw new HttpsError('not-found', 'No such flag.')
  const f = snap.data()
  await requireClassTeacher(request.auth, f.classId)
  if (excuse && (f.kind !== 'level3Skipped' || f.open === false)) throw new HttpsError('failed-precondition', 'Only an open flag of a level 3 lesson can excuse the student.')
  const text = typeof note === 'string' ? note.trim().slice(0, 1000) : ''
  const batch = db.batch()
  batch.update(ref, { open: false, clearedAt: FieldValue.serverTimestamp(), clearedBy: request.auth.uid, clearNote: text || null, ...(excuse ? { excused: excuse } : {}) })
  if (excuse) batch.set(db.doc(`classes/${f.classId}/excuses/${progressId(f.uid, f.lessonId)}`), { uid: f.uid, lessonId: f.lessonId, hide: excuse === 'hide', flagId, by: request.auth.uid, at: FieldValue.serverTimestamp() })
  await batch.commit()
  return { ok: true }
})

// Takes back an excuse from a level 3 lesson (REQ-5.19, D-121): the lesson is "not done" again, and
// back on the student's pages if it was taken off. No new red flag is raised for it.
export const takeBackExcuse = onCallAgreed(async (request) => {
  const { classId, studentId, lessonId } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (!validId(studentId) || !validId(lessonId)) throw new HttpsError('invalid-argument', 'Missing details.')
  const excuseRef = ref.collection('excuses').doc(progressId(studentId, lessonId))
  if (!(await excuseRef.get()).exists) throw new HttpsError('not-found', 'The student was not excused from this lesson.')
  await excuseRef.delete()
  return { ok: true }
})

// Raises a red flag for each level 3 lesson a student hasn't finished by its due date (D-120), once
// per student and lesson. Each flag has a fixed name, so two dashboards opened at once raise it once.
// Returns the new flags, as the dashboard lists them.
async function raiseLevel3Flags(classId, work, students, given, skipped, progressOf, flags) {
  const now = Date.now()
  const candidates = students.flatMap((s) =>
    given[s.id].lessonIds
      .filter((l) => work.level3(l) && work.lessons[l]?.type !== 'exam')
      .map((l) => ({ uid: s.id, name: s.name, lessonId: l, due: dueFor(work.ruleFor(s.id, l) || {}, s.id), finished: !!progressOf(s.id, l)?.finished, skipped: skipped[s.id].has(l), excused: !!work.excuseOf(s.id, l) })),
  )
  const toRaise = level3DueFlags(candidates, (uid, l) => flags.some((f) => f.uid === uid && f.lessonId === l && f.kind === 'level3Skipped'), now)
  const raised = []
  for (const c of toRaise) {
    const id = `${classId}__level3__${progressId(c.uid, c.lessonId)}`
    const data = { classId, uid: c.uid, studentName: c.name || '', lessonId: c.lessonId, lessonTitle: work.lessons[c.lessonId]?.title || null, questionId: null, kind: 'level3Skipped', due: c.due, open: true, createdAt: FieldValue.serverTimestamp() }
    const created = await db.doc(`flags/${id}`).create(data).then(() => true).catch(() => false)
    if (created) raised.push({ id, uid: c.uid, studentName: data.studentName, lessonId: c.lessonId, lessonTitle: data.lessonTitle, questionId: null, topicName: null, kind: 'level3Skipped', awayCount: null, reasons: null, alsoMinimum: false, open: true, createdAt: now, clearedAt: null, clearNote: null, excused: null })
  }
  return raised
}

// Every hour: red flags for level 3 lessons not finished by their due date (D-120), so the teacher
// gets them even before opening the class's dashboard.
export const level3FlagsHourly = onSchedule({ schedule: '10 * * * *', timeZone: 'Asia/Jerusalem' }, async () => {
  for (const c of (await db.collection('classes').get()).docs) {
    const [work, students] = await Promise.all([classWork(c.ref), classStudents(c.ref)])
    if (!Object.keys(work.lessons).some((l) => work.level3(l))) continue
    const current = students.filter((s) => !s.removed)
    const given = Object.fromEntries(current.map((s) => [s.id, work.givenTo(s.id)]))
    const pairs = current.flatMap((s) => given[s.id].lessonIds.filter((l) => work.level3(l)).map((l) => progressId(s.id, l)))
    const snaps = pairs.length ? await db.getAll(...pairs.map((id) => db.doc(`progress/${id}`))) : []
    const progress = Object.fromEntries(snaps.filter((x) => x.exists).map((x) => [x.id, x.data()]))
    const p = (uid, l) => progress[progressId(uid, l)]
    const skipped = Object.fromEntries(current.map((s) => [s.id, work.skippedFor(s.id, s.level, (l) => !!p(s.id, l))]))
    const flags = (await db.collection('flags').where('classId', '==', c.id).where('kind', '==', 'level3Skipped').get()).docs.map((d) => ({ uid: d.data().uid, lessonId: d.data().lessonId, kind: 'level3Skipped' }))
    await raiseLevel3Flags(c.id, work, current, given, skipped, p, flags)
  }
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

// ---------------------------------------------------------------------------------------------
// Priority 2: sending back, teacher notes, the full student page (REQ-5.14, 5.25, 5.28, D-59).
//
//   sendBack({ classId, lessonId, studentId, mode, questionIds, note })   for review or corrections
//   readComments({ lessonId })                                          the student has read them
//   addNote({ classId, studentId, text })                               a private teacher note
//   studentDetails({ classId, studentId })                              not yet mastered, notes

export const sendBack = onCallAgreed(async (request) => {
  const { classId, lessonId, studentId, mode, questionIds, note, mustReturn = true } = request.data || {}
  await requireClassTeacher(request.auth, classId)
  if (![lessonId, studentId].every(validId) || !['review', 'corrections'].includes(mode)) throw new HttpsError('invalid-argument', 'Missing details.')
  const ids = mode === 'corrections' ? questionIds : []
  if (mode === 'corrections' && (!Array.isArray(ids) || !ids.length || !ids.every(validId))) throw new HttpsError('invalid-argument', 'Choose questions.')
  const ref = db.doc(`progress/${progressId(studentId, lessonId)}`)
  const text = typeof note === 'string' ? note.trim().slice(0, 5000) : ''
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists || !(snap.data().classIds || []).includes(classId)) throw new HttpsError('not-found', 'No work in this class.')
    const p = snap.data()
    // mustReturn (Gil, D-68): the student must go over it before going on in the course; otherwise
    // at their own time. Either way, a lesson they are in the middle of isn't stopped.
    const sentBackNow = { mode, questionIds: [], note: text || null, mustReturn: mustReturn !== false, by: request.auth.uid, at: Date.now(), done: false }
    if (mode === 'review') {
      if (!p.finished) throw new HttpsError('failed-precondition', 'not-finished')
      tx.update(ref, { sentBack: sentBackNow, updatedAt: FieldValue.serverTimestamp() })
      return { sent: [] }
    }
    const version = (await tx.get(db.doc(`lessons/${lessonId}/versions/${p.version}`))).data()
    const topicOf = (id) => version.topics.find((t) => t.blocks.some((b) => b.type === 'question' && b.id === id))?.number ?? null
    const r = sendBackForCorrections(p, ids, topicOf)
    if (!r.sent.length) throw new HttpsError('invalid-argument', 'None of these questions were answered.')
    sentBackNow.questionIds = r.sent
    tx.update(ref, {
      questions: r.questions,
      topics: r.topics,
      history: r.history,
      grade: lessonGrade(r.questions, {}, (await removalsFor(p.classIds || [], lessonId)).questions),
      finished: false,
      sentBack: sentBackNow,
      // Every sending back for corrections is counted (REQ-5.34, D-75).
      sentBackCount: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { sent: r.sent }
  })
})

// "I've read the comments" (REQ-5.14, D-59): the lesson sent back for review is gone over.
export const readComments = onCallAgreed(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const { lessonId } = request.data || {}
  if (!validId(lessonId)) throw new HttpsError('invalid-argument', 'Missing lesson.')
  const ref = db.doc(`progress/${progressId(request.auth.uid, lessonId)}`)
  const snap = await ref.get()
  const sb = snap.exists ? snap.data().sentBack : null
  if (!sb || sb.mode !== 'review' || sb.done) return { ok: true }
  await ref.update({ 'sentBack.done': true, 'sentBack.doneAt': Date.now(), updatedAt: FieldValue.serverTimestamp() })
  return { ok: true }
})

// Private notes about a student, seen only by the class's teachers (REQ-5.28).
export const addNote = onCallAgreed(async (request) => {
  const { classId, studentId, text } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  const body = typeof text === 'string' ? text.trim().slice(0, 5000) : ''
  if (!validId(studentId) || !body) throw new HttpsError('invalid-argument', 'Write a note.')
  if (!(await ref.collection('students').doc(studentId).get()).exists) throw new HttpsError('not-found', 'Not in this class.')
  const note = ref.collection('notes').doc()
  await note.set({ studentId, text: body, by: request.auth.uid, byName: await personName(request.auth), createdAt: FieldValue.serverTimestamp() })
  return { noteId: note.id }
})

// For the student page (REQ-5.28): the "not yet mastered" list (REQ-5.25) and the teacher notes.
export const studentDetails = onCallAgreed(async (request) => {
  const { classId, studentId } = request.data || {}
  const { ref } = await requireClassTeacher(request.auth, classId)
  if (!validId(studentId)) throw new HttpsError('invalid-argument', 'Missing student.')
  // Only students of this class, removed ones included (their page stays open, REQ-5.4) (D-96).
  if (!(await ref.collection('students').doc(studentId).get()).exists) throw new HttpsError('not-found', 'Not in this class.')
  const [work, notesSnap, flagSnap] = await Promise.all([
    classWork(ref),
    ref.collection('notes').where('studentId', '==', studentId).get(),
    db.collection('flags').where('classId', '==', classId).where('uid', '==', studentId).get(),
  ])
  const lessonIds = work.givenTo(studentId).lessonIds
  const progress = await progressMap(lessonIds.map((l) => [studentId, l]), new Set(), classId)
  const flags = flagSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
  const list = []
  for (const l of lessonIds) {
    const p = progress[progressId(studentId, l)]
    if (!p?.version) continue
    const v = (await db.doc(`lessons/${l}/versions/${p.version}`).get()).data()
    const questions = v.topics.flatMap((t) => t.blocks.filter((b) => b.type === 'question'))
    const number = Object.fromEntries(questions.map((q, i) => [q.id, i + 1]))
    for (const q of notMastered(questions, p.questions || {}, flags.filter((f) => f.lessonId === l))) {
      const flag = flags.find((f) => f.lessonId === l && f.questionId === q.id && f.open !== false)
      list.push({ lessonId: l, lessonTitle: work.lessons[l]?.title || l, questionId: q.id, number: number[q.id], prompt: q.prompt, flagId: flag ? flag.id : null })
    }
  }
  const notes = notesSnap.docs
    .map((d) => ({ id: d.id, text: d.data().text, byName: d.data().byName || '', createdAt: toMillis(d.data().createdAt) }))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  return { notMastered: list, notes }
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

// Which questions this student doesn't receive, because they are above the student's level
// (REQ-6.10). The lesson player leaves them out without saying so.
export const lessonView = onCallAgreed(async (request) => {
  const { lessonId } = request.data || {}
  const { lesson, classIds, version, v, hidden, minimum, minimumByTopic } = await lessonForStudent(request.auth, lessonId)
  // Students get the lesson itself from here, not from the database (D-99, D-106): only a lesson
  // given to them, without the questions they don't get and without any question's level, so they
  // can't read other students' lessons or work out their own level. Exams come from examVersion.
  const forStudent = classIds.length > 0 && lesson.type !== 'exam'
  // The classes whose teachers the student can ask about the lesson (REQ-6.16).
  const askClasses = forStudent
    ? (await Promise.all(classIds.map((c) => db.doc(`classes/${c}`).get()))).filter((s) => s.exists).map((s) => ({ id: s.id, name: s.data().name || '' }))
    : []
  return { hidden, minimum, minimumByTopic, ...(forStudent ? { version, lesson: await withSorting(studentVersion(v, new Set(hidden)), lessonId, version, request.auth.uid), askClasses } : {}) }
})

// The lesson as this person gets it: the classes that give it to them, its version, and the
// questions they don't receive (used by lessonView and askTeacher).
async function lessonForStudent(auth, lessonId) {
  if (!validId(lessonId)) throw new HttpsError('invalid-argument', 'Missing lesson.')
  const lessonRef = db.doc(`lessons/${lessonId}`)
  const lessonSnap = await lessonRef.get()
  if (!lessonSnap.exists) throw new HttpsError('not-found', 'No such lesson.')
  const lesson = lessonSnap.data()
  const pending = auth && lesson.type !== 'exam' ? studentClasses(auth.uid) : null
  pending?.catch(() => {})
  const { classIds, maxLevel, minimum, removals, progress: p } = await studentLesson(auth, lesson, lessonId)
  // A lesson the student's pages show as locked isn't sent (D-133).
  await requireOpen(auth.uid, lessonId, lesson, classIds, pending)
  const version = (p.exists && p.data().version) || lesson.currentVersion
  const { v } = await lessonVersion(lessonId, lesson, version)
  if (!v) throw new HttpsError('not-found', 'No such lesson version.')
  const answered = p.exists ? p.data().questions || {} : {}
  // Each topic's minimum for the class, lowered when the teacher removed questions (REQ-5.36).
  const minimumByTopic = Object.fromEntries(v.topics.map((t) => [t.number, topicMinimum(t, minimum, removals)]))
  // Levels don't apply in exams. A question already answered stays (a level lowered later applies
  // from the next question). Questions removed for the class are hidden, answered or not (REQ-5.36).
  const byLevel = (b) => maxLevel < 3 && lesson.type !== 'exam' && !receives(b, maxLevel) && !answered[b.id]
  const hidden = v.topics.flatMap((t) => t.blocks.filter((b) => b.type === 'question' && (byLevel(b) || removals.questions.has(b.id))).map((b) => b.id))
  return { lesson, classIds, version, v, hidden, minimum, minimumByTopic }
}

// A lesson version as a student may see it (D-106): questions they don't get are left out, and no
// block says its level.
function studentVersion(v, hidden) {
  return {
    ...v,
    topics: v.topics.map((t) => ({
      ...t,
      blocks: t.blocks.filter((b) => !(b.type === 'question' && hidden.has(b.id))).map(({ level, ...b }) => b),
    })),
  }
}

// Firestore times become plain milliseconds, so the website gets numbers.
function plain(x) {
  if (x && typeof x.toMillis === 'function') return x.toMillis()
  if (Array.isArray(x)) return x.map(plain)
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, plain(v)]))
  return x
}

// The assignments that give lessons to this student, in all their classes (REQ-5.7).
async function myAssignments(uid) {
  const m = await db.doc(`memberships/${uid}`).get()
  const out = []
  for (const c of m.exists ? m.data().classIds || [] : []) {
    for (const d of (await db.collection(`classes/${c}/assignments`).get()).docs) {
      const a = d.data()
      if (a.everyone || (a.studentIds || []).includes(uid)) out.push(a)
    }
  }
  return out
}

// Does the student see this lesson's grades? Yes when any assignment giving it to them shows them
// (REQ-5.22, D-59), as the student's pages have always worked it out.
const gradesVisible = (assignments, lessonId, type) => assignments.some((a) => (a.lessonIds || []).includes(lessonId) && gradesShown(a.grades, type))

// The student's own work on one lesson (D-106). Students no longer read it from the database, so
// the marks and grades of a lesson whose grades are hidden never reach their browser.
export const myProgress = onCallAgreed(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const { lessonId } = request.data || {}
  if (!validId(lessonId)) throw new HttpsError('invalid-argument', 'Missing lesson.')
  const uid = request.auth.uid
  const [p, l] = await Promise.all([db.doc(`progress/${progressId(uid, lessonId)}`).get(), db.doc(`lessons/${lessonId}`).get()])
  if (!p.exists) return { progress: null }
  const data = plain(p.data())
  for (const st of Object.values(data.questions || {})) if (st) delete st.lastRequest
  const visible = gradesVisible(await myAssignments(uid), lessonId, l.exists ? l.data().type : 'teaching')
  return { progress: visible ? data : withoutGrades(data), gradesShown: visible }
})

// What the student's pages need about many lessons at once (D-106): finished, started, sent back,
// and the grade only where the student may see it.
export const myWork = onCallAgreed(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const ids = [...new Set((request.data?.lessonIds || []).filter(validId))].slice(0, 300)
  const uid = request.auth.uid
  if (!ids.length) return { lessons: {} }
  const [progress, lessons, assignments] = await Promise.all([
    db.getAll(...ids.map((l) => db.doc(`progress/${progressId(uid, l)}`))),
    db.getAll(...ids.map((l) => db.doc(`lessons/${l}`))),
    myAssignments(uid),
  ])
  const out = {}
  ids.forEach((l, i) => {
    const d = progress[i].exists ? progress[i].data() : null
    if (!d) return (out[l] = { started: false, finished: false, finishedAt: null, grade: null, sentBack: null })
    const g = d.keptGrade || (d.redo?.active ? d.redos?.[d.redos.length - 1]?.grade : null) || d.grade
    const visible = gradesVisible(assignments, l, lessons[i].exists ? lessons[i].data().type : 'teaching')
    const sb = d.sentBack
    out[l] = {
      started: true,
      finished: d.finished === true,
      finishedAt: toMillis(d.finishedAt),
      grade: visible && g ? { percent: g.percent ?? null, pending: !!g.pending } : null,
      sentBack: sb ? { mode: sb.mode, done: !!sb.done, mustReturn: sb.mustReturn !== false } : null,
    }
  })
  return { lessons: out }
})

// The lessons skipped for the student, per class (REQ-4.32, D-109): above their level there, not
// given to them by name, not started; and those the teacher excused them from and took off their
// pages, unless started (D-121). Also the optional lessons they get (level 3, D-120), which open
// with the next lesson and are never late. Only lesson IDs, never a lesson's level or their own.
export const myLevelSkips = onCallAgreed(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const { skips, optional } = await studentClasses(request.auth.uid, { lessons: false })
  return { skips, optional }
})

// A student's classes as their pages show them (D-133): what each class gives them and the status
// of every lesson, worked out by the same shared rules the website uses (functions/shared/classwork.ts),
// so the checking service can refuse a lesson the student's pages show as locked. Also the lessons
// skipped for their level and the optional lessons they get, per class (as myLevelSkips).
// With { lessons: false }, stops after the skipped and optional lessons.
async function studentClasses(uid, { lessons: withLessons = true } = {}) {
  const m = await db.doc(`memberships/${uid}`).get()
  const classIds = m.exists ? m.data().classIds || [] : []
  const forMe = (a) => a.everyone || (a.studentIds || []).includes(uid)
  const read = await Promise.all(
    classIds.map(async (c) => {
      const [as, os, lv] = await Promise.all([db.collection(`classes/${c}/assignments`).get(), withLessons ? db.collection(`classes/${c}/openings`).get() : null, db.doc(`classes/${c}/levels/${uid}`).get()])
      const assignments = as.docs
        .map((d) => d.data())
        .filter(forMe)
        .map((a) => ({ ...a, createdAt: toMillis(a.createdAt) || 0 }))
        .sort((a, b) => a.createdAt - b.createdAt)
      const openings = os ? os.docs.map((d) => d.data()).filter(forMe) : []
      return { classId: c, assignments, openedEarly: new Set(openings.map((o) => o.lessonId)), studentLevel: lv.exists && [1, 2, 3].includes(lv.data().level) ? lv.data().level : 2 }
    }),
  )
  // The lessons skipped for the student, per class (REQ-4.32, D-109): above their level there, not
  // given to them by name, not started; and those the teacher excused them from and took off their
  // pages, unless started (D-121). Also the optional lessons they get (level 3, D-120).
  const levels = await lessonLevels(read.flatMap((r) => r.assignments.flatMap((a) => a.lessonIds || [])))
  const higherOf = (r) => [...new Set(r.assignments.flatMap((a) => a.lessonIds || []))].filter((l) => levels[l] > 1)
  const candidates = [...new Set(read.flatMap((r) => higherOf(r).filter((l) => (levels[l] > r.studentLevel && !givenByName(r.assignments, uid, l)) || isOptionalLevel(levels[l]))))]
  const startedSnaps = candidates.length ? await db.getAll(...candidates.map((l) => db.doc(`progress/${progressId(uid, l)}`))) : []
  const started = Object.fromEntries(startedSnaps.map((s, i) => [candidates[i], s.exists]))
  const skips = {}
  const optional = {}
  await Promise.all(
    read.map(async (r) => {
      const higher = higherOf(r)
      const list = higher.filter((l) => levels[l] > r.studentLevel && !givenByName(r.assignments, uid, l) && notForLevel({ lessonLevel: levels[l], studentLevel: r.studentLevel, byName: false, started: !!started[l] }))
      const mine = higher.filter((l) => isOptionalLevel(levels[l]) && !list.includes(l))
      if (mine.length) {
        const excuses = await db.getAll(...mine.map((l) => db.doc(`classes/${r.classId}/excuses/${progressId(uid, l)}`)))
        excuses.forEach((e, i) => e.exists && e.data().hide && !started[mine[i]] && list.push(mine[i]))
        const shown = mine.filter((l) => !list.includes(l))
        if (shown.length) optional[r.classId] = shown
      }
      if (list.length) skips[r.classId] = list
    }),
  )
  if (!withLessons) return { skips, optional }

  // Every course and single lesson the classes give, and the student's work on all of them.
  const courseIds = [...new Set(read.flatMap((r) => neededIds(r.assignments).courseIds))]
  const singleIds = [...new Set(read.flatMap((r) => neededIds(r.assignments).lessonIds))]
  const [courseSnaps, lessonSnaps] = await Promise.all([courseIds.length ? db.getAll(...courseIds.map((c) => db.doc(`courses/${c}`))) : [], singleIds.length ? db.getAll(...singleIds.map((l) => db.doc(`lessons/${l}`))) : []])
  const courses = Object.fromEntries(courseSnaps.filter((s) => s.exists).map((s) => [s.id, { id: s.id, ...s.data() }]))
  const lessons = Object.fromEntries(lessonSnaps.filter((s) => s.exists).map((s) => [s.id, { title: s.data().title, type: s.data().type, language: s.data().language }]))
  const all = [...new Set([...Object.values(courses).flatMap((c) => (c.items || []).flatMap((it) => [it.lessonId, ...(it.practice || []).map((p) => p.lessonId)])), ...Object.keys(lessons)])]
  const progressSnaps = all.length ? await db.getAll(...all.map((l) => db.doc(`progress/${progressId(uid, l)}`))) : []
  const progress = Object.fromEntries(
    progressSnaps.map((s, i) => {
      const d = s.exists ? s.data() : null
      // As the student's pages get it from myWork; the grade isn't needed to decide what is open.
      return [all[i], d ? progressFromSummary({ started: true, finished: d.finished === true, finishedAt: toMillis(d.finishedAt), grade: null, sentBack: d.sentBack ? { mode: d.sentBack.mode, done: !!d.sentBack.done, mustReturn: d.sentBack.mustReturn !== false } : null }) : NO_PROGRESS]
    }),
  )
  const now = Date.now()
  const classes = read.map((r) => ({
    id: r.classId,
    ...classLessons({ uid, now, assignments: r.assignments, openedEarly: r.openedEarly, courses, lessons, progressOf: (l) => progress[l] || NO_PROGRESS, skipped: new Set(skips[r.classId] || []), optional: new Set(optional[r.classId] || []) }),
  }))
  applyLocks(classes)
  return { skips, optional, classes, now }
}

// Refuses a lesson the student's pages show as locked (D-133): by the course order (REQ-5.8), a due
// date that locks (REQ-5.9), a lesson the teacher sent back to go over first (REQ-5.14, D-68), or an
// exam going on with a lock (REQ-5.23). Exams themselves are checked by the exam services. Teachers
// (no classes) are never refused.
// `pending`: studentClasses(uid) already started, so its reads go side by side with others.
async function requireOpen(uid, lessonId, lesson, classIds, pending = null) {
  if (!classIds.length || lesson.type === 'exam') return
  const { classes, now } = await (pending || studentClasses(uid))
  const a = lessonAccess(classes, lessonId, now)
  if (a.access !== 'locked') return
  throw new HttpsError('failed-precondition', a.lockedByExam ? 'lockedByExam' : a.lockedByDue ? 'lockedByDue' : a.lockedByNotes ? 'lockedByNotes' : 'locked')
}

// While an exam locks all of Evolora (REQ-5.23), the student's messages are closed too.
async function requireNotLockedAll(uid) {
  const { classes } = await studentClasses(uid)
  if (classes.some((c) => c.lockedAll)) throw new HttpsError('failed-precondition', 'lockedByExam')
}

// Trying a lesson as a teacher (REQ-5.32): answers are checked as for a student, but nothing is
// saved; the website keeps the state. With show: true, the correct answer and full solution.
export const tryAnswer = onCallAgreed(async (request) => {
  await requireTeacher(request.auth)
  const { lessonId, questionId, value, checkAgain, before, show } = request.data || {}
  if (!validId(lessonId) || !validId(questionId)) throw new HttpsError('invalid-argument', 'Missing lesson or question.')
  const lessonRef = db.doc(`lessons/${lessonId}`)
  const lesson = (await lessonRef.get()).data()
  if (!lesson) throw new HttpsError('not-found', 'No such lesson.')
  const vRef = lessonRef.collection('versions').doc(String(lesson.currentVersion))
  const [vSnap, sSnap] = await Promise.all([vRef.get(), vRef.collection('secret').doc('answers').get()])
  const found = findQuestion(vSnap.data(), questionId)
  if (!found) throw new HttpsError('not-found', 'No such question.')
  const secret = sSnap.data().questions[questionId] || {}
  if (show) {
    const correct = found.q.kind === 'number' ? { number: secret.answer } : found.q.kind === 'choice' ? { choices: secret.correct } : found.q.kind === 'drag' ? { cards: secret.correct } : found.q.kind === 'match' ? { pairs: secret.correct } : found.q.kind === 'sort' ? { order: secret.correct } : found.q.kind === 'blanks' ? { blanks: (secret.correct || []).map((c, i) => (found.q.blanksKind === 'typed' ? String(c).split('|')[0].trim() : found.q.blanksKind === 'choice' ? found.q.blanks[i].options.find((o) => o.id === c)?.text || '' : c)) } : null
    return { correct, solution: secret.solution || null, gradingInstructions: secret.gradingInstructions || null }
  }
  const state = before && typeof before === 'object' ? before : undefined
  const outcome = checkAgain ? answerCheckAgain(state, secret, value) : answerMain(state, found.q, secret, value, (bank) => bank[Math.floor(Math.random() * bank.length)])
  if (outcome.invalid) throw new HttpsError('invalid-argument', 'invalid-answer')
  return { reply: outcome.reply, state: outcome.state }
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
  const users = await db.collection('users').where('email', '==', key).limit(1).get()
  if (users.empty) {
    const any = await db.collection('users').get()
    const match = any.docs.find((d) => String(d.data().email || '').toLowerCase() === key)
    if (!match) return { result: 'notSignedIn' }
    users.docs.push(match)
  }
  const user = users.docs[0]
  if ((data.teacherIds || []).includes(user.id)) return { result: 'already' }
  await ref.update({
    teacherIds: FieldValue.arrayUnion(user.id),
    teacherNames: FieldValue.arrayUnion(user.data().name || staff.data().name || key),
    updatedAt: FieldValue.serverTimestamp(),
  })
  return { result: 'added', name: user.data().name || key }
})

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

// Redo a finished lesson (REQ-6.5). If the teacher allowed it when giving the lesson ("redo
// counts", REQ-5.9), the latest redo's grade replaces the old one, even if lower; otherwise the
// redo is practice only and the earlier grade is kept. Earlier answers are kept in `redos`.
export const startRedo = onCallAgreed(async (request) => {
  const { lessonId } = request.data || {}
  if (!validId(lessonId)) throw new HttpsError('invalid-argument', 'Missing lesson.')
  const lessonSnap = await db.doc(`lessons/${lessonId}`).get()
  if (!lessonSnap.exists) throw new HttpsError('not-found', 'No such lesson.')
  const classIds = await access(request.auth, lessonSnap.data(), lessonId)
  const uid = request.auth.uid
  await requireOpen(uid, lessonId, lessonSnap.data(), classIds)
  let counts = false
  for (const c of classIds) {
    const given = await db.collection(`classes/${c}/assignments`).where('lessonIds', 'array-contains', lessonId).get()
    if (given.docs.some((d) => d.data().redoCounts === true && (d.data().everyone || (d.data().studentIds || []).includes(uid)))) counts = true
  }
  const ref = db.doc(`progress/${progressId(uid, lessonId)}`)
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const p = snap.exists ? snap.data() : null
    if (!p?.finished || p.redo?.active) throw new HttpsError('failed-precondition', 'not-finished')
    if (p.sentBack && !p.sentBack.done) throw new HttpsError('failed-precondition', 'sent-back')
    const redos = [...(p.redos || []), { questions: p.questions || {}, topics: p.topics || {}, grade: p.grade || null, finishedAt: p.finishedAt || null }]
    tx.update(ref, {
      redos,
      questions: {},
      topics: {},
      grade: lessonGrade({}),
      keptGrade: counts ? null : p.keptGrade || p.grade || null,
      redo: { active: true, counts, n: redos.length },
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { counts }
  })
})

// ---------------------------------------------------------------------------------------------
// Exams (REQ-4.26, 5.23, D-65). One attempt per question, no hints, solutions or check-again
// questions; the same questions for everyone; students move between questions and change answers
// until "Submit exam". The results are kept apart, in examResults/{uid}__{lessonId}, which the
// student can read only after the teacher releases them, so nobody can pass on right answers
// while others are still taking the exam.
//
//   examSave({ lessonId, questionId, value })       save one answer while the exam is open
//   examSubmit({ lessonId })                        submit (also done for the student when the window ends)
//   releaseResults({ classId, lessonId })           the teacher releases the results
//   allowRetake({ classId, lessonId, studentId })   the teacher lets a student take the exam again

// Is the exam open for this student now? From the assignments that give it to them: opened early
// by the teacher (REQ-5.20), inside its time window (REQ-5.23), or in an optional line of a course
// (REQ-5.38). Returns { open, end }.
// With `openings: false`, only the time windows count.
async function examWindow(uid, classIds, lessonId, now = Date.now(), { openings: withOpenings = true } = {}) {
  let open = false
  let end = null
  for (const c of classIds) {
    const [given, openings] = await Promise.all([
      db.collection(`classes/${c}/assignments`).where('lessonIds', 'array-contains', lessonId).get(),
      db.collection(`classes/${c}/openings`).where('lessonId', '==', lessonId).get(),
    ])
    const mine = (d) => d.data().everyone || (d.data().studentIds || []).includes(uid)
    if (withOpenings && openings.docs.some(mine)) open = true
    for (const a of given.docs.filter(mine)) {
      const { examStart, examEnd } = a.data()
      // An exam in an optional line of a course is open from the start (REQ-5.38, D-131).
      if (withOpenings && a.data().kind === 'course' && a.data().courseId) {
        const course = await db.doc(`courses/${a.data().courseId}`).get()
        if (course.exists && optionalLineLessons(course.data().items, a.data().optional).has(lessonId)) open = true
      }
      if (examStart && examEnd && now >= examStart && now < examEnd) {
        open = true
        end = Math.max(end || 0, examEnd)
      }
    }
  }
  return { open, end }
}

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

// Sorting questions get each student's starting order (REQ-4.34, D-111), worked out with the right
// order, which never leaves the service.
async function withSorting(version, lessonId, versionNumber, uid) {
  if (!version.topics.some((t) => t.blocks.some((b) => b.type === 'question' && b.kind === 'sort'))) return version
  const s = await db.doc(`lessons/${lessonId}/versions/${versionNumber}/secret/answers`).get()
  return withSortStarts(version, s.exists ? s.data().questions || {} : {}, uid)
}

function examValue(q, value) {
  if (q.kind === 'blanks') return validBlanks(q, value, { allowEmpty: true }) ? value.map((v) => String(v).slice(0, 200)) : null
  if (q.kind === 'sort') return validSort(q, value) ? value : null
  if (q.kind === 'choice') return Array.isArray(value) && value.every((v) => typeof v === 'string') ? value.slice(0, 20) : null
  if (q.kind === 'number' || q.kind === 'open') return typeof value === 'string' ? value.slice(0, 20000) : null
  return null
}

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

// Grades a submitted exam into examResults and raises red flags for wrong level 1 answers (REQ-1.3).
// `finalAnswers` (optional): the answers on the student's screen, saved in the same step (D-99).
// Earlier attempts (a retake, REQ-4.26, D-65) are kept in `previous`.
async function submitExam(uid, lessonId, lesson, classIds, studentName, finalAnswers = null) {
  const ref = db.doc(`progress/${progressId(uid, lessonId)}`)
  const resultRef = db.doc(`examResults/${progressId(uid, lessonId)}`)
  const removals = await removalsFor(classIds, lessonId)
  return db.runTransaction(async (tx) => {
    const [pSnap, rSnap] = await Promise.all([tx.get(ref), tx.get(resultRef)])
    const p = pSnap.data() || {}
    if (p.submitted) return false
    const version = p.version || lesson.currentVersion
    const vRef = db.doc(`lessons/${lessonId}/versions/${version}`)
    const [vs, ss] = await Promise.all([tx.get(vRef), tx.get(vRef.collection('secret').doc('answers'))])
    const secret = ss.data().questions || {}
    const answers = { ...(p.examAnswers || {}) }
    for (const [id, value] of Object.entries(finalAnswers || {})) {
      const found = findQuestion(vs.data(), id)
      const clean = found && !removals.questions.has(id) ? examValue(found.q, value) : null
      if (clean !== null && clean !== undefined) answers[id] = clean
    }
    const questions = {}
    const flags = []
    for (const topic of vs.data().topics) {
      for (const b of topic.blocks) {
        // Questions removed for the class before the exam started are not part of it (REQ-5.36).
        if (b.type !== 'question' || b.kind === 'audio' || removals.questions.has(b.id)) continue
        const given = answers[b.id]
        if (b.kind === 'open') {
          questions[b.id] = given && given.trim() ? { attempts: [given.trim()], result: 'pending', score: null } : { attempts: [], result: 'wrong', score: 0 }
          continue
        }
        if (b.kind === 'blanks' || b.kind === 'sort') {
          // Credit for each right blank (D-78), or each sentence in its right place (D-111).
          const r = b.kind === 'sort' ? examSort(b, secret[b.id] || {}, given) : examBlanks(b, secret[b.id] || {}, given)
          questions[b.id] = { attempts: given === undefined ? [] : [given], result: r.score === 1 ? 'correct1' : r.score > 0 ? 'partial' : 'wrong', score: r.score, marks: r.marks, solution: secret[b.id]?.solution || null, correct: r.correct }
          if (r.score < 1 && (b.level ?? 1) === 1) flags.push({ questionId: b.id, topicNumber: topic.number, topicName: topic.name || null })
          continue
        }
        const ok = given === undefined ? false : judge(b.kind, secret[b.id] || {}, given)
        const right = ok === true
        questions[b.id] = { attempts: given === undefined ? [] : [given], result: right ? 'correct1' : 'wrong', score: right ? 1 : 0, solution: secret[b.id]?.solution || null, correct: b.kind === 'number' ? { number: secret[b.id]?.answer } : { choices: secret[b.id]?.correct || [] } }
        if (!right && (b.level ?? 1) === 1) flags.push({ questionId: b.id, topicNumber: topic.number, topicName: topic.name || null })
      }
    }
    // Open answers' solutions are shown with the results too.
    for (const [id, st] of Object.entries(questions)) if (st.result === 'pending' || !st.solution) st.solution = secret[id]?.solution || null
    const previous = rSnap.exists ? rSnap.data().previous || [] : []
    tx.set(resultRef, { uid, lessonId, version, classIds, questions, grade: lessonGrade(questions), finished: true, finishedAt: FieldValue.serverTimestamp(), released: false, updatedAt: FieldValue.serverTimestamp(), ...(previous.length ? { previous } : {}) })
    tx.set(ref, { uid, lessonId, version, classIds, exam: true, examAnswers: answers, submitted: true, finished: true, finishedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    for (const f of flags) {
      for (const classId of classIds) {
        tx.set(db.collection('flags').doc(), { classId, uid, studentName, lessonId, lessonTitle: lesson.title, kind: 'examWrong', ...f, open: true, createdAt: FieldValue.serverTimestamp() })
      }
    }
    return true
  })
}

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

const EXAM_GRACE_MS = 60 * 1000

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

// When an exam's time window has ended, answers not yet submitted are submitted (REQ-5.23), unless
// the exam is still open for the student: in another class, opened again by the teacher, or a
// retake (D-99). The minute for answers sent as time runs out is waited for first.
async function submitExpired(classId, work, students) {
  const now = Date.now()
  for (const a of work.assignments) {
    if (!a.examEnd || now < a.examEnd + EXAM_GRACE_MS) continue
    for (const l of a.lessonIds || []) {
      if (work.lessons[l]?.type !== 'exam') continue
      const lesson = (await db.doc(`lessons/${l}`).get()).data()
      for (const s of students) {
        if (s.removed || !(a.everyone || (a.studentIds || []).includes(s.id))) continue
        const p = (await db.doc(`progress/${progressId(s.id, l)}`).get()).data()
        if (!p || p.submitted) continue
        // Not an attempt started after this window ended (a retake), and not while another class's
        // window for the same exam is still open.
        const started = toMillis(p.startedAt)
        if (started && started >= a.examEnd) continue
        // A retake allowed after this window ended, even before the student opens it (D-101).
        if (p.retakeAt && p.retakeAt >= a.examEnd) continue
        // A retake allowed before the retake's time was kept (before D-101), not yet opened: its
        // result record holds the earlier attempt and nothing new (D-102).
        if (!started && !p.retakeAt) {
          const r = (await db.doc(`examResults/${progressId(s.id, l)}`).get()).data()
          if (r && r.finished === false && (r.previous || []).length) continue
        }
        if ((await examWindow(s.id, p.classIds || [classId], l, now, { openings: false })).open) continue
        await submitExam(s.id, l, lesson, p.classIds || [classId], s.name)
      }
    }
  }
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

// Recordings are kept until the end of the school year (REQ-10.5, D-67): every day at 03:00
// (Israel time), files recorded before the last 31 July are deleted.
export function lastEndOfYear(now = new Date()) {
  const israel = new Date(now.getTime() + 3 * 3600 * 1000) // Israel summer time; precise enough for a daily run
  const y = israel.getUTCMonth() >= 7 ? israel.getUTCFullYear() : israel.getUTCFullYear() - 1
  return Date.UTC(y, 6, 31, 21, 0, 0) // 31 July, midnight in Israel (UTC+3)
}

export const deleteOldRecordings = onSchedule({ schedule: '0 3 * * *', timeZone: 'Asia/Jerusalem' }, async () => {
  const cutoff = lastEndOfYear()
  const bucket = getStorage().bucket()
  for (const prefix of ['recordings/', 'comments/']) {
    const [files] = await bucket.getFiles({ prefix })
    for (const f of files) if (new Date(f.metadata.timeCreated).getTime() < cutoff) await f.delete().catch(() => {})
  }
})

// A private link to a recording (D-67): a long random key in the address, kept only in the
// student's work, which only the student and the class's teachers can read.
async function privateLink(file) {
  const [md] = await file.getMetadata()
  let token = md.metadata?.firebaseStorageDownloadTokens?.split(',')[0]
  if (!token) {
    token = randomUUID()
    await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: token } })
  }
  return `https://firebasestorage.googleapis.com/v0/b/${file.bucket.name}/o/${encodeURIComponent(file.name)}?alt=media&token=${token}`
}

// Checks a student's sent recording and returns its private link (REQ-6.6).
async function recordingLink(path) {
  const file = getStorage().bucket().file(path)
  const [exists] = await file.exists()
  if (!exists) throw new HttpsError('invalid-argument', 'invalid-answer')
  const [md] = await file.getMetadata()
  if (Number(md.size) > 2 * 1024 * 1024 || !String(md.contentType || '').startsWith('audio/')) throw new HttpsError('invalid-argument', 'invalid-answer')
  return privateLink(file)
}

// The kind of recording, read from its first bytes (REQ-11.1, D-84): Chrome, Edge and Firefox
// record WebM, Safari records MP4 (which Evolora names .m4a, the usual name for sound only).
export function audioFormat(data) {
  if (data.length > 12 && data.toString('latin1', 4, 8) === 'ftyp') return { type: 'audio/mp4', ext: 'm4a' }
  if (data.length > 4 && data.toString('latin1', 0, 4) === 'OggS') return { type: 'audio/ogg', ext: 'ogg' }
  return { type: 'audio/webm', ext: 'webm' }
}

// Saves a teacher's recorded comment (REQ-5.13), sent as base64, and returns its private link.
async function saveComment(studentId, lessonId, questionId, base64) {
  const data = Buffer.from(base64, 'base64')
  if (!data.length || data.length > 2 * 1024 * 1024) throw new HttpsError('invalid-argument', 'invalid-audio')
  const { type, ext } = audioFormat(data)
  const file = getStorage().bucket().file(`comments/${studentId}/${lessonId}/${questionId}/${Date.now()}.${ext}`)
  await file.save(data, { contentType: type, metadata: { metadata: { firebaseStorageDownloadTokens: randomUUID() } } })
  return privateLink(file)
}

// Agreeing to the terms of use (REQ-10.8, D-74, D-75). Saved only here, with the version the
// person saw and the time; the database rules don't let anyone write it directly.
export const acceptTerms = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const current = await db.doc('terms/current').get()
  if (!current.exists) throw new HttpsError('failed-precondition', 'no-terms')
  const version = current.data().version
  if (request.data?.version !== version) throw new HttpsError('failed-precondition', 'old-version')
  await db.doc(`users/${request.auth.uid}`).set({ termsAccepted: { version, at: FieldValue.serverTimestamp() } }, { merge: true })
  return { version }
})

// Time on a lesson and time away (REQ-5.33, D-73, D-76). The student's browser reports about every
// 20 seconds while the lesson is open and not finished: working time since the last report, times
// away, and whether the lesson was just opened again. Teachers trying a lesson aren't measured.
// More times away than the class's number gives the class's teachers a red flag, once per lesson.
export const lessonTime = onCallAgreed(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const { lessonId } = request.data || {}
  if (!validId(lessonId) || !validReport(request.data)) throw new HttpsError('invalid-argument', 'Missing details.')
  const lessonSnap = await db.doc(`lessons/${lessonId}`).get()
  if (!lessonSnap.exists) throw new HttpsError('not-found', 'No such lesson.')
  const lesson = lessonSnap.data()
  const { classIds, progress } = await studentLesson(request.auth, lesson, lessonId)
  if (!classIds.length) return { counted: false }
  const uid = request.auth.uid
  const id = progressId(uid, lessonId)
  if (progress.exists && progress.data().finished) return { counted: false }
  const classSnaps = await db.getAll(...classIds.map((c) => db.doc(`classes/${c}`)))
  const ref = db.doc(`lessonTime/${id}`)
  const toFlag = []
  const next = await db.runTransaction(async (tx) => {
    toFlag.length = 0
    const prev = await tx.get(ref)
    const n = applyTimeReport(prev.exists ? prev.data() : null, request.data, Date.now())
    for (const c of classSnaps) {
      if (!c.exists || n.flaggedFor.includes(c.id)) continue
      if (n.awayCount > awayLimit(c.data())) toFlag.push(c.id)
    }
    n.flaggedFor = [...n.flaggedFor, ...toFlag]
    tx.set(ref, { uid, lessonId, classIds, ...n })
    return n
  })
  if (toFlag.length) {
    const user = await db.doc(`users/${uid}`).get()
    const batch = db.batch()
    for (const classId of toFlag) {
      batch.set(db.collection('flags').doc(), {
        classId,
        uid,
        studentName: user.exists ? user.data().name || '' : '',
        lessonId,
        lessonTitle: lesson.title,
        questionId: null,
        kind: 'awayALot',
        awayCount: next.awayCount,
        open: true,
        createdAt: FieldValue.serverTimestamp(),
      })
    }
    await batch.commit()
  }
  return { counted: true, awayCount: next.awayCount }
})

// ---------------------------------------------------------------------------------------------
// Removing questions for a class (REQ-5.36, D-92). The class's teachers (co-teachers too) tick a
// question, or one of its check-again questions, in the whole-lesson view opened from the class's
// "Courses in the class" tab. Saved in classes/{classId}/removals/{lessonId}. The lesson itself
// doesn't change, and other classes are not affected.
//
//   removalInfo({ classId, lessonId })    what is removed, how many students answered each question,
//                                         each question's check-again questions, and for an exam
//                                         whether a student has started it (then nothing can change)
//   setRemoval({ classId, lessonId, questionId, checkAgainId, removed })

async function removalContext(auth, classId, lessonId) {
  const { ref } = await requireClassTeacher(auth, classId)
  if (!validId(lessonId)) throw new HttpsError('invalid-argument', 'Missing lesson.')
  const lessonSnap = await db.doc(`lessons/${lessonId}`).get()
  if (!lessonSnap.exists || !(lessonSnap.data().classIds || []).includes(classId)) throw new HttpsError('not-found', 'This lesson was not given to the class.')
  const lesson = lessonSnap.data()
  const students = (await classStudents(ref)).filter((s) => !s.removed)
  const progress = Object.values(await progressMap(students.map((s) => [s.id, lessonId])))
  const vRef = db.doc(`lessons/${lessonId}/versions/${lesson.currentVersion}`)
  const [vs, ss] = await Promise.all([vRef.get(), vRef.collection('secret').doc('answers').get()])
  return { ref, lesson, progress, version: vs.data(), secret: ss.exists ? ss.data().questions || {} : {} }
}

async function removalInfoFor(ctx, classId, lessonId) {
  const saved = (await ctx.ref.collection('removals').doc(lessonId).get()).data() || {}
  const isExam = ctx.lesson.type === 'exam'
  const answered = {}
  const checkAgain = {}
  for (const topic of ctx.version.topics) {
    for (const b of topic.blocks) {
      if (b.type !== 'question') continue
      answered[b.id] = ctx.progress.filter((p) => (isExam ? p.examAnswers?.[b.id] !== undefined : !!p.questions?.[b.id]?.result)).length
      checkAgain[b.id] = (ctx.secret[b.id]?.checkAgain || []).map((c) => ({ id: c.id, prompt: c.prompt || '' }))
    }
  }
  // The class's minimum per topic (the teacher's choice when giving the lesson, or the lesson's own),
  // and what is left of it after removals, so the teacher sees where it dropped.
  let base = ctx.lesson.minimumPerTopic || 0
  let at = -1
  for (const d of (await ctx.ref.collection('assignments').where('lessonIds', 'array-contains', lessonId).get()).docs) {
    const a = d.data()
    const t = a.createdAt?.toMillis?.() ?? 0
    if (a.everyone && Number.isInteger(a.minimumPerTopic) && t > at) {
      at = t
      base = a.minimumPerTopic
    }
  }
  const removals = readRemovals(saved)
  const minimumByTopic = Object.fromEntries(ctx.version.topics.map((t) => [t.number, topicMinimum(t, base, removals)]))
  return {
    questions: saved.questions || [],
    checkAgain: saved.checkAgain || {},
    minimum: base,
    minimumByTopic,
    answered,
    checkAgainBank: checkAgain,
    // An exam can change only until the first student of the class starts it (REQ-5.36).
    locked: isExam && ctx.progress.length > 0,
  }
}

export const removalInfo = onCallAgreed(async (request) => {
  const { classId, lessonId } = request.data || {}
  const ctx = await removalContext(request.auth, classId, lessonId)
  return removalInfoFor(ctx, classId, lessonId)
})

export const setRemoval = onCallAgreed(async (request) => {
  const { classId, lessonId, questionId, checkAgainId, removed } = request.data || {}
  const ctx = await removalContext(request.auth, classId, lessonId)
  if (!validId(questionId) || typeof removed !== 'boolean' || (checkAgainId !== undefined && checkAgainId !== null && !validId(checkAgainId))) throw new HttpsError('invalid-argument', 'Missing details.')
  if (!findQuestion(ctx.version, questionId)) throw new HttpsError('not-found', 'No such question.')
  if (checkAgainId && !(ctx.secret[questionId]?.checkAgain || []).some((c) => c.id === checkAgainId)) throw new HttpsError('not-found', 'No such check-again question.')
  if (ctx.lesson.type === 'exam' && ctx.progress.length > 0) throw new HttpsError('failed-precondition', 'examStarted')

  const docRef = ctx.ref.collection('removals').doc(lessonId)
  await db.runTransaction(async (tx) => {
    const now = (await tx.get(docRef)).data() || {}
    const questions = new Set(now.questions || [])
    const checkAgain = Object.fromEntries(Object.entries(now.checkAgain || {}).map(([q, ids]) => [q, new Set(ids)]))
    if (checkAgainId) {
      const set = checkAgain[questionId] || new Set()
      if (removed) set.add(checkAgainId)
      else set.delete(checkAgainId)
      checkAgain[questionId] = set
    } else if (removed) questions.add(questionId)
    else questions.delete(questionId)
    tx.set(docRef, {
      lessonId,
      questions: [...questions],
      checkAgain: Object.fromEntries(Object.entries(checkAgain).filter(([, ids]) => ids.size).map(([q, ids]) => [q, [...ids]])),
      updatedBy: request.auth.uid,
      updatedAt: FieldValue.serverTimestamp(),
    })
  })

  // The grades of the class's students are worked out again without the removed questions (or with
  // a question brought back). A lesson that is now complete is marked finished; a finished one stays.
  if (!checkAgainId && ctx.lesson.type !== 'exam') {
    const batch = db.batch()
    for (const p of ctx.progress) {
      if (!(p.classIds || []).includes(classId)) continue
      const r = await removalsFor(p.classIds, lessonId)
      const update = { grade: lessonGrade(p.questions || {}, {}, r.questions), updatedAt: FieldValue.serverTimestamp() }
      if (!p.finished && Object.keys(p.questions || {}).length) {
        const v = p.version === ctx.lesson.currentVersion ? ctx.version : (await db.doc(`lessons/${lessonId}/versions/${p.version}`).get()).data()
        if (v && lessonFinished(v, p.questions || {}, p.topics || {}, await minimumFor(p.uid, p.classIds, lessonId, ctx.lesson), await levelFor(p.uid, p.classIds, lessonId), r)) {
          update.finished = true
          update.finishedAt = FieldValue.serverTimestamp()
        }
      }
      batch.set(db.doc(`progress/${progressId(p.uid, lessonId)}`), update, { merge: true })
    }
    await batch.commit()
  }
  return removalInfoFor(ctx, classId, lessonId)
})

// ---------------------------------------------------------------------------------------------
// Teachers' comments on lessons (REQ-4.27, D-93). A teacher marks words in a lesson and sends a
// comment. For now every comment goes to the system admins (Gil), who see them in the comments
// inbox and mark them "done" or "not taken"; the teacher sees that mark. Students never see them.
// Saved in lessonComments; only these functions read or write them.
//
//   sendComment({ lessonId, version, topicNumber, place, quote, text })   a teacher sends a comment
//   myComments()                                                         the comments a teacher sent
//   commentsInbox()                                                      all comments (system admins)
//   setCommentStatus({ id, status })                                     'new' | 'done' | 'notTaken'

const COMMENT_STATUSES = ['new', 'done', 'notTaken']

async function requireAdmin(auth) {
  const staff = await requireTeacher(auth)
  if (staff.role !== 'admin') throw new HttpsError('permission-denied', 'For the system admin only.')
  return staff
}

const commentRow = (d) => {
  const c = d.data()
  return { id: d.id, lessonId: c.lessonId, lessonTitle: c.lessonTitle, version: c.version, topicNumber: c.topicNumber, place: c.place, quote: c.quote, text: c.text, byName: c.byName, status: c.status, at: toMillis(c.createdAt), statusAt: c.statusAt || null }
}

// An email to the system admins about a new comment, once the email service is set up
// (docs/setup-google-cloud.md). It writes a message to the "mail" collection, which sendMail
// below sends. Until settings/email says it is on, nothing is written.
// Writes one email to the system admins in the outbox. Returns true when it was written; false when
// emails are off or there is no admin with a real address. Made-up test addresses (ending in .test)
// can't receive email and are skipped.
async function queueAdminEmail(makeMessage) {
  const settings = (await db.doc('settings/email').get()).data()
  if (!settings?.enabled) return false
  const admins = (await db.collection('staff').where('role', '==', 'admin').get()).docs.map((d) => d.id).filter((e) => !e.endsWith('.test'))
  if (!admins.length) return false
  await db.collection('mail').add({ to: admins, message: makeMessage(settings.siteUrl || ''), createdAt: FieldValue.serverTimestamp() })
  return true
}

async function emailAdmins(comment, id) {
  try {
    const esc = (t) => String(t || '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])
    await queueAdminEmail((site) => ({
      subject: `Evolora: הערה חדשה על השיעור "${comment.lessonTitle}"`,
      html: `<div dir="rtl"><p><b>${esc(comment.byName)}</b> שלח/ה הערה על השיעור <b>${esc(comment.lessonTitle)}</b>.</p><blockquote>${esc(comment.quote)}</blockquote><p>${esc(comment.text)}</p><p><a href="${esc(site)}/admin/comments#${id}">לתיבת ההערות</a></p></div>`,
    }))
  } catch (e) {
    console.error('emailAdmins', e)
  }
}

// The morning check for class-code guessing (REQ-10.7, D-103): the people who had to wait since the
// last email, and the week that just ended against the earlier weeks. One email to the system admins
// when there is anything to report; the reported alerts are then deleted (names aren't kept).
// Nothing is deleted or marked as checked when the email couldn't be written, so it is tried again.
async function runCodeAlerts(now = Date.now()) {
  const metaRef = db.doc('codeStats/meta')
  const meta = (await metaRef.get()).data() || {}
  if (!meta.firstWeek) {
    meta.firstWeek = weekKey(now)
    await metaRef.set({ firstWeek: meta.firstWeek }, { merge: true })
  }
  const endedWeek = addDays(weekKey(now), -7)
  let weekly = null
  if (meta.lastWeeklyCheck !== endedWeek) {
    const weeks = weekRange(meta.firstWeek, endedWeek)
    const counts = {}
    if (weeks.length) {
      const snaps = await db.getAll(...weeks.map((w) => db.doc(`codeStats/week-${w}`)))
      snaps.forEach((s, i) => { counts[weeks[i]] = s.exists ? s.data().wrong || 0 : 0 })
    }
    weekly = weeklyCheck({ counts, firstWeek: meta.firstWeek, endedWeek })
  }
  const alertDocs = (await db.collection('codeAlerts').get()).docs
  const people = groupAlerts(alertDocs.map((d) => d.data()))
  let emailed = false
  if (people.length || weekly?.alert) {
    emailed = await queueAdminEmail(() => alertEmail({ people, weekly }))
    if (emailed) {
      const batch = db.batch()
      for (const d of alertDocs) batch.delete(d.ref)
      await batch.commit()
    }
  }
  if (weekly && (!weekly.alert || emailed)) await metaRef.set({ lastWeeklyCheck: endedWeek }, { merge: true })
  return { people: people.length, weekly, emailed }
}

export const codeAlertsDaily = onSchedule({ schedule: '0 7 * * *', timeZone: 'Asia/Jerusalem' }, async () => {
  await runCodeAlerts()
})

// The teachers' daily email (REQ-5.31, D-104) ------------------------------------------------------

// A teacher's email settings, for the Settings page.
export const getEmailPrefs = onCallAgreed(async (request) => {
  await requireTeacher(request.auth)
  return readPrefs((await db.doc(`emailPrefs/${request.auth.uid}`).get()).data())
})

export const setEmailPrefs = onCallAgreed(async (request) => {
  await requireTeacher(request.auth)
  const prefs = validPrefs(request.data)
  if (!prefs) throw new HttpsError('invalid-argument', 'Wrong settings.')
  await db.doc(`emailPrefs/${request.auth.uid}`).set({ ...prefs, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
  return prefs
})

const DAY_MS = 24 * 3600 * 1000

// What is new in one class for one teacher: red flags raised since `since`, answers waiting to be
// graded, unread messages, exams handed in since `since`, and (on the weekly day) lessons finished
// since `weeklySince`. Removed students are left out, as on the teacher home page (REQ-5.27).
async function classNews(classDoc, { since, weeklySince, site }) {
  const c = classDoc.id
  const [students, flags, progress, exams, unread] = await Promise.all([
    classStudents(classDoc.ref),
    db.collection('flags').where('classId', '==', c).where('open', '==', true).get(),
    db.collection('progress').where('classIds', 'array-contains', c).get(),
    db.collection('examResults').where('classIds', 'array-contains', c).get(),
    db.collection('conversations').where('classId', '==', c).where('unreadByTeacher', '==', true).get(),
  ])
  const removed = new Set(students.filter((s) => s.removed).map((s) => s.id))
  const nameOf = Object.fromEntries(students.map((s) => [s.id, s.name]))
  const kept = (docs) => docs.map((d) => d.data()).filter((d) => !removed.has(d.uid))
  const studentLink = (uid) => `${site}/teacher/class/${c}/student/${uid}`
  const lessonLink = (l) => `${site}/teacher/class/${c}/lesson/${l}`

  const newFlags = kept(flags.docs).filter((f) => (toMillis(f.createdAt) || 0) > since).sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt))
  const grading = {}
  for (const w of [...kept(progress.docs), ...kept(exams.docs)]) {
    const n = waitingAnswers(w).length
    if (!n) continue
    const g = (grading[w.lessonId] = grading[w.lessonId] || { count: 0, oldest: Infinity })
    g.count += n
    g.oldest = Math.min(g.oldest, toMillis(w.updatedAt) || Date.now())
  }
  const countBy = (list) => list.reduce((m, d) => ({ ...m, [d.lessonId]: (m[d.lessonId] || 0) + 1 }), {})
  const examsIn = countBy(kept(exams.docs).filter((e) => (toMillis(e.finishedAt) || 0) > since))
  const finished = weeklySince === null ? {} : countBy(kept(progress.docs).filter((p) => p.finished && !p.exam && (toMillis(p.finishedAt) || 0) > weeklySince))

  const lessonIds = [...new Set([...Object.keys(grading), ...Object.keys(examsIn), ...Object.keys(finished)])]
  const titles = Object.fromEntries((lessonIds.length ? await db.getAll(...lessonIds.map((l) => db.doc(`lessons/${l}`))) : []).map((s) => [s.id, s.exists ? s.data().title : s.id]))
  return {
    name: classDoc.data().name,
    flags: newFlags.map((f) => ({ studentName: f.studentName || nameOf[f.uid] || '', lessonTitle: f.lessonTitle || null, link: studentLink(f.uid) })),
    grading: Object.entries(grading).map(([l, g]) => ({ lessonTitle: titles[l], count: g.count, oldest: g.oldest, link: `${lessonLink(l)}/grade` })),
    messages: kept(unread.docs).map((m) => ({ studentName: m.studentName || nameOf[m.uid] || '', link: studentLink(m.uid) })),
    exams: Object.entries(examsIn).map(([l, count]) => ({ lessonTitle: titles[l], count, link: lessonLink(l) })),
    finished: Object.entries(finished).map(([l, count]) => ({ lessonTitle: titles[l], count, link: lessonLink(l) })),
  }
}

// One teacher's daily email. Without `force`, only at their chosen hour on a chosen day, once a day.
// `force` (Claude's test run) skips the day and hour, but never sends to a teacher who turned it off.
// On the test site, made-up teacher addresses (.test) can't receive email; when settings/email has
// testTeachersTo: "admins", their email goes to the system admins instead, so Gil can check it.
async function sendDigest(uid, { now = Date.now(), force = false } = {}) {
  const prefsRef = db.doc(`emailPrefs/${uid}`)
  const saved = (await prefsRef.get()).data() || {}
  const prefs = readPrefs(saved)
  if (!prefs.on || !prefs.days.length) return { result: 'off' }
  if (!force && !isDue(prefs, now, saved.lastRunDay)) return { result: 'notDue' }
  const settings = (await db.doc('settings/email').get()).data()
  if (!settings?.enabled) return { result: 'emailsOff' }
  const user = (await db.doc(`users/${uid}`).get()).data() || {}
  const address = String(user.email || '').toLowerCase()
  let to = [address]
  let subjectNote = ''
  if (!address || address.endsWith('.test')) {
    if (settings.testTeachersTo !== 'admins') return { result: 'noAddress' }
    to = (await db.collection('staff').where('role', '==', 'admin').get()).docs.map((d) => d.id).filter((e) => !e.endsWith('.test'))
    if (!to.length) return { result: 'noAddress' }
    subjectNote = `[${user.name || uid}] `
  }
  const weekly = isLastEmailDay(prefs, now)
  const since = saved.lastRunAt || now - DAY_MS
  const weeklySince = weekly ? saved.lastWeeklyAt || now - 7 * DAY_MS : null
  const site = settings.siteUrl || ''
  const classes = (await db.collection('classes').where('teacherIds', 'array-contains', uid).get()).docs
  const news = []
  for (const c of classes) news.push(await classNews(c, { since, weeklySince, site }))
  const token = saved.token || randomUUID()
  const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || ''
  const stopUrl = `https://me-west1-${project}.cloudfunctions.net/stopDailyEmail?u=${encodeURIComponent(uid)}&t=${token}`
  const message = digestEmail({ language: user.language, teacherName: user.name || '', classes: news, stopUrl })
  if (message) await db.collection('mail').add({ to, message: { ...message, subject: subjectNote + message.subject }, kind: 'digest', uid, createdAt: FieldValue.serverTimestamp() })
  await prefsRef.set({ token, lastRunDay: israelDay(now).date, lastRunAt: now, ...(weekly ? { lastWeeklyAt: now } : {}), ...(message ? { lastSentAt: now } : {}) }, { merge: true })
  return { result: message ? 'sent' : 'nothing', weekly }
}

// Every hour on the hour: each teacher whose chosen day and hour it is gets their email.
export const teacherDigestHourly = onSchedule({ schedule: '0 * * * *', timeZone: 'Asia/Jerusalem' }, async () => {
  const now = Date.now()
  const teachers = new Set()
  for (const c of (await db.collection('classes').get()).docs) for (const t of c.data().teacherIds || []) teachers.add(t)
  for (const uid of teachers) {
    try {
      await sendDigest(uid, { now })
    } catch (e) {
      console.error('teacherDigest', uid, e)
    }
  }
})

// Claude can send one teacher's email at once from the loading program (tools/teacher-email.mjs).
export const teacherDigestNow = onDocumentCreated({ document: 'teacherDigestRuns/{id}' }, async (event) => {
  const snap = event.data
  if (!snap) return
  try {
    const { uid } = snap.data()
    if (!validId(uid)) throw new Error('Missing teacher.')
    await snap.ref.update({ done: true, result: await sendDigest(uid, { force: true }) })
  } catch (e) {
    console.error('teacherDigestNow', e)
    await snap.ref.update({ done: true, error: String(e?.message || e).slice(0, 500) })
  }
})

// "Stop these emails" (D-104): the link in every email opens a page with one button, so that email
// programs that open links by themselves can't turn the email off. No sign-in needed: the link
// carries the teacher's own secret token.
export const stopDailyEmail = onRequest(async (req, res) => {
  const uid = String(req.query.u || '')
  const token = String(req.query.t || '')
  let language = 'he'
  let state = 'bad'
  if (validId(uid) && token) {
    const ref = db.doc(`emailPrefs/${uid}`)
    const saved = (await ref.get()).data()
    language = (await db.doc(`users/${uid}`).get()).data()?.language || 'he'
    if (saved?.token && saved.token === token) {
      if (req.method === 'POST') {
        await ref.set({ on: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
        state = 'done'
      } else state = 'ask'
    }
  }
  res.set('Cache-Control', 'no-store')
  res.status(state === 'bad' ? 404 : 200).send(stopPage(language, state, `?u=${encodeURIComponent(uid)}&t=${encodeURIComponent(token)}`))
})

// Claude can run the same check at once from the loading program (tools/code-alerts.mjs), by adding
// a document here; the result is written back to it.
export const codeAlertsNow = onDocumentCreated({ document: 'codeAlertRuns/{id}' }, async (event) => {
  const snap = event.data
  if (!snap) return
  try {
    const result = await runCodeAlerts()
    await snap.ref.update({ done: true, result: JSON.parse(JSON.stringify(result)) })
  } catch (e) {
    console.error('codeAlertsNow', e)
    await snap.ref.update({ done: true, error: String(e?.message || e).slice(0, 500) })
  }
})

// Sending emails (system design 7.4, D-94): every message written to the "mail" collection is
// sent through the email service (SMTP) and marked as sent or failed. The service's login and key
// are kept in Google's Secret Manager (SMTP_LOGIN, SMTP_KEY), put there by Gil; they are never in
// the project. The service's address can be changed in settings/email (smtpHost, smtpPort), so
// moving to another email service needs no change here.
const SMTP_LOGIN = defineSecret('SMTP_LOGIN')
const SMTP_KEY = defineSecret('SMTP_KEY')
export const sendMail = onDocumentCreated({ document: 'mail/{id}', secrets: [SMTP_LOGIN, SMTP_KEY] }, async (event) => {
  const snap = event.data
  if (!snap) return
  const m = snap.data()
  if (m.delivery?.state || !m.to || !m.message?.subject) return
  try {
    const settings = (await db.doc('settings/email').get()).data() || {}
    const transport = nodemailer.createTransport({
      host: settings.smtpHost || 'smtp-relay.brevo.com',
      port: Number(settings.smtpPort) || 587,
      auth: { user: SMTP_LOGIN.value().trim(), pass: SMTP_KEY.value().trim() },
    })
    const info = await transport.sendMail({ from: settings.from || 'Evolora <noreply@evoloraedu.org>', to: m.to, subject: m.message.subject, html: m.message.html, text: m.message.text })
    await snap.ref.update({ delivery: { state: 'sent', at: FieldValue.serverTimestamp(), messageId: info.messageId || null } })
  } catch (e) {
    console.error('sendMail', e)
    await snap.ref.update({ delivery: { state: 'failed', at: FieldValue.serverTimestamp(), error: String(e?.message || e).slice(0, 500) } })
  }
})

export const sendComment = onCallAgreed(async (request) => {
  await requireTeacher(request.auth)
  const { lessonId, version, topicNumber, place, quote, text } = request.data || {}
  const clean = (t, max) => (typeof t === 'string' ? t.trim().slice(0, max) : '')
  const body = clean(text, 3000)
  const marked = clean(quote, 1000)
  if (!validId(lessonId) || !body || !marked) throw new HttpsError('invalid-argument', 'Missing details.')
  const lessonSnap = await db.doc(`lessons/${lessonId}`).get()
  if (!lessonSnap.exists) throw new HttpsError('not-found', 'No such lesson.')
  const lesson = lessonSnap.data()
  const comment = {
    lessonId,
    lessonTitle: lesson.title || lessonId,
    version: Number.isInteger(version) ? version : lesson.currentVersion,
    topicNumber: Number.isInteger(topicNumber) ? topicNumber : null,
    place: clean(place, 100) || null,
    quote: marked,
    text: body,
    byUid: request.auth.uid,
    byName: await personName(request.auth),
    status: 'new',
    createdAt: FieldValue.serverTimestamp(),
  }
  const ref = await db.collection('lessonComments').add(comment)
  await emailAdmins(comment, ref.id)
  return { id: ref.id }
})

export const myComments = onCallAgreed(async (request) => {
  await requireTeacher(request.auth)
  const snap = await db.collection('lessonComments').where('byUid', '==', request.auth.uid).get()
  return { comments: snap.docs.map(commentRow).sort((a, b) => (b.at || 0) - (a.at || 0)) }
})

export const commentsInbox = onCallAgreed(async (request) => {
  await requireAdmin(request.auth)
  const snap = await db.collection('lessonComments').orderBy('createdAt', 'desc').limit(500).get()
  const comments = snap.docs.map(commentRow)
  return { comments, newCount: comments.filter((c) => c.status === 'new').length }
})

export const setCommentStatus = onCallAgreed(async (request) => {
  await requireAdmin(request.auth)
  const { id, status } = request.data || {}
  if (!validId(id) || !COMMENT_STATUSES.includes(status)) throw new HttpsError('invalid-argument', 'Missing details.')
  const ref = db.doc(`lessonComments/${id}`)
  if (!(await ref.get()).exists) throw new HttpsError('not-found', 'No such comment.')
  await ref.update({ status, statusAt: Date.now(), statusBy: request.auth.uid })
  return { ok: true }
})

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
