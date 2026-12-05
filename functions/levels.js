// Lesson levels (REQ-4.32, D-109), kept apart from the cloud plumbing so they can be tested.
// A lesson's level is saved by the loading program in lessonLevels/{lessonId}, never in the lesson
// itself, as students can read lessons and must never learn a lesson's level (REQ-5.18).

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
