# Tools

Small programs Claude runs while working on Evolora. Gil doesn't need to run them.

| Tool | What it does | Requirement |
|---|---|---|
| `check-lesson.mjs` | Checks a lesson file before it is loaded: the lesson details and the folder name (always numbered from 1, D-81), that every block is a known type, image files and sources (also pictures inside questions, with a warning for a picture written right after a question, D-82), video sources, question answers, hints, solutions, check-again questions, levels, exam rules, and that every topic has enough questions. It lists errors (the lesson can't be loaded) and warnings (worth fixing). | REQ-4.24 |
| `load.mjs` | The loading program: runs the lesson check, then loads lessons and courses into a site. A course brings its lessons with it. An unchanged lesson is skipped; a changed one is saved as a new version. | REQ-4.24, 4.10 |
| `admin.mjs` | System admin tasks (D-47): make someone a teacher or system admin (and put teachers in a school, D-69), take the role away, list everyone with their role, add schools and list them, give a course to a whole class. | REQ-2.1, 2.2, 5.7 |
| `load-terms.mjs` | Checks the terms of use and the accessibility statement in the `terms` folder (Hebrew, Arabic and English, same version) and puts them on the test site. With `--agree-test-users`, marks every test user except Test Student 7 as agreed to that version (D-75). | REQ-10.8 |
| `test-terms.mjs` | End-to-end test of the terms of use: anyone can read them, nobody can fake agreeing, agreeing is saved, and a new version needs agreeing again. | REQ-10.8 |
| `test-corrections.mjs` | End-to-end test of correcting an open answer that was sent back: the last answer kept with its marks and comment, the new answer sent once, both on the grading page, and each sending back counted. | REQ-5.14, D-77 |
| `test-time.mjs` | End-to-end test of time on lessons and time away (counting, limits, "away a lot", the red flag, the class number) and of the class language. | REQ-5.33, 9.5 |
| `test-sent-back.mjs` | End-to-end test of the sent-back count: per lesson, per course, and the warning at the default number and at a number the teacher changes. | REQ-5.34 |
| `fill-student-5.mjs` | Test Student 5 finishes the Archimedes and circles teaching lessons with random answers (right first time, on the 2nd attempt, or wrong), through the checking service, so written and audio answers wait for grading. The reset runs it too. | REQ-12.6 |
| `test-student-5.mjs` | End-to-end test of Test Student 5's ready-made work: both lessons finished, answers waiting for the teacher, different after each filling. | REQ-12.6 |
| `set-teacher-passwords.mjs` | Gives the test teachers their own password (kept on this computer, never on GitHub), so the students-only test address can't be used to sign in as a teacher. Then rebuild and publish the test site. | REQ-12.8, D-71 |
| `code-alerts.mjs` | Class-code guessing alerts: `run` does the morning check at once (email to the system admins if anyone had to wait after 10 wrong codes, or the week that ended was unusual); `status` shows the weekly counts; on the test site, `fake-weeks` and `undo-fake` put in and take out made-up weekly numbers to try the weekly alert. | REQ-10.7, D-103 |
| `test-code-alerts.mjs` | End-to-end test of the guessing alerts: a test student who has to wait after 10 wrong codes is reported once, by name, and then forgotten; the weekly alert with made-up numbers; the real numbers put back. Needs email on and a system admin with a real address to see the emails. | REQ-10.7, D-103 |
| `teacher-email.mjs` | The teachers' daily email: `send <uid>` sends one teacher's email now; `prefs <uid>` shows their settings; on the test site, `test-inbox on` sends the test teachers' emails to the system admins (their addresses are made up). | REQ-5.31, D-104 |
| `test-teacher-email.mjs` | End-to-end test of the teachers' daily email: the Settings page's defaults and saving, only sensible values, students refused, sending Test Teacher 1's email now (links and the stop link), "stop" asks first and then turns it off, a wrong secret does nothing, off means no email. Puts the settings back. Needs email on to test sending. | REQ-5.31, D-104 |
| `reset-test-site.mjs` | Fills or resets the test site with the standard test data: test users, Test Class 7A with the demo lessons and demo courses, and Test English 7A (test students 1 to 3, in English) with the English course and the Test course. It prints both class codes. Test site only. | REQ-12.6 |
| `rename-lessons.mjs` | One-time move (done on the test site on 2026-12-05) of every record to the new lesson names with language codes. Without `--go` it only shows what would change. It keeps a copy of the records outside the project, copies first, checks, and only then deletes the old records. It needs the database rules to let the loading program write student work and red flags for the time of the move. | REQ-4.35, D-112 |
| `pull-out-lesson.mjs` | Pulls lessons out of the test site when their creator asks: takes them out of courses and the lessons given to classes, and deletes the lessons, their versions, answers, pictures, and the students' work and time on them. Without `--go` it only shows what would be removed. It keeps a copy of the records outside the project, refuses if a real student has work on them (unless Gil agreed: `--with-real-student-work`), and checks afterwards that nothing mentions them. The lesson files go to `pulled-out-lessons/`, which is never pushed. | REQ-4.24, D-119 |
| `run-tests.mjs` | Runs the automatic tests with one command: the quick checks (rules of the checking service and the website, the website's type check, the lesson check on every lesson), which GitHub also runs after every push; with `--e2e`, also every end-to-end test below on the test site (`--with-email` adds the two that send email). Programs that make up or wipe data refuse every site but the test site. | system-design 8.1 |
| `test-locks.mjs` | End-to-end test that the checking service refuses lessons the student's pages show as locked: by the course order, a due date that locks, and an exam that locks all of Evolora (messages too); a lesson opened early opens; teachers can still try lessons. Uses its own class and cleans up after itself. | REQ-3.4, D-133 |
| `test-checking.mjs` | End-to-end test of the checking service: answers real questions as test students (right, wrong, check-again, numbers, letters) and checks the scores and red flags. | REQ-4.16, 4.17, 4.22, 6.3 |
| `test-classes.mjs` | End-to-end test of classes: a teacher creates a class; students join with a good code, a mistyped code, a code of no class, a closed class and a new code; 10 wrong codes mean a wait; lessons given to the whole class and to one student; a student who joins later; finishing a lesson; removing a student while keeping their work. Cleans up after itself. | REQ-5.1, 5.2, 5.4, 5.6, 5.7, D-55 |
| `test-following.mjs` | End-to-end test of following a class: teacher home counts and To do list, the class dashboard and progress map, levels, grading an open answer with a comment, clearing a red flag with a note, opening a lesson early for 2 students, and the CSV file. Cleans up after itself. | REQ-5.27, 5.10, 5.24, 5.19, 5.20, 5.12, 5.13, 5.11 |
| `test-priority2.mjs` | End-to-end test of priority 2 features: grades shown or hidden per assignment, the "not yet mastered" list and clearing its flag, teacher notes (and that students can't read them), changing any score, sending back for corrections and for review, and "I've read the comments". Cleans up after itself. | REQ-5.22, 5.15, 5.14, 5.25, 5.28 |
| `test-due-dates.mjs` | End-to-end test of due dates: the yellow "late" status, 10 points off a lesson finished late, extending the date for one student, removing it, and that course order and due date settings reach the student. Cleans up after itself. | REQ-5.8, 5.9 |
| `test-levels.mjs` | End-to-end test of question levels (level 1, 2 and 3 students get the right questions; a higher question is refused; changing a level) and of a teacher trying a lesson (hint and second attempt, Show answer, nothing saved, students can't use it). Cleans up after itself. | REQ-4.18, 5.18, 6.10, 5.32 |
| `test-priority3.mjs` | End-to-end test of co-teachers (adding by email, "last change counts"), archiving a course, and a teacher changing a student's language. Cleans up after itself. | REQ-5.5, 5.21, 9.6 |
| `test-ask-teacher.mjs` | End-to-end test of a student asking the teacher about marked words in a lesson: the question reaches the conversation with the lesson's name, the marked words and the right place for the teacher and the student, counts as unread, and is refused for teachers, exams, and lessons or classes not given to the student. Cleans up after itself. | REQ-6.16 |
| `test-lesson-levels.mjs` | End-to-end test of lesson levels: gives a test-class lesson level 3 and Test Student 1 level 2 for the time of the test; checks the lesson is skipped for them and refused by the checking service, that a started lesson stays, that students can't read lesson levels, "not for this level" on the dashboard and in the lesson's results, that giving the lesson by name brings it back with questions and no level in what the student receives, and that raising and lowering the student's level brings it back and hides it again. Puts everything back. | REQ-4.32 |
| `test-optional-level3.mjs` | End-to-end test of optional level 3 lessons and excusing a student: makes a test-class lesson level 3 and Test Student 1 level 3 for the time of the test; checks the student gets it marked optional with no level in what they receive, "not done" with no number on the dashboard, not counted in the course position; with a due date in the past, one red flag (never two) and never late; clearing it with an excuse shows "excused" and takes it off the student's pages; taking the excuse back raises no new flag. Puts everything back. | REQ-4.32, REQ-5.19, D-120, D-121 |
| `test-optional-lines.mjs` | Optional lines in a course: giving accepts only the course's lines; an optional lesson is open, never late, raises no red flag; its grade shows to the teacher but stays out of the average; the student's course page shows it with the label "Optional", and the teacher unticks and ticks it on "Courses in the class" (Chrome). Uses the blanks test-only lesson and a test-only course, loaded and removed by the test. | REQ-5.38, D-131 |
| `test-match.mjs` | End-to-end test of matching questions with the verbs question in the present tenses practice lesson: incomplete or repeated answers refused, marks and locked lines after a wrong attempt, 5 attempts for 7 items, half marks on the 2nd attempt, the right pairs and a red flag when every attempt fails, trying and "Show answer" for teachers. Gives the lesson to the test students by name if needed, and cleans up. | REQ-4.33 |
| `test-sort.mjs` | End-to-end test of sorting questions with the Red Riding Hood story in the same lesson: each student's starting order (never the right one, the same every time), marks and locked sentences, 4 attempts for 6 sentences, half marks on the 2nd attempt, the right order and a red flag when every attempt fails, trying and "Show answer" for teachers. Cleans up. | REQ-4.34 |
| `test-summary.mjs` | End-to-end test of summary lessons with the circles summary: loaded with no questions and no level, listed under its teaching lesson, "not done" without a number, not counted in the course position or averages, done when the student presses Finish, and shown on the summary's own page. Cleans up after itself. | REQ-4.36, D-113 |
| `test-course-view.mjs` | Test of the course page's view choice: a first visit shows today's view, pressing the switch saves "summaries at the end" and it stays, visits are counted under the view shown, and switch presses are counted. Puts the test student's saved choice back afterwards. | REQ-6.19, D-148 |
| `report-course-view.mjs` | Gil's report on the course page's two views: for each class, students who opened a course page, split into never pressed, tried and went back (and how many of them after a visit with it on) and kept it; visits in each view and switch presses. Counts only, no names. | REQ-6.19, D-148 |
| `test-messages.mjs` | End-to-end test of messages: a student writes, both teachers of the class read and reply, the unread notices, and that other students, other teachers and people outside the class can't read or write. Cleans up after itself. | REQ-5.16, 10.2, 5.27 |
| `test-redo.mjs` | End-to-end test of redoing a lesson, with "redo counts" on (a worse redo lowers the grade) and off (the grade stays). Cleans up after itself. | REQ-6.5, 5.9 |
| `test-versions.mjs` | End-to-end test of lesson versions: a student who started keeps their version; a student who starts after a change gets the new one. Adds a changed version for a moment and puts the lesson back. | REQ-4.7 |
| `test-exams.mjs` | End-to-end test of exams with the demo exam: saving and changing answers, no lesson-style answers, submitting, results hidden until released, the same questions for every level, opening early, red flags, the time window closing and submitting by itself, and allowing a retake. Takes about a minute (it waits for a window to end). Cleans up after itself. | REQ-4.26, 5.23 |
| `test-audio.mjs` | End-to-end test of recorded answers and audio comments: saving into the student's own folder only, sound files only, size limit, sending, who can listen, and the teacher's recorded comment. Cleans up after itself. | REQ-6.6, 5.13 |
| `test-blanks.mjs` | End-to-end test of fill-in-the-blanks questions: nothing secret reaches students, forgiving typed checking, marks and locking, attempts, the red flag, and credit per blank in exams. Uses its own test-only lesson (`fixtures/blanks-test-teaching-he-1`), loaded and removed by the test. | REQ-4.30, D-78 |
| `test-word-swap.mjs` | Browser test in Chrome on the test site: in a word-list fill-in-the-blanks question, placed words swap, go back to the words, and are picked up again before checking, without using an attempt. Uses the blanks test-only lesson, loaded and removed by the test. | REQ-4.30, D-122 |
| `test-match-lines.mjs` | Browser test in Chrome on the test site: the lines of a matching question meet the items they connect at all four lesson text sizes. Uses the matching test-only lesson, loaded and removed by the test; puts Test Student 1's text size back. | REQ-4.33, REQ-6.17 |
| `test-flag-side.mjs` | Browser test in Chrome on the test site: on a student's page, pressing a red-flagged question opens the lesson beside the page at that question, and "Close the lesson" closes it. Gives Test Student 1 a red flag on the matching test-only lesson and removes the lesson, the work and the flag at the end. | REQ-5.40 |
| `test-sentback-comment.mjs` | Browser test in Chrome on the test site: a comment written when sending a written answer back for corrections shows at the question under "Your last answer was:", and stays after the new answer. Covers a comment sent only as the note and one sent from the grading page. Loads a test-only lesson for Test Student 6 and removes it and the work at the end. | REQ-5.14, D-139 |
| `test-grading-move.mjs` | Browser test in Chrome on the test site: on the grading page, the save and send-back buttons are on the grade's line, and after either succeeds the page moves on to the next answer to grade. Test Students 5 and 6 answer a test-only lesson; all is removed at the end. | REQ-5.12 |
| `test-edit-answer.mjs` | Browser test in Chrome on the test site: a written answer can be edited again and again until the teacher checks it; then the button is gone and the service refuses. Test Student 6 on a test-only lesson; all is removed at the end. | REQ-4.4, D-140 |
| `test-to-grade.mjs` | Browser test in Chrome on the test site: the class's "Open questions to grade" tab lists a question with answers waiting and how many; pressing it opens the grading page at that question; once graded, it leaves the list. Test Students 5 and 6 on a test-only lesson; all is removed at the end. | REQ-5.41 |
| `test-level-lowered.mjs` | Test on the test site's checking service: a level lowered while a student is in the middle of a question applies from the next question; the second try of a started level 2 question is accepted, a new level 2 question is refused. Test Student 6 on a test-only lesson; restores the student's level and removes everything at the end. | REQ-5.18 |
| `test-grading-changed.mjs` | Browser test, Chrome on the test site: when the student edits an answer after the grading page loaded it, saving the grade is refused, the new answer is shown and nothing is saved; a comment the teacher deleted before sending back doesn't reach the student. Test Students 5 and 6; all removed at the end. | REQ-5.12, REQ-5.14, D-139, D-140 |
| `test-grading-open-only.mjs` | Browser test, Chrome on the test site: the grading page shows only answers still to check; the arrows skip graded and sent-back answers, "Show checked answers too" brings graded ones back, and the page says when all are checked. Test Students 4-6; all removed at the end. | REQ-5.12 |
| `test-approved-note.mjs` | Test on the test site: saving 100% with a spelling correction and a comment, or any lower grade with a comment (D-149), sends the student a private message (approval sentence, lesson and question, wrong and right word, comment) shown on their class page; saving again unchanged or below 100% sends nothing. Test Student 6; the test's messages removed and the conversation restored at the end. | REQ-5.12, D-143 |
| `test-read-aloud.mjs` | Browser test in Chrome on the test site: in a lesson with `read aloud: yes`, only long passages get a Read aloud button, which plays the passage, and presses are counted. Loads a test-only lesson and removes it at the end. | REQ-6.18 |
| `test-removals.mjs` | End-to-end test of removing questions for a class: removed questions are hidden and refused, answers stop counting and count again when brought back, topic minimums drop, replacement questions, finishing a lesson, exams lock once started, other teachers and students can't change or read it. Uses its own test-only lessons (`fixtures/removal-test-*`), loaded and removed by the test. | REQ-5.36, D-92 |
| `test-comments.mjs` | End-to-end test of teachers' comments on lessons: sending, the admin's inbox and marks, the teacher seeing the mark, and that students and other teachers can't read or change comments; no email while the email service is off. Removes its own comments. Needs Test Admin. | REQ-4.27, D-93 |
| `test-drag.mjs` | End-to-end test of drag-and-drop questions: what students can read holds no answers, every place needs a card, attempts by the number of cards, right cards marked and locked, the hint, grades of full, half and a quarter, the red flag when every attempt fails, and a teacher trying it. | REQ-4.12, D-70 |
| `lib/screen-test-data.mjs` | Used by the screen tests: puts only the test data they use into a known state, and puts the test users' languages and class settings back afterwards (D-80). | system-design 8.1 |
| `lib/openings.mjs` | Used by end-to-end tests on the test class: opens a lesson early for the test's students, so a course that runs in order does not lock it, and removes the opening afterwards (D-133). | system-design 8.1 |
| `test-permissions.mjs` | Automatic permission tests: signs in as test users and checks that what must be blocked is blocked (for example, a student reading the correct answers). | REQ-3.4, 10.1, 10.3 |

`check-lesson.mjs` also checks course files (`courses/<name>.md`): every listed lesson must exist, have the matching type (teaching, practice or exam), and pass the lesson check.

```
node tools/check-lesson.mjs lessons/circles-teaching-he-1
node tools/check-lesson.mjs courses/circles-demo.md

node tools/load.mjs courses/circles-demo.md               (loads the course and its lessons into the test site)
node tools/load.mjs --skip-images lessons/circles-teaching-he-1 (only while file storage isn't switched on)

node tools/admin.mjs add-school ort-rehovot "Ort Rehovot"
node tools/admin.mjs add-teacher someone@gmail.com "Name" --school ort-rehovot
node tools/admin.mjs set-school someone@gmail.com ort-rehovot
node tools/admin.mjs schools
node tools/admin.mjs remove-teacher someone@gmail.com
node tools/admin.mjs people
node tools/admin.mjs open circles-demo test-class

node tools/reset-test-site.mjs
node tools/test-permissions.mjs
node tools/test-checking.mjs
node tools/test-classes.mjs
node tools/test-following.mjs
node tools/test-priority2.mjs
node tools/test-due-dates.mjs
node tools/test-levels.mjs
node tools/test-priority3.mjs
node tools/test-messages.mjs
node tools/test-ask-teacher.mjs
node tools/test-lesson-levels.mjs
node tools/test-optional-level3.mjs
node tools/test-optional-lines.mjs
node tools/test-match.mjs
node tools/test-sort.mjs
node tools/test-redo.mjs
node tools/test-versions.mjs
node tools/test-exams.mjs
node tools/test-audio.mjs
node tools/test-drag.mjs
node tools/test-blanks.mjs
node tools/test-word-swap.mjs
node tools/test-match-lines.mjs
node tools/test-flag-side.mjs
node tools/test-sentback-comment.mjs
node tools/test-grading-move.mjs
node tools/test-edit-answer.mjs
node tools/test-to-grade.mjs
node tools/test-level-lowered.mjs
node tools/test-grading-changed.mjs
node tools/test-grading-open-only.mjs
node tools/test-approved-note.mjs
node tools/test-read-aloud.mjs
node tools/test-removals.mjs
node tools/test-comments.mjs
node tools/test-terms.mjs
node tools/test-sent-back.mjs
node tools/test-time.mjs
node tools/test-student-5.mjs
node tools/test-corrections.mjs
```

**Screen tests (system-design 8.1, D-80).** A robot opens a browser at a Chromebook size and goes through the main flows on the test site in Hebrew, Arabic and English, in Google Chrome, Microsoft Edge, Firefox and WebKit (Safari's engine) (REQ-11.1, D-84): a student going through the Archimedes lesson, the terms of use coming first, joining a class with its code, and a teacher grading an open answer. On every screen it checks for text in the wrong language, the page direction, console errors, sideways scrolling, statuses shown only by colour (REQ-9.1, 9.2, 11.1, 12.3) and accessibility: WCAG 2.0 A and AA with axe-core, text of at least 15 pixels, the page at 200%, and the keyboard (REQ-12.9). They live in `tests/screens` (run `npm install` and `npx playwright-core install firefox webkit` there once; Chrome and Edge must be installed on this computer). The report with screenshots is `tests/screens/out/report.html`. A run in all four browsers takes about an hour.

```
cd tests/screens
npm test                      (all four browsers, all three languages)
npm test -- en                (one language)
npm test -- firefox webkit    (some browsers: chrome, edge, firefox, webkit)
npm test -- --show            (watch the robot in a browser window)
npm run browsers              (browser tests: recording and playing audio in every browser,
                               formulas, time on lessons, automatic sign-out; REQ-11.1, 3.5)
```

The checking service itself is in the `functions` folder (system-design 5). Its scoring rules have their own tests: `npm test` in that folder. It is put on the test site with `firebase deploy --only functions --project evolora-test`.

All of these work on the test site (`--site test`, the default). The real site isn't set up yet; loading into it needs Gil's approval first (REQ-4.24).

The programs other than the lesson check need the Firebase library: run `npm install` in this folder once. They sign in with the loading program's own account (D-52). Its password is made the first time and kept on this computer only, in `%USERPROFILE%\.evolora\`.

When a teacher sends a lesson (REQ-4.25), Claude runs the check first and tells Gil what, if anything, needs fixing. Whenever the lesson file format changes, the check is updated together with `lessons/README.md`, the teacher kit (working rule 6 in `CLAUDE.md`) and the lesson reader in `tools/lib/lesson-parser.mjs`.

**Publishing the test site (REQ-12.8, D-71).** In the `web` folder, run `npm run build:test` (with the test teachers' password from `%USERPROFILE%.evoloraevolora-test-teachers.json`), then `firebase deploy --only hosting:full,functions,firestore:rules --project evolora-test`. The students-only address (evolora-test-students.web.app) is closed at Gil's request: never publish the "students" target or a bare `--only hosting`, because that would open it again.
