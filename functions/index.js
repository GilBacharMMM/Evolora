// Evolora checking service (system-design 5, D-17). Runs in Google Cloud, in Israel (me-west1).
// Students' browsers never hold a correct answer, hint or solution before they have earned it.
//
// Each file in services/ holds the functions for one job (system-design 9.1); this file only lists
// them, so Google Cloud finds every function. Rules with no database reading live in the files
// next to this one (check.js, dashboard.js, levels.js, ...) and in shared/, which the website uses too.

export * from './services/lessons.js'
export * from './services/classes.js'
export * from './services/following.js'
export * from './services/exams.js'
export * from './services/messages.js'
export * from './services/recordings.js'
export * from './services/terms.js'
export * from './services/email.js'
export * from './services/comments.js'
export * from './services/courseEditor.js'
export * from './services/readAloud.js'
export * from './services/courseView.js'
