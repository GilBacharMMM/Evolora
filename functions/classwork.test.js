// The shared rules for which lessons a student may open (D-133), used by the student's pages and by
// the checking service: course order, due date locks, lessons sent back to go over first, and exams
// that lock their class or all of Evolora (REQ-5.8, 5.9, 5.14, 5.23). Run: npm test (in this folder)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyLocks, classLessons, lessonAccess, NO_PROGRESS } from './shared/classwork.ts'

const NOW = 1_000_000
const course = {
  id: 'c1',
  title: 'Course',
  language: 'he',
  items: [
    { lessonId: 'A', title: 'A', type: 'teaching', practice: [{ lessonId: 'A1', title: 'A1', type: 'practice' }] },
    { lessonId: 'B', title: 'B', type: 'teaching', practice: [] },
  ],
}
const lessons = {
  X: { title: 'X', type: 'teaching', language: 'he' },
  E: { title: 'E', type: 'exam', language: 'he' },
}
const courseAssignment = (extra = {}) => ({ kind: 'course', courseId: 'c1', lessonIds: ['A', 'A1', 'B'], order: 'oneByOne', createdAt: 1, ...extra })

function build(classes, progress = {}) {
  const out = classes.map(({ id, assignments, openedEarly = [] }) => ({
    id,
    ...classLessons({
      uid: 's1',
      now: NOW,
      assignments,
      openedEarly: new Set(openedEarly),
      courses: { c1: course },
      lessons,
      progressOf: (l) => ({ ...NO_PROGRESS, ...(progress[l] || {}) }),
      skipped: new Set(),
      optional: new Set(),
    }),
  }))
  applyLocks(out)
  return out
}

test('course order: B is locked until A and A1 are finished, then open', () => {
  assert.equal(lessonAccess(build([{ id: 'k', assignments: [courseAssignment()] }]), 'B', NOW).access, 'locked')
  const done = { A: { finished: true, started: true }, A1: { finished: true, started: true } }
  assert.equal(lessonAccess(build([{ id: 'k', assignments: [courseAssignment()] }], done), 'B', NOW).access, 'open')
})

test('a lesson opened early or already started is open whatever comes before it', () => {
  assert.equal(lessonAccess(build([{ id: 'k', assignments: [courseAssignment()], openedEarly: ['B'] }]), 'B', NOW).access, 'open')
  assert.equal(lessonAccess(build([{ id: 'k', assignments: [courseAssignment()] }], { B: { started: true } }), 'B', NOW).access, 'open')
})

test('due date with "lock": an unfinished lesson past its date is locked, a finished one is not', () => {
  const a = courseAssignment({ order: 'any', due: NOW - 10, afterDue: 'lock' })
  const r = lessonAccess(build([{ id: 'k', assignments: [a] }]), 'A', NOW)
  assert.equal(r.access, 'locked')
  assert.equal(r.lockedByDue, true)
  assert.equal(lessonAccess(build([{ id: 'k', assignments: [a] }], { A: { finished: true, started: true } }), 'A', NOW).access, 'open')
  assert.equal(lessonAccess(build([{ id: 'k', assignments: [{ ...a, afterDue: 'reduce' }] }]), 'A', NOW).access, 'open', '"reduce" never locks')
})

test('sent back to go over first: lessons not started in the course are locked', () => {
  const a = courseAssignment({ order: 'any' })
  const progress = { A: { started: true, finished: true, notes: 'review', notesMust: true } }
  const r = lessonAccess(build([{ id: 'k', assignments: [a] }], progress), 'B', NOW)
  assert.equal(r.access, 'locked')
  assert.equal(r.lockedByNotes, true)
  assert.equal(lessonAccess(build([{ id: 'k', assignments: [a] }], { ...progress, B: { started: true } }), 'B', NOW).access, 'open', 'started stays open')
  assert.equal(lessonAccess(build([{ id: 'k', assignments: [a] }], { A: { ...progress.A, notesMust: false } }), 'B', NOW).access, 'open', 'at their own time')
})

test('an exam with a lock: only the exam opens, in its class or in all of Evolora', () => {
  const exam = (lock) => ({ kind: 'lessons', courseId: null, lessonIds: ['E'], examStart: NOW - 5, examEnd: NOW + 5, examLock: lock, createdAt: 2 })
  const single = { kind: 'lessons', courseId: null, lessonIds: ['X'], createdAt: 1 }
  // Lock the class: the class's other lessons are locked; another class's lessons are not.
  let classes = build([{ id: 'k', assignments: [single, exam('class')] }, { id: 'm', assignments: [courseAssignment({ order: 'any' })] }])
  assert.equal(lessonAccess(classes, 'X', NOW).lockedByExam, true)
  assert.equal(lessonAccess(classes, 'A', NOW).access, 'open')
  assert.equal(lessonAccess(classes, 'E', NOW).access, 'open')
  // Lock all of Evolora: everything else is locked, finished lessons too, and messages close.
  classes = build([{ id: 'k', assignments: [single, exam('all')] }, { id: 'm', assignments: [courseAssignment({ order: 'any' })] }], { A: { finished: true, started: true } })
  assert.equal(lessonAccess(classes, 'A', NOW).lockedByExam, true)
  assert.equal(classes.every((c) => c.lockedAll), true)
  // After the window, nothing is locked.
  classes = build([{ id: 'k', assignments: [single, { ...exam('all'), examEnd: NOW - 1 }] }])
  assert.equal(lessonAccess(classes, 'X', NOW).access, 'open')
  // A submitted exam doesn't lock anything.
  classes = build([{ id: 'k', assignments: [single, exam('all')] }], { E: { finished: true, started: true } })
  assert.equal(lessonAccess(classes, 'X', NOW).access, 'open')
})

test('a lesson given by two classes is open if it is open in either', () => {
  const classes = build([
    { id: 'k', assignments: [courseAssignment()] },
    { id: 'm', assignments: [courseAssignment({ order: 'any' })] },
  ])
  assert.equal(lessonAccess(classes, 'B', NOW).access, 'open')
})
