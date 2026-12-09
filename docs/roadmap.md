# Evolora: Roadmap

**Status:** Draft 4: priorities set by Gil (2026-11-22, decision D-26); progress refreshed
**Last updated:** 2026-12-05

## Where we are (2026-12-05)

**Built:** everything in priorities 1, 2 and 3 of version 1 is on the test site, plus a few stage 2 items built early (drag-and-drop questions, time on lessons, word explanations, class language). REQ-5.3 email invites moved to Later (D-105).

**Fixed since the code reviews:** all of ChatGPT's findings (D-99 to D-102). The last two gaps, students reading lessons not given to them and seeing hidden grades or their level with the browser's developer tools, were fixed in D-106.

**Checked by Gil:** the teacher Settings page and the terms of use (version 0.3) (D-107); the course editor, with lesson tags and descriptions (REQ-4.38, 4.39; 2026-12-09).

**Left before the pilot:**
- Gil's checks of what is waiting on the test site (the lists in requirements.md).
- The terms of use checked by a lawyer (REQ-10.8).
- The real site: email isn't set up there yet (only the test site sends emails, D-94), and every deploy to it needs Gil's approval.
- Exam files with their answers are public on GitHub (D-99): fine for the demo exam; real exams need a rule before they are written.
- The teacher kit (REQ-4.25) and the Ministry of Education approval steps (docs/moe-approval-steps.he.md).

**Put off by Gil (D-107):** the server checking a course's lesson order (D-96), screen tests in Edge, Firefox and Safari (Chrome only for now), and Q-48 (parents' letter).

This document says what goes into each version. Each item refers to requirement numbers in [requirements.md](requirements.md). Every requirement in requirements.md is marked with its priority.

## Priorities (decision D-26)

Gil set every feature to one of 3 levels, on the priorities page:

1. **Must have** for the pilot
2. **Should have**: right after the must-haves
3. **Later**

## Version 1: Stage 1 (pilot at Gil's school)

**Goal:** Prove that students can learn on their own with Evolora lessons, and that teachers can follow and guide them, in real classes.

**Who it is for:** 5 teachers and about 120 seventh-grade students, on school Chromebooks and laptops, in Chrome, Edge, Firefox or Safari (D-84), signing in with regular Google accounts (D-19).

**How it is built:** in parts. Each part goes onto the test site with a list of checks for Gil, taken from the acceptance criteria; the next part starts when Gil is happy. Admin tasks are done through Claude (D-47). Lessons and courses come from lesson and course files (D-33).

### Foundation (always in)

REQ-1.2, 1.3 key principles; REQ-2.1, 2.2 roles and admin through Claude; REQ-2.5 schools; REQ-3.1, 3.2, 3.4, 10.1 to 10.4 sign-in, access and privacy; REQ-4.2, 4.4, 4.5, 6.2, 6.3 the lesson player and scoring; REQ-4.24, 4.25 loading lesson and course files, and the teacher kit; REQ-8.1, 9.1 to 9.4 subjects, languages and direction; REQ-11.1 to 11.3 Chrome, Edge, Firefox and Safari on Chromebooks and laptops, hosting, pilot size; REQ-12.1 to 12.8 speed, no lost work, accessibility, test site, test users and data, design language, students-only test address.

### Priority 1: must have (the first release for the pilot)

| Part | Requirements | What Gil can try on the test site |
|---|---|---|
| 1 | Foundation, REQ-12.4 to 12.6, 4.24 | Sign in, switch between test users, see the three demo lessons loaded |
| 2 | REQ-4.3, 4.16, 4.17, 4.28, 4.20, 4.21, 4.22, 4.23, 6.15 | Take the demo lessons as a student: formulas, two attempts with hint and solution, an explanation after a right answer, check-again questions, number questions, help tips, videos with start and end times, topics with extra practice, lesson types shown |
| 3 | REQ-5.1, 5.2, 5.4, 5.6, 5.7, 4.10, 6.1, 6.4, 6.11, 6.12 | Classes and class codes, assigning lessons and courses, the student's home, class and course pages (lessons open one after another until REQ-5.8) |
| 4 | REQ-5.27, 5.10, 5.24, 5.19, 5.20, 5.12, 5.13, 5.11, and 5.5 (D-66) | Teacher home and class dashboard, red flags and clearing them, opening lessons early for chosen students, the grading page with written comments, the grade table with CSV download |
| any | REQ-10.8 | Terms of use: "I agree" at first sign-in, a link on every page (before real students start) |
| any | REQ-4.32 | Lesson levels: a student gets lessons up to their level; skipped in courses; chosen students can get a higher one (Gil, 2026-12-05, D-109) |
| any | REQ-4.33 | Matching two lists: a new question type, graded like drag-and-drop, with text, formulas or pictures (Gil, 2026-12-05, D-110) |
| any | REQ-4.34 | Sorting sentences in order: a new question type, dragged up and down or moved with arrows, graded like drag-and-drop, credit per sentence in exams (Gil, 2026-12-05, D-111) |
| any | REQ-4.35 | Language code in lesson names (`circles-teaching-he-1`), with an HE/AR/EN label for teachers; existing work moved to the new names (Gil, 2026-12-05, D-112) |
| any | REQ-4.36 | Summary lessons: the important material of a teaching lesson, no questions, "done" with Finish, Save as PDF, Claude's review report against the teaching lesson and the exam (Gil, 2026-12-05, D-113) |
| any | REQ-12.7, REQ-5.37 | The Four elements look: stone background, four-colour stripe, sprout logo, Varela Round and Tajawal fonts; each class picks an element (fire, earth, air, water or none) and wears its colour (Gil, 2026-12-05, D-114) |
| any | REQ-6.17 | Students make lesson text bigger or smaller with A− and A+ buttons, remembered for the student (Gil, 2026-12-05, D-115) |
| any | REQ-6.16 | Students mark words in a lesson and ask the teacher about them; the question goes to their conversation with the class's teachers (Gil, 2026-12-05, D-108) |
| any | REQ-4.27 | Teachers comment on marked words in a lesson; comments go to the system admin's inbox, and by email once the email service is set up (moved from stage 2, D-93) |

**Progress:** part 1 is on the test site (2026-11-23), waiting for Gil's checks. At Gil's request, part 1 also has a simple class page for teachers: clicking a class shows its name and its students' names (the viewing part of REQ-5.4). Removing students and the rest of the class page come in part 3. Part 2 is on the test site too (2026-11-23), waiting for Gil's checks. Part 3 is on the test site (2026-11-23), waiting for Gil's checks: classes and class codes, removing students, giving lessons and courses, and the student's home, class and course pages. Lessons in a course open one after another (D-55); small open points are in D-57. Part 4 is on the test site too (2026-11-23), waiting for Gil's checks: teacher home with counts and a To do list, the class dashboard with the progress map, clearing red flags, opening lessons early, the grading page with written comments, and the grade table with CSV download. Small open points, and what waits for other requirements, are in D-58. Gil approved D-57 and D-58, and parts 1 to 4 are merged into main (2026-11-23).

**Priority 2 progress:** on the test site (2026-11-23), waiting for Gil's checks: REQ-5.22 hiding grades, 5.14 sending back, 5.15 changing grades, 5.28 student page (without messages and level suggestions), 5.25 "not yet mastered", 6.13 going back to finished lessons (D-59). Also REQ-5.8 course orders and REQ-5.9 due dates (the per-assignment topic minimum was added later the same day, D-60). Also REQ-4.18, 5.18, 6.10 levels with suggestions, 4.19 random order, 4.15 image sources and 5.32 trying a lesson (D-61). With these, priority 2 is built, apart from the points listed in D-58 to D-61.

**Terms of use and sent-back count (2026-11-25):** REQ-10.8 terms of use (with a draft text, version 0.1) and REQ-5.34 the sent-back count with its warning are on the test site, waiting for Gil's checks (D-75). The real text of the terms still needs Gil's approval.

**Built early, without new decisions (2026-11-25, D-76):** REQ-5.33 time on lessons and time away (stage 2), REQ-4.29 word explanations (stage 2), REQ-9.5 class language (later), and the checking service refusing work before the terms of use are agreed. On the test site, waiting for Gil's checks.

**Priority 3 progress:** on the test site (2026-11-23): REQ-5.29 success rate per question, 4.9 library search, 5.21 archiving courses, 9.6 teacher changes a student's language, 5.5 co-teachers (D-62), 5.16 and 10.2 messages, 6.5 redo (D-63), marking up answers in 5.12 (D-64), 4.7 lesson versions (already worked since part 2; now checked by an automatic test), and 4.26 and 5.23 exams with time windows, timer and locks (D-65). Audio answers and comments (6.6, 5.13) added with Gil's choices (D-67). From stage 2, drag-and-drop questions (part of 4.12, D-70), at Gil's request. Still open in priority 3: email features (5.3, 5.31, 10.7), which need an email account. **Update (2026-12-04):** REQ-10.7 class-code guessing alerts (D-103) and REQ-5.31 the teachers' daily email with a Settings page (D-104) are on the test site, waiting for Gil's checks. REQ-5.3 email invites moved to Later (wish list, D-105), so priority 3 is built.

**Done when:** the demo lessons (Archimedes, circles, circles practice) are loaded, Gil assigns them to a real class, the students complete them, and Gil follows them on the dashboard and grades their open answers.

### Priority 2: should have (right after)

| Requirements | Short description |
|---|---|
| REQ-4.18, 5.18, 6.10 | Question levels and secret student levels |
| REQ-4.19 | Answers in random order |
| REQ-4.15, 1.1 | Image sources and licence shown |
| REQ-5.8 | Course orders (one after another, paired, any order) |
| REQ-5.9 | Due dates and assignment settings |
| REQ-5.22 | Hiding grades from students |
| REQ-5.14, 5.15 | Send back for corrections; teacher changes grades |
| REQ-5.34 | Count of answers sent back for corrections, with a warning |
| REQ-5.25, 5.28 | "Not yet mastered" list; student page with teacher notes |
| REQ-6.13 | Going back to finished lessons |
| REQ-5.32 | Teacher tries a lesson before and after giving it, with Skip and Show answer |
| REQ-4.30 | Fill-in-the-blanks questions: typed, choose in each blank, or a word list (D-78) |
| REQ-4.31 | A picture inside a question: shown with it, hidden with it (D-82) |

### Priority 3: later

| Requirements | Short description |
|---|---|
| REQ-4.26, 5.23 | Exams; exam time window, lock and timer |
| REQ-4.7 | Lesson versions (until then, Claude reloads a changed lesson only when no student is in the middle of it, or after checking with Gil) |
| REQ-4.9 | Lesson library search |
| REQ-5.12 (marking up), 5.13 (audio comments) | Marking up answers; audio comments |
| REQ-5.16, 10.2 | Messages |
| REQ-5.21 | Archiving courses |
| REQ-5.29 | Success rate per question |
| REQ-5.31 | Daily email for teachers |
| REQ-6.5, 6.6 | Redo a lesson; recorded audio answers |
| REQ-9.6 | Teacher changes a student's language |
| REQ-10.7 | Class-code guessing alerts |

## Version 2: Stage 2 (lesson creation, AI and richer content)

Each AI item first gets a cost estimate for Gil's approval.

| Requirement | Short description |
|---|---|
| REQ-2.3, 4.1, 4.2 (editing), 4.3 (editor), 4.6, 4.8 | Creating lessons inside Evolora: edit mode, lesson builder, formula editor, preview, copy any lesson (D-33) |
| REQ-4.11 | Import from Google Docs and Word |
| REQ-4.12 | More question types, including drag-and-drop |
| REQ-7.1 | AI grading options |
| REQ-6.9, 7.2 | AI help line under every question (replacing the written help tips); AI-suggested check-again questions |
| REQ-5.26 | Nudge to the teacher when a student runs out of work |
| REQ-5.30 | Live view during class |
| REQ-7.3 | AI lesson suggestion from a document |
| REQ-7.4, 10.5 | Audio transcription and recording retention |
| REQ-5.17 | Google Classroom connection |
| REQ-6.14 | Asking for more practice on a finished lesson |
| REQ-6.7 | Public courses without a teacher |
| REQ-9.5 | Class language setting |
| REQ-5.33 | Time on each lesson (total and net), times away, "away a lot" sign and red flag |
| REQ-7.6 | Teacher sees a student's answered lesson, with the AI conversations |
| REQ-7.7 | AI summary of a student's difficulties on the student card |
| REQ-4.29 | Explanations of words, shown in a small window on hover (for example "אמות" in the circles lesson) |

## Later / ideas

- REQ-5.3: students join a class by an email invite; maybe also emailing co-teachers when they're added (wish list, after the pilot: in the beta students have no email and the staff is small, D-105)
- REQ-2.4: creators who are not teachers
- REQ-3.3: school accounts after Ministry approval, and Ministry of Education sign-in
- REQ-4.13: simulations built into Evolora
- REQ-4.14: lesson marketplace
- REQ-6.8: game-like progress, points or coins
- REQ-7.5: automatic translation
- REQ-10.6: full privacy compliance (required before release beyond the pilot)
- **Gil's future ideas, to discuss** (`docs/future-ideas.md`, 2026-11-27, not for development yet): lesson tags and a teacher README. Already decided: a new look for the app (REQ-12.7, REQ-5.37, D-114), language codes in lesson names (REQ-4.35, D-112), teachers skipping questions (REQ-5.36, D-92), lesson levels (REQ-4.32, D-109), matching two lists (REQ-4.33, D-110) and sorting sentences (REQ-4.34, D-111).
- The server checking that a course's lessons are opened in order (D-96, D-107)
- Screen tests in Edge, Firefox and Safari (REQ-11.1, D-107)
- Q-48: the parents' letter (D-107)
