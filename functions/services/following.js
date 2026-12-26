// Following a class and grading (REQ-5.10 to 5.15, 5.19, 5.24, 5.27, 5.28, system-design 2.7, 2.8): the
// class dashboard, teacher home, results, grading, red flags, sending back and notes.

import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { getStorage } from 'firebase-admin/storage'
import { createHash, randomUUID } from 'node:crypto'
import { correctionsOf, gradeNoteText } from '../shared/corrections.ts'
import { answerChanged, lessonGrade, sendBackForCorrections, teacherScore } from '../check.js'
import { averageGrade, coursePosition, dueFor, lateGrade, lessonCell, levelSuggestions, median, SUGGEST_FLAGS_WINDOW_MS, notMastered, sentBackLimit, sentBackTotals, studentStatus, toCsv, waitingAnswers } from '../dashboard.js'
import { awayALot, awayLimit, timeSummary } from '../time.js'
import { validElement } from '../classcode.js'
import { level3DueFlags, optionalCell, orderWithout } from '../levels.js'
import { groupFlags, shownFlag } from '../shared/flagGroups.ts'
import { EXAM_GRACE_MS, audioFormat, classStudents, classWork, db, examWindow, onCallAgreed, personName, plain, privateLink, progressId, progressMap, removalsFor, requireClassTeacher, requireTeacher, submitExam, toMillis, validId } from './common.js'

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
    // Lines, not single flags (REQ-5.42); no "away a lot" flags (D-147).
    const openFlags = groupFlags(flags.filter((f) => f.uid === s.id && f.open), { cards: false }).length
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
      flags: flags.filter((f) => f.uid === r.id && f.kind !== 'levelMixed' && shownFlag(f) && (f.createdAt ?? now) >= flagsSince).length,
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
    // One To do item for each line and hard-question card (REQ-5.42, D-147).
    const openFlags = groupFlags(flags.docs.filter((f) => !removed.has(f.data().uid)).map((f) => ({ id: f.id, ...f.data(), questionId: f.data().questionId || null, lessonId: f.data().lessonId || null, lessonTitle: f.data().lessonTitle || null, createdAt: toMillis(f.data().createdAt) })))
    for (const g of openFlags) {
      if (g.type === 'question') todo.push({ kind: 'hardQuestion', classId: c.id, className: c.data().name, lessonId: g.lessonId, lessonTitle: g.lessonTitle, questionId: g.questionId, count: g.students, at: g.at })
      else todo.push({ kind: 'flag', classId: c.id, className: c.data().name, flagId: g.flags[0].id, studentId: g.uid, studentName: g.studentName, lessonTitle: g.lessonTitle, flagKind: g.flags[0].kind, topicName: g.flags[0].topicName || null, count: g.flags.length, at: g.at })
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
  const { classId, lessonId, studentId, questionId, score, comment, markup, audioData, seen } = request.data || {}
  await requireClassTeacher(request.auth, classId)
  if (![lessonId, studentId, questionId].every(validId)) throw new HttpsError('invalid-argument', 'Missing details.')
  // Exam answers are graded in the exam results (REQ-4.26).
  const lesson = (await db.doc(`lessons/${lessonId}`).get()).data() || {}
  const isExam = lesson.type === 'exam'
  // Saving a grade may write the student a message (D-143, D-149): who writes, to whom.
  const mayWrite = !isExam && typeof score === 'number'
  const [byName, studentSnap] = mayWrite ? await Promise.all([personName(request.auth), db.doc(`classes/${classId}/students/${studentId}`).get()]) : [null, null]
  const ref = db.doc(`${isExam ? 'examResults' : 'progress'}/${progressId(studentId, lessonId)}`)
  // A recorded comment (REQ-5.13, D-67) is saved first; '' removes the one saved before.
  const teacherAudio = typeof audioData === 'string' && audioData ? await saveComment(studentId, lessonId, questionId, audioData) : audioData === '' ? '' : undefined
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists || !(snap.data().classIds || []).includes(classId)) throw new HttpsError('not-found', 'No such answer in this class.')
    const p = snap.data()
    // The student may have edited the answer since the grading page showed it (D-140): the grade and
    // marks are for the text the teacher saw, so a changed answer is refused and shown again.
    if (answerChanged(p.questions?.[questionId], seen)) throw new HttpsError('failed-precondition', 'answer-changed')
    const outcome = teacherScore(p.questions?.[questionId], score, comment, markup)
    if (outcome.invalid) throw new HttpsError('invalid-argument', 'invalid-grade')
    if (teacherAudio) outcome.state.teacherAudio = teacherAudio
    else if (teacherAudio === '') delete outcome.state.teacherAudio
    outcome.state.gradedBy = request.auth.uid
    outcome.state.gradedAt = Date.now()
    // A written or recorded comment with any grade, or full marks with corrections (D-143, D-149): a
    // message to the student, once for each set of corrections and comment and once for each new
    // recording, written in the same step as the grade.
    let note = null
    if (mayWrite && (outcome.state.graded || outcome.state.changedByTeacher)) {
      const corrections = correctionsOf(outcome.state.markup || '')
      const sig = createHash('sha256').update(JSON.stringify([corrections, (outcome.state.teacherComment || '').trim()])).digest('hex').slice(0, 16)
      // A recording the student wasn't told about yet, also one saved before the grade.
      const recorded = !!outcome.state.teacherAudio && outcome.state.teacherAudio !== outcome.state.notedAudio
      if (sig !== outcome.state.approvedNoteSig || recorded) {
        const v = p.version ? (await tx.get(db.doc(`lessons/${lessonId}/versions/${p.version}`))).data() : null
        const number = (v?.topics || []).flatMap((t) => t.blocks).filter((b) => b.type === 'question').findIndex((b) => b.id === questionId) + 1
        note = gradeNoteText(v?.details?.language || lesson.language || 'he', lesson.title || '', number || 0, corrections, outcome.state.teacherComment || '', { fullMarks: score === 1, recorded })
        if (note) outcome.state.approvedNoteSig = sig
        if (note && recorded) outcome.state.notedAudio = outcome.state.teacherAudio
      }
    }
    const questions = { ...p.questions, [questionId]: outcome.state }
    const grade = lessonGrade(questions, {}, (await removalsFor(p.classIds || [], lessonId)).questions)
    tx.update(ref, { questions, grade, updatedAt: FieldValue.serverTimestamp() })
    if (note) {
      // As a message from the teacher in the student's conversation with the class (REQ-5.16).
      const conv = db.doc(`conversations/${classId}__${studentId}`)
      tx.set(conv.collection('messages').doc(), { from: 'teacher', byUid: request.auth.uid, byName, text: note, about: { lessonId, lessonTitle: lesson.title || '', questionId, kind: 'approvedNote' }, at: FieldValue.serverTimestamp() })
      tx.set(conv, { classId, uid: studentId, studentName: studentSnap?.data()?.name || '', lastAt: FieldValue.serverTimestamp(), lastFrom: 'teacher', unreadByStudent: true, unreadByTeacher: false }, { merge: true })
    }
    return { state: outcome.state, grade, noteSent: !!note }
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

// Clears several red flags at once: a line or a hard-question card (REQ-5.42, D-147), with one note.
// All of them must be open flags of one class the teacher teaches.
export const clearFlags = onCallAgreed(async (request) => {
  const { flagIds, note } = request.data || {}
  if (!Array.isArray(flagIds) || !flagIds.length || flagIds.length > 200 || !flagIds.every(validId)) throw new HttpsError('invalid-argument', 'Missing flags.')
  const snaps = await db.getAll(...[...new Set(flagIds)].map((id) => db.doc(`flags/${id}`)))
  if (snaps.some((x) => !x.exists)) throw new HttpsError('not-found', 'No such flag.')
  const classIds = new Set(snaps.map((x) => x.data().classId))
  if (classIds.size !== 1) throw new HttpsError('invalid-argument', 'Flags of one class only.')
  await requireClassTeacher(request.auth, [...classIds][0])
  const text = typeof note === 'string' ? note.trim().slice(0, 1000) : ''
  const batch = db.batch()
  for (const x of snaps) if (x.data().open !== false) batch.update(x.ref, { open: false, clearedAt: FieldValue.serverTimestamp(), clearedBy: request.auth.uid, clearNote: text || null })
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

// ---------------------------------------------------------------------------------------------
// Priority 2: sending back, teacher notes, the full student page (REQ-5.14, 5.25, 5.28, D-59).
//
//   sendBack({ classId, lessonId, studentId, mode, questionIds, note })   for review or corrections
//   readComments({ lessonId })                                          the student has read them
//   addNote({ classId, studentId, text })                               a private teacher note
//   studentDetails({ classId, studentId })                              not yet mastered, notes

export const sendBack = onCallAgreed(async (request) => {
  const { classId, lessonId, studentId, mode, questionIds, note, mustReturn = true, seen, questionComment } = request.data || {}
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
    if (ids.length === 1 && answerChanged(p.questions?.[ids[0]], seen)) throw new HttpsError('failed-precondition', 'answer-changed')
    const r = sendBackForCorrections(p, ids, topicOf)
    // From the grading page, the comment is this answer's own (D-139): it is saved with the answer in
    // the same step, and a comment the teacher deleted is gone.
    if (questionComment === true && r.sent.length === 1) {
      const list = r.history[r.sent[0]]
      const last = { ...list[list.length - 1] }
      if (text) last.teacherComment = text
      else delete last.teacherComment
      list[list.length - 1] = last
    }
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

// Saves a teacher's recorded comment (REQ-5.13), sent as base64, and returns its private link.
async function saveComment(studentId, lessonId, questionId, base64) {
  const data = Buffer.from(base64, 'base64')
  if (!data.length || data.length > 2 * 1024 * 1024) throw new HttpsError('invalid-argument', 'invalid-audio')
  const { type, ext } = audioFormat(data)
  const file = getStorage().bucket().file(`comments/${studentId}/${lessonId}/${questionId}/${Date.now()}.${ext}`)
  await file.save(data, { contentType: type, metadata: { metadata: { firebaseStorageDownloadTokens: randomUUID() } } })
  return privateLink(file)
}

// The class's "Open questions to grade" tab (REQ-5.41, Gil 2026-12-15): every question with answers
// waiting for the teacher's grade, by lesson in the class's order, with how many wait.
export const classToGrade = onCallAgreed(async (request) => {
  const classId = request.data?.classId
  const { ref, data } = await requireClassTeacher(request.auth, classId)
  const [work, students] = await Promise.all([classWork(ref), classStudents(ref)])
  const current = students.filter((s) => !s.removed)
  const exams = new Set(Object.keys(work.lessons).filter((l) => work.lessons[l].type === 'exam'))
  const progress = await progressMap(current.flatMap((s) => work.givenTo(s.id).lessonIds.map((l) => [s.id, l])), exams, classId)
  // Count the waiting answers by lesson and question.
  const waiting = {}
  // The lesson versions the students have, so questions of older versions get their number too.
  const versionsOf = {}
  for (const s of current) {
    for (const l of work.givenTo(s.id).lessonIds) {
      const pr = progress[progressId(s.id, l)]
      if (pr?.version) (versionsOf[l] ??= new Set()).add(pr.version)
      for (const q of waitingAnswers(pr)) {
        waiting[l] ??= {}
        waiting[l][q] = (waiting[l][q] || 0) + 1
      }
    }
  }
  // The class's lesson order: its courses, then lessons given on their own.
  const order = [...new Set([...work.courses.flatMap((c) => c.order), ...work.assignments.flatMap((a) => a.lessonIds || [])])]
  const lessonIds = Object.keys(waiting).sort((a, b) => order.indexOf(a) - order.indexOf(b))
  const lessonSnaps = lessonIds.length ? await db.getAll(...lessonIds.map((l) => db.doc(`lessons/${l}`))) : []
  const lessons = []
  for (const [i, l] of lessonIds.entries()) {
    const lesson = lessonSnaps[i].data()
    // The questions' numbers and text, numbered as on the grading page: the current version's
    // questions first, then those found only in older versions the students have.
    const versions = lesson ? [...new Set([lesson.currentVersion, ...(versionsOf[l] || [])])] : []
    const all = []
    for (const ver of versions) {
      const v = (await db.doc(`lessons/${l}/versions/${ver}`).get()).data()
      for (const b of (v?.topics || []).flatMap((t) => t.blocks)) if (b.type === 'question' && !all.some((x) => x.id === b.id)) all.push(b)
    }
    const questions = Object.entries(waiting[l])
      .map(([id, count]) => {
        const n = all.findIndex((b) => b.id === id)
        return { id, number: n >= 0 ? n + 1 : null, prompt: n >= 0 ? String(all[n].prompt || '').replace(/\s+/g, ' ').slice(0, 160) : '', count }
      })
      .sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9))
    lessons.push({ lessonId: l, title: lesson?.title || l, language: lesson?.language || 'he', questions })
  }
  return { name: data.name, color: data.color || '#0E6B73', element: validElement(data.element), lessons }
})
