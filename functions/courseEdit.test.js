// The course editor's rules (REQ-4.38, D-123): related lessons by name, adding, moving, removing
// and searching. The rules live in the website (web/src/courseEdit.ts). Run: npm test (in this folder)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addBack, addLesson, canStandAlone, matchesSearch, moveLine, relatedLessons, removedRelated, removeLine, removeUnder } from '../web/src/courseEdit.ts'

const L = (id, type, extra = {}) => ({ id, title: id, type, ...extra })
const lessons = [
  L('oxygen-teaching-he-1', 'teaching', { title: 'חמצן', tags: ['גזים', 'נשימה'], description: 'למה החמצן חשוב' }),
  L('oxygen-practice-he-2', 'practice'),
  L('oxygen-practice-he-1', 'practice'),
  L('oxygen-materials-he-1', 'materials'),
  L('oxygen-summary-he-1', 'summary'),
  L('oxygen-exam-he-1', 'exam'),
  L('oxygen-teaching-en-1', 'teaching'),
  L('oxygen-practice-en-1', 'practice'),
  L('great-oxygen-teaching-he-1', 'teaching'),
  L('circles-teaching-he-1', 'teaching'),
  L('circles-summary-he-1', 'summary'),
]

test('related lessons are known by name: same topic and language, summary, practice, materials last', () => {
  assert.deepEqual(relatedLessons('oxygen-teaching-he-1', lessons), {
    under: ['oxygen-summary-he-1', 'oxygen-practice-he-1', 'oxygen-practice-he-2', 'oxygen-materials-he-1'],
    exams: ['oxygen-exam-he-1'],
  })
  // Another language or a longer topic name is not related.
  assert.deepEqual(relatedLessons('oxygen-teaching-en-1', lessons), { under: ['oxygen-practice-en-1'], exams: [] })
  assert.deepEqual(relatedLessons('great-oxygen-teaching-he-1', lessons), { under: [], exams: [] })
})

test('adding a teaching lesson brings its related lessons, and its exam on a line of its own', () => {
  const lines = addLesson([], lessons[0], lessons)
  assert.deepEqual(lines, [
    { lessonId: 'oxygen-teaching-he-1', practice: ['oxygen-summary-he-1', 'oxygen-practice-he-1', 'oxygen-practice-he-2', 'oxygen-materials-he-1'] },
    { lessonId: 'oxygen-exam-he-1', practice: [] },
  ])
  // Adding it again changes nothing.
  assert.equal(addLesson(lines, lessons[0], lessons), lines)
})

test('a related lesson already in the course is not brought twice', () => {
  const lines = addLesson([], L('oxygen-practice-he-2', 'practice'), lessons)
  assert.deepEqual(addLesson(lines, lessons[0], lessons)[1].practice, ['oxygen-summary-he-1', 'oxygen-practice-he-1', 'oxygen-materials-he-1'])
})

test('practice lessons and exams stand alone; summaries and teaching materials do not', () => {
  assert.deepEqual(addLesson([], L('oxygen-practice-he-1', 'practice'), lessons), [{ lessonId: 'oxygen-practice-he-1', practice: [] }])
  assert.deepEqual(addLesson([], L('oxygen-exam-he-1', 'exam'), lessons), [{ lessonId: 'oxygen-exam-he-1', practice: [] }])
  assert.deepEqual(addLesson([], L('oxygen-summary-he-1', 'summary'), lessons), [])
  assert.equal(canStandAlone('materials'), false)
})

test('moving a line takes the lessons under it along', () => {
  const lines = [
    { lessonId: 'A', practice: ['A1'] },
    { lessonId: 'B', practice: [] },
    { lessonId: 'C', practice: ['C1', 'C2'] },
  ]
  assert.deepEqual(moveLine(lines, 2, 0).map((l) => l.lessonId), ['C', 'A', 'B'])
  assert.deepEqual(moveLine(lines, 2, 0)[0].practice, ['C1', 'C2'])
  assert.deepEqual(moveLine(lines, 0, 1).map((l) => l.lessonId), ['B', 'A', 'C'])
  assert.equal(moveLine(lines, 0, 3), lines)
  assert.deepEqual(removeLine(lines, 1).map((l) => l.lessonId), ['A', 'C'])
})

test('a removed related lesson can be added back, in its usual place', () => {
  let lines = addLesson([], lessons[0], lessons)
  lines = removeUnder(lines, 0, 'oxygen-practice-he-1')
  lines = removeUnder(lines, 0, 'oxygen-summary-he-1')
  assert.deepEqual(lines[0].practice, ['oxygen-practice-he-2', 'oxygen-materials-he-1'])
  assert.deepEqual(removedRelated(lines, 0, lessons), ['oxygen-summary-he-1', 'oxygen-practice-he-1'])
  lines = addBack(lines, 0, 'oxygen-practice-he-1', lessons)
  assert.deepEqual(lines[0].practice, ['oxygen-practice-he-1', 'oxygen-practice-he-2', 'oxygen-materials-he-1'])
  lines = addBack(lines, 0, 'oxygen-summary-he-1', lessons)
  assert.deepEqual(lines[0].practice, ['oxygen-summary-he-1', 'oxygen-practice-he-1', 'oxygen-practice-he-2', 'oxygen-materials-he-1'])
  assert.deepEqual(removedRelated(lines, 0, lessons), [])
})

test('the search finds words in the title, tags and short description', () => {
  assert.equal(matchesSearch(lessons[0], ''), true)
  assert.equal(matchesSearch(lessons[0], 'חמצן'), true)
  assert.equal(matchesSearch(lessons[0], 'נשימה'), true)
  assert.equal(matchesSearch(lessons[0], 'חשוב'), true)
  assert.equal(matchesSearch(lessons[0], 'חמצן נשימה'), true)
  assert.equal(matchesSearch(lessons[0], 'חמצן מעגל'), false)
  assert.equal(matchesSearch(L('x', 'teaching', { title: 'Present Simple' }), 'present SIMPLE'), true)
})

test('a practice lesson or exam on a line of its own opens in its turn (Gil, REQ-5.8)', async () => {
  const { orderStatuses } = await import('../web/src/courseOrder.ts')
  // teaching A with practice A1, then practice P on its own, then teaching B
  const items = [
    { lessonId: 'A', practice: [{ lessonId: 'A1', type: 'practice' }] },
    { lessonId: 'P', practice: [] },
    { lessonId: 'B', practice: [] },
  ]
  const st = (order, finished) => Object.fromEntries(orderStatuses(items, order, new Set(finished), new Set()))
  assert.equal(st('oneByOne', ['A']).P, 'locked')
  assert.equal(st('oneByOne', ['A', 'A1']).P, 'open')
  assert.equal(st('oneByOne', ['A', 'A1']).B, 'locked')
  assert.equal(st('paired', []).P, 'locked')
  assert.equal(st('paired', ['A']).P, 'open')
  assert.equal(st('paired', ['A']).B, 'locked')
  assert.equal(st('any', []).P, 'open')
})

test('a line can be switched to optional and back, and the course keeps it (REQ-5.38, D-131)', async () => {
  const { setOptional } = await import('../web/src/courseEdit.ts')
  const { buildCourse } = await import('./courses.js')
  const lines = [{ lessonId: 'oxygen-teaching-he-1', practice: ['oxygen-practice-he-1'] }]
  const on = setOptional(lines, 0, true)
  assert.equal(on[0].optional, true)
  assert.deepEqual(setOptional(on, 0, false), lines)
  const lessons = { 'oxygen-teaching-he-1': { title: 'T', type: 'teaching' }, 'oxygen-practice-he-1': { title: 'P', type: 'practice' } }
  const built = buildCourse({ title: 'x', items: on }, lessons)
  assert.equal(built.course.items[0].optional, true)
  assert.equal(buildCourse({ title: 'x', items: lines }, lessons).course.items[0].optional, undefined)
})
