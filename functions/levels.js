// Lesson levels (REQ-4.32, D-109), kept apart from the cloud plumbing so they can be tested.
// A lesson's level is saved by the loading program in lessonLevels/{lessonId}, never in the lesson
// itself, as students can read lessons and must never learn a lesson's level (REQ-5.18).

// Every student starts at level 2 in each class, until a teacher changes it (REQ-5.18). The
// checking service and Claude's tools read levels with this rule, so a report never counts a
// student whose level wasn't set as level 1.
export const START_LEVEL = 2

// A student's level in a class from their classes/{classId}/levels/{uid} document.
export function studentLevelOf(data) {
  return data && [1, 2, 3].includes(data.level) ? data.level : START_LEVEL
}

// A lesson's level from its lessonLevels document: 2 or 3, otherwise 1 (no level written, D-109).
export function lessonLevelOf(data) {
  return data && [2, 3].includes(data.level) ? data.level : 1
}

// Whether the class gave this lesson to the student by name, on its own (not as part of a course):
// then it reaches them whatever their level (Gil, D-109).
export function givenByName(assignments, uid, lessonId) {
  return (assignments || []).some((a) => a.kind !== 'course' && !a.everyone && (a.studentIds || []).includes(uid) && (a.lessonIds || []).includes(lessonId))
}

// Whether a lesson is skipped for a student in a class (REQ-4.32): above their level, not given
// to them by name, and not started (a started lesson stays when their level goes down, so no work
// is lost).
export function notForLevel({ lessonLevel, studentLevel, byName, started }) {
  return lessonLevel > 1 && studentLevel < lessonLevel && !byName && !started
}

// The level that decides which questions a student sees inside a lesson (REQ-6.10): their own,
// but never below the lesson's, so a student given a harder lesson by name still has questions.
export function questionLevel(studentLevel, lessonLevel) {
  return Math.max(studentLevel, lessonLevel || 1)
}

// A course's lessons in order without the ones skipped for the student (REQ-5.8): the next lesson
// opens as if the skipped one weren't there.
export function orderWithout(order, skipped) {
  return skipped && skipped.size ? order.filter((l) => !skipped.has(l)) : order
}

// Level 3 lessons are optional (REQ-4.32, D-120): they may be skipped, don't count for the course
// being done, are never late, and an unfinished one has no number and doesn't lower the average.
export function isOptionalLevel(level) {
  return level === 3
}

// How an optional (level 3) lesson shows on the dashboard (D-120, D-121): its own cell when the
// student finished it; otherwise "excused" when the teacher excused them, or "not done" with no number.
export function optionalCell(cell, excuse) {
  if (cell.kind !== 'notDone') return cell
  return excuse ? { kind: 'excused', percent: null, hidden: excuse.hide === true } : { kind: 'optionalNotDone', percent: null }
}

// The red flags to raise for level 3 lessons not finished by their due date (D-120): one per student
// and lesson, ever, so clearing it or taking back an excuse never raises it again; none for a lesson
// skipped because of the student's level, an excused one, or one with no due date.
// lessons: [{ uid, lessonId, due, finished, skipped, excused }]; flagged(uid, lessonId): a flag was raised before.
export function level3DueFlags(lessons, flagged, now) {
  return lessons.filter((l) => l.due && now > l.due && !l.finished && !l.skipped && !l.excused && !flagged(l.uid, l.lessonId))
}
