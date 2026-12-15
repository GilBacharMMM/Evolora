// Lessons and answers (REQ-4.5, 4.16 to 4.22, 5.32, 5.33, 5.36, 6.2, 6.3, 6.5, D-106, D-133): opening a lesson,
// checking answers, finishing, help tips, redo, time on lessons, trying a lesson, removing questions.

import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { getStorage } from 'firebase-admin/storage'
import { AUTO_KINDS, answerCheckAgain, answerMain, editOpen, checkAgainLeft, isFinished, lessonFinished, lessonGrade, NO_REMOVALS, readRemovals, receives, topicMinimum } from '../check.js'
import { gradesShown, withoutGrades } from '../dashboard.js'
import { applyTimeReport, awayLimit, validReport } from '../time.js'
import { questionLevel, studentLevelOf } from '../levels.js'
import { access, classStudents, db, findQuestion, lessonForStudent, lessonLevels, lessonVersion, onCallAgreed, plain, privateLink, progressId, progressMap, removalsFor, requireClassTeacher, requireOpen, requireTeacher, studentClasses, studentLesson, toMillis, validId, withSorting } from './common.js'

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

// With a lesson: never below the lesson's own level (REQ-4.32), so a student given a harder lesson
// by name still gets its questions.
async function levelFor(uid, classIds, lessonId = null) {
  if (!classIds.length) return 3
  const snaps = await db.getAll(...classIds.map((c) => db.doc(`classes/${c}/levels/${uid}`)))
  const own = Math.max(...snaps.map((s) => studentLevelOf(s.exists ? s.data() : null)))
  return lessonId ? questionLevel(own, (await lessonLevels([lessonId]))[lessonId]) : own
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
    // A level lowered while the student is in the middle of a question applies from the next question
    // (REQ-5.18): a question they already started stays theirs, as their page still shows it.
    if (!receives(q, maxLevel) && !progress?.questions?.[questionId] && !progress?.history?.[questionId]) throw new HttpsError('failed-precondition', 'Not one of your questions.')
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

// Editing a written answer the teacher hasn't checked yet (Gil, 2026-12-15, D-140): as often as the
// student likes; the new text replaces the old one.
export const editAnswer = onCallAgreed(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const { lessonId, questionId, value } = request.data || {}
  if (!validId(lessonId) || !validId(questionId)) throw new HttpsError('invalid-argument', 'Missing lesson or question.')
  const lessonRef = db.doc(`lessons/${lessonId}`)
  const lessonSnap = await lessonRef.get()
  if (!lessonSnap.exists) throw new HttpsError('not-found', 'No such lesson.')
  const lesson = lessonSnap.data()
  if (lesson.type === 'exam') throw new HttpsError('failed-precondition', 'exam')
  const pending = studentClasses(request.auth.uid)
  pending.catch(() => {})
  const { classIds, progressRef } = await studentLesson(request.auth, lesson, lessonId)
  await requireOpen(request.auth.uid, lessonId, lesson, classIds, pending)
  return db.runTransaction(async (tx) => {
    const p = (await tx.get(progressRef)).data()
    if (!p) throw new HttpsError('not-found', 'No answer to edit.')
    const { v } = await lessonVersion(lessonId, lesson, p.version || lesson.currentVersion)
    const found = v && findQuestion(v, questionId)
    if (!found || found.q.kind !== 'open') throw new HttpsError('failed-precondition', 'not-open')
    const outcome = editOpen(p.questions?.[questionId], value)
    if (outcome.locked) throw new HttpsError('failed-precondition', 'checked')
    if (outcome.invalid) throw new HttpsError('invalid-argument', 'invalid-answer')
    tx.update(progressRef, { [`questions.${questionId}`]: outcome.state, updatedAt: FieldValue.serverTimestamp() })
    const { score, lastRequest, ...state } = outcome.state
    return { state }
  })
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

// Checks a student's sent recording and returns its private link (REQ-6.6).
async function recordingLink(path) {
  const file = getStorage().bucket().file(path)
  const [exists] = await file.exists()
  if (!exists) throw new HttpsError('invalid-argument', 'invalid-answer')
  const [md] = await file.getMetadata()
  if (Number(md.size) > 2 * 1024 * 1024 || !String(md.contentType || '').startsWith('audio/')) throw new HttpsError('invalid-argument', 'invalid-answer')
  return privateLink(file)
}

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
