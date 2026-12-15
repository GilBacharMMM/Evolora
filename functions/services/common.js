// Shared parts of the checking service (system-design 5, D-17): the database, the terms-of-use gate on every
// request, and helpers used by more than one file in this folder.

import { initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { setGlobalOptions } from 'firebase-functions/v2'
import { randomUUID } from 'node:crypto'
import { commonRemovals, judge, lessonGrade, NO_REMOVALS, receives, topicMinimum, examBlanks, validBlanks, examSort, validSort, withSortStarts } from '../check.js'
import { optionalLineLessons } from '../courses.js'
import { givenByName, isOptionalLevel, lessonLevelOf, notForLevel, questionLevel, studentLevelOf } from '../levels.js'
import { applyLocks, classLessons, lessonAccess, neededIds, NO_PROGRESS, progressFromSummary } from '../shared/classwork.ts'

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

// Questions the teachers removed for the student's classes (REQ-5.36, D-92). Saved per class
// and lesson in classes/{classId}/removals/{lessonId}. With several classes, only what was
// removed in all of them.
async function removalsFor(classIds, lessonId) {
  if (!classIds?.length) return NO_REMOVALS
  const snaps = await db.getAll(...classIds.map((c) => db.doc(`classes/${c}/removals/${lessonId}`)))
  return commonRemovals(snaps.map((s) => (s.exists ? s.data() : {})))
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
      return [c, studentLevelOf(s.exists ? s.data() : null)]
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
  const levelOf = Object.fromEntries(levels.docs.map((d) => [d.id, studentLevelOf(d.data())]))
  return list.docs
    .map((d) => ({ id: d.id, name: d.data().name || '', email: d.data().email || '', removed: d.data().removed === true, level: levelOf[d.id] ?? studentLevelOf(null) }))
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
  // Answers sent back for corrections are kept in history: the question is still the student's.
  const history = p.exists ? p.data().history || {} : {}
  // Each topic's minimum for the class, lowered when the teacher removed questions (REQ-5.36).
  const minimumByTopic = Object.fromEntries(v.topics.map((t) => [t.number, topicMinimum(t, minimum, removals)]))
  // Levels don't apply in exams. A question already answered stays (a level lowered later applies
  // from the next question). Questions removed for the class are hidden, answered or not (REQ-5.36).
  const byLevel = (b) => maxLevel < 3 && lesson.type !== 'exam' && !receives(b, maxLevel) && !answered[b.id] && !history[b.id]
  const hidden = v.topics.flatMap((t) => t.blocks.filter((b) => b.type === 'question' && (byLevel(b) || removals.questions.has(b.id))).map((b) => b.id))
  return { lesson, classIds, version, v, hidden, minimum, minimumByTopic }
}

// Firestore times become plain milliseconds, so the website gets numbers.
function plain(x) {
  if (x && typeof x.toMillis === 'function') return x.toMillis()
  if (Array.isArray(x)) return x.map(plain)
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, plain(v)]))
  return x
}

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
      return { classId: c, assignments, openedEarly: new Set(openings.map((o) => o.lessonId)), studentLevel: studentLevelOf(lv.exists ? lv.data() : null) }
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

const EXAM_GRACE_MS = 60 * 1000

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

// The kind of recording, read from its first bytes (REQ-11.1, D-84): Chrome, Edge and Firefox
// record WebM, Safari records MP4 (which Evolora names .m4a, the usual name for sound only).
export function audioFormat(data) {
  if (data.length > 12 && data.toString('latin1', 4, 8) === 'ftyp') return { type: 'audio/mp4', ext: 'm4a' }
  if (data.length > 4 && data.toString('latin1', 0, 4) === 'OggS') return { type: 'audio/ogg', ext: 'ogg' }
  return { type: 'audio/webm', ext: 'webm' }
}

async function requireAdmin(auth) {
  const staff = await requireTeacher(auth)
  if (staff.role !== 'admin') throw new HttpsError('permission-denied', 'For the system admin only.')
  return staff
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

export { db, progressId, termsCache, currentTermsVersion, requireTerms, onCallAgreed, removalsFor, lessonLevels, access, studentLesson, VERSION_CACHE_MS, versionCache, lessonVersion, findQuestion, requireTeacher, requireClassTeacher, personName, toMillis, validId, classWork, classStudents, progressMap, lessonForStudent, plain, studentClasses, requireOpen, examWindow, withSorting, examValue, submitExam, EXAM_GRACE_MS, privateLink, requireAdmin, queueAdminEmail }
