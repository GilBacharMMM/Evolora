// Saving a course from the course editor (REQ-4.38, D-123), and what classes that have the course
// get (REQ-4.10, D-72). Run: npm test (in this folder)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assignmentLessons, buildCourse, namedLessons, newCourseId, validCourseId } from './courses.js'

const lessons = {
  T1: { title: 'Teaching 1', type: 'teaching', language: 'he', subject: 'מדעים', grade: 7 },
  S1: { title: 'Summary 1', type: 'summary' },
  P1: { title: 'Practice 1', type: 'practice' },
  P2: { title: 'Practice 2', type: 'practice' },
  M1: { title: 'Materials 1', type: 'materials' },
  E1: { title: 'Exam 1', type: 'exam' },
  T2: { title: 'Teaching 2', type: 'teaching', language: 'en' },
}

test('a course is built with titles and types, in order, with materials last under its teaching lesson', () => {
  const r = buildCourse({ title: '  כימיה  ', description: 'קורס', items: [{ lessonId: 'T1', practice: ['M1', 'P1', 'S1'] }, { lessonId: 'E1' }, { lessonId: 'P2', practice: [] }] }, lessons)
  assert.equal(r.ok, true)
  assert.equal(r.course.title, 'כימיה')
  assert.equal(r.course.public, false)
  assert.deepEqual(r.course.items[0].practice.map((p) => p.lessonId), ['S1', 'P1', 'M1'])
  assert.deepEqual(r.course.items.map((it) => it.kind), ['teaching', 'exam', 'practice'])
  assert.deepEqual(r.course.lessonIds, ['T1', 'S1', 'P1', 'M1', 'E1', 'P2'])
  assert.deepEqual(r.course.items[1], { lessonId: 'E1', title: 'Exam 1', type: 'exam', kind: 'exam', practice: [] })
  // Language, subject and grade from the first lesson.
  assert.equal(r.course.language, 'he')
  assert.equal(r.course.grade, 7)
})

test('a new empty course needs only a title', () => {
  const r = buildCourse({ title: 'New', description: '' }, lessons)
  assert.equal(r.ok, true)
  assert.deepEqual(r.course.items, [])
  assert.equal(r.course.language, null)
  assert.equal(buildCourse({ title: ' ' }, lessons).reason, 'noTitle')
  assert.equal(buildCourse({ title: 'x'.repeat(121) }, lessons).reason, 'titleTooLong')
  assert.equal(buildCourse({ title: 'New', public: true }, lessons).course.public, true)
})

test('wrong courses are refused', () => {
  const bad = (items) => buildCourse({ title: 'x', items }, lessons)
  assert.equal(bad([{ lessonId: 'nope' }]).reason, 'noSuchLesson')
  assert.equal(bad([{ lessonId: 'S1' }]).reason, 'notOnItsOwn')
  assert.equal(bad([{ lessonId: 'M1' }]).reason, 'notOnItsOwn')
  assert.equal(bad([{ lessonId: 'T1', practice: ['T2'] }]).reason, 'notUnder')
  assert.equal(bad([{ lessonId: 'T1', practice: ['E1'] }]).reason, 'notUnder')
  assert.equal(bad([{ lessonId: 'P1', practice: ['P2'] }]).reason, 'onlyUnderTeaching')
  assert.equal(bad([{ lessonId: 'T1', practice: ['P1'] }, { lessonId: 'P1' }]).reason, 'twice')
  assert.equal(bad('x').reason, 'badItems')
})

test('classes that have the course get added lessons in the new order; removed ones stay', () => {
  assert.equal(assignmentLessons(['A', 'B'], ['A', 'B']), null)
  assert.deepEqual(assignmentLessons(['A', 'N', 'B'], ['A', 'B']), ['A', 'N', 'B'])
  assert.deepEqual(assignmentLessons(['B', 'A'], ['A', 'B']), ['B', 'A'])
  assert.deepEqual(assignmentLessons(['A'], ['A', 'B']), null)
  assert.deepEqual(assignmentLessons(['A', 'C'], ['A', 'B']), ['A', 'C', 'B'])
  assert.deepEqual(assignmentLessons(['A'], undefined), ['A'])
})

test('course names', () => {
  assert.match(newCourseId(), /^course-[0-9a-z]{6}$/)
  assert.equal(validCourseId('chemistry-grade-7'), true)
  assert.equal(validCourseId('a/b'), false)
  assert.equal(validCourseId(''), false)
  assert.deepEqual(namedLessons([{ lessonId: 'T1', practice: ['P1', 3] }, null, { lessonId: 'E1' }]), ['T1', 'P1', 'E1'])
})
