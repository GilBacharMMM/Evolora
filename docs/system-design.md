# Evolora: System Design

**Status:** Approved by Gil on 2026-11-20 (D-16 to D-18), updated with the answers to D-Q1 to D-Q4
**Last updated:** 2026-12-14 (locked lessons checked by the checking service, D-133; how the code is organised, section 9.1; tests, section 8)

This document explains, in plain language, how Evolora is built. It always follows [requirements.md](requirements.md). Significant choices link to their entry in [decisions.md](decisions.md), which explains why they were made.

You don't need to understand the technical names in this document. They're mentioned so that a future developer knows what was used.

---

## 1. The big picture

Evolora has three main parts:

```
   Teacher's / student's computer                 Google Cloud (Israel region)
  ┌──────────────────────────────┐          ┌──────────────────────────────────┐
  │                              │          │  Sign-in       (Google accounts) │
  │   The Evolora website        │ ◄──────► │  Database      (lessons, classes,│
  │   (Chrome, Edge, Firefox,    │          │                 answers, grades) │
  │    Safari)                   │          │  File storage  (images, audio)   │
  └──────────────────────────────┘          │  Checking service (checks answers,│
               ▲                            │                 calculates grades)│
               │                            └──────────────────────────────────┘
       evoloraedu.org
```

1. **The website**: everything people see and click. It runs in the browser: Chrome, Edge, Firefox or Safari, on a Chromebook or a Windows or Mac computer (REQ-11.1, D-84).
2. **The database**: stores lessons, classes, assignments, answers, grades, comments and messages.
3. **The checking service**: a small program running in Google Cloud that checks answers and calculates grades. It runs in Google Cloud, not on the student's Chromebook, so students can't see the correct answers or change their own grades.

All of this runs on **Firebase**, Google's ready-made service for websites (decision D-10). Data is stored in Google's **Israel (Tel Aviv) region** (REQ-10.4).

---

## 2. What the user sees

### 2.1 One website for everyone
There is one website at **evoloraedu.org**. After signing in, each person sees the screens that fit their role (REQ-2.1):

| Role | Main screens |
|---|---|
| Student | Home (what to do next), lesson player, my progress, messages |
| Teacher | My classes, class dashboard, grade dashboard, grading page, student page, messages, lesson library |
| Teacher with edit mode on | Everything above, plus the lesson editor (stage 2, D-33) |
| System admin | Manage teachers |

### 2.2 Getting lessons into Evolora
**Stage 1 (D-33):** there is no lesson editor. Gil and Claude write each lesson as a lesson file in the `lessons` folder (plain text, described in `lessons/README.md`). A small **loading program** (`node tools/load.mjs`), run by Claude on this computer, first runs the lesson check (`tools/check-lesson.mjs`; if there is any error, nothing is loaded), then uploads the images to file storage and saves the lesson in the database as a new version (section 3.2). Loading a course file also loads its lessons, and any lesson added to the course is given to every class that already has the course, for the same students (REQ-4.10, D-72). The correct answers, hints, solutions, check-again questions and grading instructions are saved apart from the rest of the lesson, in the protected area students can never read (section 5.1). Notes for Gil (`> 🟦 Claude:` lines) and `[NEW]` tags are never shown to students. The loading program signs in with its own account, the only one allowed to change lessons (D-52). It loads into the test site first, and into the real site only after Gil has checked the lesson there (REQ-4.24).

**The course editor (REQ-4.38, 4.39, D-123).** A system admin creates and edits courses on the website (`/admin/courses`). The page reads all lessons and courses from the database; search looks in each lesson's title, tags and description (two lines of the lesson file). Pressing Save sends the whole course to the checking service (`saveCourse`), which allows system admins only, checks every lesson exists with the right type, refuses a save made over a newer one (each course has a revision number), saves the course, marks it "changed in the editor", and gives added lessons to the classes that have the course, as loading does (D-72). Before every load, the loading program reads the courses marked "changed in the editor" and writes each into its course file (`courses/<name>.md`), unless the file changed too since the last load, which stops the load. Each loaded course keeps a fingerprint of its course file for this check. Only the tags and description of a lesson changing doesn't make a new version: the loading program updates them in place.

**Stage 2: the lesson editor.** The editor works like a simple word processor made of **blocks** (REQ-4.2). This screen is called the **lesson builder**. The creator clicks "+" to add a block (text, note box, image, table, formula, video, audio, simulation, link list or question) and drags blocks to reorder them. Every image needs its source filled in: own work, AI-generated, or another source with author, link and licence (REQ-4.15). A **Preview** button shows the lesson exactly as a student sees it (REQ-4.6).

Formulas use a visual formula editor, so creators click and type, without writing code (REQ-4.3, D-8). Behind the scenes, formulas are saved in the standard math format used by most science software (called LaTeX), so they can be imported from documents later.

### 2.3 The lesson player
Students see the lesson one section at a time. Everything up to the next question is visible. The rest of the lesson appears only after the question is answered (REQ-4.5). The player saves their place after every answer (REQ-6.2).

Videos, simulations and podcasts from other websites are shown inside the lesson. If a website doesn't allow that, a button opens it in a new tab instead (REQ-4.2).

### 2.4 Languages and direction
- All menu and button text is kept in three translation files: Hebrew, Arabic and English (REQ-9.1). Adding a language later means adding one more file.
- A new person's interface starts in their browser's language if it is Hebrew, Arabic or English, and in English otherwise. The choice is saved in their record, so it follows them to any computer (REQ-9.4).
- The screen layout mirrors itself automatically: right-to-left for Hebrew and Arabic, left-to-right for English (REQ-9.2).
- Each lesson stores its own language, and its content is always shown in that language's direction, whatever the menu language (REQ-9.3).
- Formulas are always shown left-to-right, even inside Hebrew text (REQ-4.3).

### 2.5 Screen size
Screens are designed for a Chromebook screen (typically 11 to 14 inches) and work on larger screens too. Phones aren't supported.

### 2.5.1 Browsers (REQ-11.1, D-84, D-88)
Evolora works in the latest versions of **Google Chrome, Microsoft Edge, Mozilla Firefox and Apple Safari**. When the website opens, it checks which browser it is in and which version:
- Chrome and Edge say who they are in a list of names the browser gives. Other browsers built on the same engine as Chrome (Brave, Opera, Samsung Internet and others) give their own names, so they are not mistaken for Chrome.
- Firefox and Safari are recognised by the description the browser gives of itself.
- "Latest versions" means about a year back, so a school computer that updates a little late still works (D-88). Today (November 2026) that is Chrome and Edge 145 or newer, Firefox 153 or newer (153 is Firefox's long-term version that some schools use) and Safari 26 or newer. These numbers are raised once a year.

Any other browser, or an older version, shows only a short message in the person's language, listing the four browsers with a link to each, and asking to update if they already use one. There is no way around this message, on the test site either: Claude's automatic tests run in the four real browsers (section 8.1).

Nothing else in Evolora depends on the browser: the formulas (MathLive), right-to-left text, drag-and-drop, fonts, the time on lessons and the live dashboard use only things all four browsers have. Audio is the one difference (section 6).

### 2.6 Classes, class codes and assignments (stage 1, part 3)
**Classes.** A teacher creates a class by typing its name (REQ-5.1). Evolora gives it a colour from a fixed set of 8, in turn (D-57), and a class code. The class page shows the code with a **Copy** button, a **Make a new code** button, a switch to turn joining on or off, the class list with a **Remove** button for each student (REQ-5.4), what the class was given, and a **Give lessons** form (REQ-5.7).

**Class codes (REQ-5.2).** A code has 7 characters from a set of 31 that can't be confused with each other (letters and digits without 0, O, 1, I and L). The first 6 are chosen at random by the checking service; the 7th is a **check character**, worked out from the first 6 so that changing any one character, or swapping two neighbouring characters, always makes the code invalid. So a typing mistake gets "check the code" at once, without even looking for the class. Codes work in upper or lower case. Each code is kept in a list that only the checking service reads, pointing to its class. Making a new code removes the old one from the list, so it stops working.

**Joining.** The student types the code under **Join a class**. The checking service:
1. refuses at once if the student is waiting (see below);
2. says "check the code" if the check character doesn't fit;
3. says "no class has this code" if no class has it;
4. says "this class is closed to new students" if the teacher turned joining off;
5. otherwise adds the student to the class at once, with no approval.

Every wrong code (steps 2 and 3) is counted. After 10 wrong codes in a row, the student must wait 5 minutes; a right code starts the count again. A student can't leave a class; only the teacher removes students. A removed student no longer sees the class or its lessons, but their work stays for the teacher. Their name under "Removed students" opens their student page, with their work, flags and notes. They can join again with the code while joining is on (D-57).

**Assignments (REQ-5.7).** The teacher gives a course, one lesson, or several lessons, to the whole class or to chosen students. Each is saved as an **assignment** of the class, with who it is for. Whole-class assignments are for everyone in the class, including students who join later. Giving a lesson or course opens it to the class, so its students can read it. A selection of lessons appears as separate single lessons (D-57).

**What the student sees.**
- **Home page (REQ-6.1):** a card for each class (name, teacher, colour), the **To do** list beside the cards (every lesson the student can open now and hasn't finished, oldest assignment first, D-57), and **Join a class**.
- **Class page (REQ-6.11):** active courses, each with its percentage done and a progress bar (REQ-6.4); waiting single lessons; and **Finished this semester**. Archived courses come with REQ-5.21.
- **Course page (REQ-6.12):** every lesson in order, practice lessons under their teaching lesson, each with its status shown by an icon and a word: **open** (play icon), **done** (tick) or **locked** (padlock, title greyed out, can't be opened). Lessons open one after another, practice lessons included (D-55), until course orders come (REQ-5.8). On top: the percentage done and a progress bar (REQ-6.4).

**Finished lessons.** A lesson counts as finished when every question the student received has been answered: open answers count once sent, and extra practice questions that were skipped because the topic's minimum was reached count as done (D-55). The checking service marks the student's work as finished after the last answer; a lesson without questions is marked finished when the student reaches its end.

### 2.7 Following a class and grading (stage 1, part 4)
The teacher's screens read a class's work through the checking service, which first checks that the person teaches the class. Everything about the rules below is in one place in the service (`functions/dashboard.js`), so it can be changed after trying it (REQ-5.10).

- **Teacher home (REQ-5.27):** a card for each class with its open red flags and answers waiting to be graded, and a **To do** list for all classes, oldest first. A red flag opens the student's page; answers to grade open the grading page of that lesson.
- **Class page tabs:** **Dashboard**, **Grades**, and **Class settings** (the part 3 page: code, class list, giving lessons, and opening lessons early).
- **Dashboard (REQ-5.10, 5.24):** a row per student, sortable by any column: status (a word and an icon: red flag, behind, late, OK; a star for students ahead), level with − and +, where they are in each course (the progress map: a square per lesson, filled when finished, striped for the lesson they're working on, and the title of their current lesson), average grade, open red flags and when they last worked. Below it: the open red flags, each saying which question or topic caused it, with **Clear** and an optional note (REQ-5.19).
- **Status rules (D-58):** red = an open red flag; behind = more than 1 lesson below the class's median in a course; late = past a due date (from REQ-5.9; never yet); OK = everything else. The most serious wins.
- **Grades (REQ-5.11):** a table of students and lessons; each cell shows the grade, "not done" (counts as 0) or "to grade" (left out of the average). **Download as CSV** saves the table as a file for a spreadsheet (with Hebrew and Arabic shown correctly). Clicking a lesson shows each student's result per question.
- **Grading page (REQ-5.12, 5.13):** one open answer at a time: the question and grading instructions on top, the student's answer, then the grade (full, half, zero, or 0 to 100%) and a written comment. Sideways buttons move to the same question for the previous or next student (following the reading direction), up and down to another question; Alt + arrow keys do the same. A counter shows "graded 7 of 24" and **Next not graded** skips graded answers. Moving to another student or question saves the changes too (D-68). Saving recalculates the lesson grade, so it is no longer pending once all its open answers are graded. The student sees the comment under their answer in the lesson, and the message "Your answer is saved. Your teacher will check it." goes away once the answer is graded.
- **Student page:** status, level, average, help tips opened, red flags to clear, and cleared flags with the date and note (REQ-5.19), and grades per lesson. The full student page is REQ-5.28.
- **Opening early (REQ-5.20):** on Class settings, the teacher opens any lesson of a course given to the class, for the whole class or chosen students. It is open for them whatever comes before it (D-55).

### 2.8 Grades for students, sending back, and the student page (priority 2, D-59)
- **Students see grades (REQ-5.22):** when giving lessons, the teacher chooses **As usual** (teaching lessons hidden; practice lessons and exams shown), **Show all grades** or **Hide all grades**. When shown, the student sees the lesson grade at the end of the lesson, next to the lesson on the course and class pages, and the marks under each question. When hidden, the student still sees right and wrong, hints, solutions and comments. The teacher always sees every grade.
- **Changing grades (REQ-5.15):** on a lesson's results page, the teacher clicks any answer and sets its score (full, half, zero or a percentage). The lesson grade is recalculated, and the student sees "changed by your teacher" next to the marks.
- **Sending back (REQ-5.14):** on the results page ("Send back"), or for one answer on the grading page. **For corrections**, the chosen questions can be answered again, with 2 attempts as new, and are checked again (open answers go back to the teacher to grade); the earlier answers are kept for the teacher. **For review**, the lesson opens at the top with the teacher's note and an **"I've read the comments"** button. The teacher marks whether the student must go over it before going on (then the course's lessons they haven't started are locked: "First go over the lesson your teacher sent back") or at their own time (nothing is locked); a lesson they are in the middle of is never stopped (D-68), and the lesson is highlighted at the top of their To do list.
- **Going back to finished lessons (REQ-6.13):** a finished lesson opens with the material and the student's own answers, which can't be changed.
- **Student page (REQ-5.28):** status, level with − and +, average, help tips opened, the **Not yet mastered** list (REQ-5.25: level 1 questions that ended wrong, including the check-again question, until their red flag is cleared), open and cleared red flags, progress and grades in each course and single lesson, and private **teacher notes** that only the class's teachers can read. Messages come with REQ-5.16, level suggestions with REQ-5.18.

### 2.9 Course orders and due dates (priority 2, D-60)
- **Minimum questions per topic (REQ-4.21, 5.9):** when giving lessons, the teacher may change the lesson's default; the extra practice questions and red flags follow the teacher's number.
- **Course order (REQ-5.8):** when giving a course or a selection of lessons, the teacher chooses **Paired** (recommended, the default), **One after another** or **Any order** (marked "optional, not recommended"). Paired: teaching lessons open in order, each when the previous teaching lesson is finished; the practice lessons of a finished teaching lesson are open in any order. One after another: each lesson opens when the one before it is finished. In every order, a lesson the teacher opened early (REQ-5.20) or the student already started is open. The rules are in one place (`functions/shared/courseOrder.ts` and `functions/shared/classwork.ts`), used by both the website and the checking service, and tested automatically (D-133).
- **Due date (REQ-5.9):** optional, with what happens after it: take off a number of points from a lesson finished late, or lock lessons that aren't finished. On Class settings the teacher changes the date for the whole class or extends it for one student, which opens a locked lesson again. Students see "Due: ..." and "late" on their lessons, and the To do list puts the nearest due date first (REQ-6.1). The dashboard shows yellow "late" (REQ-5.10), and the grade table shows grades after the late rule.


### 2.10 Levels, random order, image sources and trying lessons (priority 2, D-61)
- **Levels (REQ-4.18, 5.18, 6.10):** every question has a level from 1 to 3 in the lesson file (no level means 1). Each student has a secret level in each class (2 until the teacher changes it). The lesson simply leaves out questions above the student's level, and the checking service refuses them; the lesson is finished and graded on the questions the student received. On the dashboard the teacher changes levels with − and +, and sees **suggestions** (weakest 10% to level 1, strongest 10% to level 3, after 5 graded lessons in 4 weeks) with an **Accept** button. The grade table shows each student's level. A whole lesson can have a level too (REQ-4.32, D-109): a student gets it only at that level or above, unless given it by name; in a course it is skipped for them, and the next lesson opens as if it weren't there.
- **Random order (REQ-4.19):** the choices of every multiple choice question, check-again questions included, are shown in an order that is fixed for each student and differs between students. Answers are checked by which choice was picked, so the order doesn't matter.
- **Image sources (REQ-4.15):** a small "Source" note under each image opens to show where it comes from.
- **Trying a lesson (REQ-5.32):** a teacher who opens any lesson (from the lesson list, a course or a class) sees the banner "Trying the lesson: answers are not saved". Answers are checked exactly as for a student, by a separate part of the checking service that saves nothing; Skip and Show answer buttons appear only for teachers, and Start again begins from the top.

### 2.11 First priority 3 features (D-62)
- **Success rate (REQ-5.29):** under each question on a lesson's results page: the share of students who answered it right on the 1st attempt, on the 2nd, and not at all (open questions: the average of graded answers).
- **Lesson library (REQ-4.9):** search by title, and filters for subject, grade, language and creator.
- **Archiving courses (REQ-5.21):** on Class settings, "Archive the course" (with a confirmation) or "Bring it back". Students see it under **Archived courses** on the class page; lessons and grades stay.
- **Student's language (REQ-9.6):** on the student page, the teacher picks Hebrew, Arabic or English; it applies the next time the student opens Evolora.
- **Schools (REQ-2.5, D-69):** each teacher on the staff list belongs to a school, set by the system admin (Claude, with tools/admin.mjs: add-school, set-school, and add-teacher with --school). Only teachers of the same school can be added as co-teachers. Each class records its creator's school.
- **Co-teachers (REQ-5.5):** on Class settings, "Teachers of the class" with **Add a teacher** by email. Every teacher of the class can do everything; when two change the same thing, the last change counts. "Remove from the class" takes a teacher off the class (never the last one).
- **Messages (REQ-5.16, 10.2):** each student has one private conversation with the teachers of each class, at the bottom of the student's class page and on the teacher's student page. All the class's teachers share it; nobody else can read it, and students can't message each other. A new reply shows "New message from your teacher" on the student's class card; the teacher's home counts unread messages and lists them in To do. Messages are written only by the class service and stored in the database next to the class's other data.
- **Redo (REQ-6.5, D-63):** a finished lesson has a "Redo the lesson" button. The lesson starts again from the beginning; the earlier answers are kept. With "redo counts" (chosen when giving lessons), the latest redo's grade replaces the old one, even if lower; otherwise the earlier grade stays.
- **Marking up answers (REQ-5.12, D-64, changed by Gil):** on the grading page, the student's written answer is itself the place to mark, like "track changes" in Word: the teacher clicks into it and types. Every letter is the student's, the student's but deleted (still shown, crossed out), or the teacher's (purple, underlined), and any of them can be highlighted with the small "Highlight" button that appears next to selected text. Ctrl+Z undoes, and "Undo all changes" brings back the original. The mark-up is saved letter by letter with the grade and comment, and the student sees the same marks. Mark-ups made with the first version (a marked-up copy) are still shown. The rules are in `web/src/markup.ts` and tested automatically.
- **Correcting an answer that was sent back (REQ-5.14, D-77):** when an open answer is sent back for corrections, the earlier answer is kept with its marks and comment. The student sees it under the question, under "Your last answer was:", and writes a new answer in an empty box below; the new answer is sent once and waits for grading. On the grading page the teacher sees the earlier answer with its marks (no longer editable) above the new one, which is marked up and graded as usual. Sending it back again is counted again (REQ-5.34).
- **Drag-and-drop questions (REQ-4.12, D-70):** the student places word cards on numbered spots on an image, by dragging or by clicking a card and then a spot. The cards students see are in alphabetical order (shuffled on the screen), and the right card for each spot is kept with the secret answers. Checked on the checking service: attempts are the number of cards minus 2 (at least 2); after each attempt each card is marked right or wrong, right cards stay and wrong ones go back; grades are full, half, then a quarter; failing every attempt shows the solution and sends a red flag (Gil, D-70).
- **Fill-in-the-blanks questions (REQ-4.30, D-78):** a text with blanks, of one kind per question: typed (spaces, nikud and punctuation ignored, several right answers allowed), a dropdown in each blank, or a word list placed like drag-and-drop cards. The right words are kept with the secret answers. In lessons they are checked like drag and drop (each blank marked, right ones locked, attempts from the number of blanks or cards, full, half or a quarter, a red flag when every attempt fails); in exams, one attempt with credit for each right blank, shown only when the results are released.
- **Recorded answers and audio comments (REQ-6.6, 5.13, D-67):** an audio question has a recorder: up to 30 seconds, listen back, record again, then send. The teacher plays it on the grading page and can record a comment (also up to 30 seconds), which the student plays under their answer. Only the student and the class's teachers can listen (private links kept in the student's work). Recordings are deleted after 31 July each year (REQ-10.5).
- **Exams (REQ-4.26, 5.23, D-65):** an exam lesson shows all its questions on one page, with no hints, solutions, tips or check-again questions, and the same questions for every student; choices are in each student's own order. Answers are saved as the student goes (examSave) and checked only on "Submit exam" (examSubmit), into exam results that the student can read only after the teacher releases them. An exam opens in its time window or when the teacher opens it; a timer and a 5-minute notice show when the teacher chose them; at the end the exam is submitted by itself. During the window the teacher can lock the class's other lessons, or all of Evolora. Wrong level 1 answers raise red flags. The teacher releases results and allows retakes on the exam's results page.
### 2.12 Terms of use and the sent-back count (D-74, D-75)
- **Terms of use (REQ-10.8):** the text is kept in `terms/terms.he.md`, `terms.ar.md` and `terms.en.md`, each starting with `version:`, `title:` and a short `summary:` list, then the full text. Claude loads them with `node tools/load-terms.mjs`. They are saved in the database as the current terms (anyone can read them; only the loading program can change them), with a copy of every version.
- **Agreeing:** when someone signs in and hasn't agreed to the current version, every page shows only the terms screen: the summary, a link to the full text and **"I agree"**. Pressing it calls the checking service (`acceptTerms`), which saves the version and the time with the person's record. The database rules don't let anyone write this directly. When the version changes, everyone is asked again at their next visit. For the pilot, only the screens are blocked (D-75).
- **"Terms of use" link:** at the bottom of every page, signed in or not. It opens the full text in the interface language.
- **Accessibility statement (REQ-12.10, D-87):** the text is kept in `terms/accessibility.he.md`, `accessibility.ar.md` and `accessibility.en.md`, each starting with `version:` and `title:`, then the text (notes for Gil between `<!--` and `-->` are never shown). The same `node tools/load-terms.mjs` checks them (same version in all three, no `[placeholder]` left) and saves them in the database, where anyone can read them. The page `/accessibility` shows the statement in the interface language, signed in or not. An **"Accessibility"** link sits beside "Terms of use" at the bottom of every page, including the sign-in page and the "please use another browser" message, where both links work too.
- **Sent-back count (REQ-5.34):** each time a teacher sends a lesson's answers back for corrections, the student's work in that lesson counts one more. The student page shows the count for each lesson and the total for each course. The class dashboard shows a ⚠ warning, with words, under a course when a student's total reaches the class's number. The teacher sets the number on Class settings (default 10).
- **Answer times, for REQ-5.33 (stage 2):** the lesson's start and finish times are already saved. Each answer attempt now also saves the time it was sent, so total and net time can be worked out later. Time away isn't measured yet.

### 2.13 Time on lessons, word explanations and the class language (D-76)
- **Time on lessons (REQ-5.33):**
  - **Measuring:** while a student has an unfinished lesson open, the browser checks every second whether they are working on it. They are away when the Evolora tab isn't in front, or after 2 minutes without mouse, keyboard or touch, unless a video or audio is playing.
  - **Saving:** about every 20 seconds, the browser sends the working time and the times away to the checking service (`lessonTime`). The service saves them for that student and lesson, and never accepts more working time than the real time between reports.
  - **Coming back:** opening the lesson again counts as coming back from being away.
  - **What the teacher sees:** on the student page, for each lesson: the total time from the first opening to the finish, the net (working) time, the times away and the time away. On the class dashboard, a "⏸ away a lot" sign next to the student's name.
  - **Away a lot:** more times away in one lesson than the class's number (Class settings, default 5). This also gives one red flag per lesson.
- **Word explanations (REQ-4.29):** lesson text may contain `[[word|explanation]]`. The lesson player shows the word underlined with dots, with the explanation in a small window on hover, on tap or with the keyboard.
- **Class language (REQ-9.5):** on Class settings, a class can have a language that students **must** use inside it, or **may choose**. With "must", the class page, its course pages and the lessons it gives are shown in that language, and the language menu is locked there.
- **Strict terms of use (REQ-10.8, D-76):** besides the terms screen, the checking service refuses every request from someone who hasn't agreed to the current terms (except agreeing).

---

## 3. Where the data lives

### 3.1 What we store

| Information | Examples | Where |
|---|---|---|
| People | Name, school email, role, interface language, which version of the terms of use they agreed to and when | Database |
| Terms of use | The current text in Hebrew, Arabic and English, its version, and every earlier version | Database (loaded from the `terms` folder) |
| Lessons | Title, language, subject, grade, blocks, creator, versions | Database |
| Correct answers and grading instructions | The right choice in a multiple-choice question | Database, in a protected area students can never read |
| Courses | Name, list of lessons, public or private | Database |
| Classes | Name, class code, teachers, students | Database |
| Assignments | What was assigned, to whom, settings, due date | Database |
| Questions removed for a class | For each class and lesson: the questions, and the check-again questions, its teachers removed (REQ-5.36, D-92). Only the checking service reads and changes them; it tells students which questions to skip, and grades without them | Database, in an area browsers can't read |
| Time on lessons | For each student and lesson: when they first opened it, working time, times away | Database |
| Student work | Answers, attempts (with the time of each), grades, place in the lesson, how many times it was sent back for corrections | Database |
| Comments and messages | Teacher comments, student–teacher conversations | Database |
| Images | Pictures in lessons | File storage |
| Audio | Lesson audio, students' recorded answers, teachers' audio comments | File storage |

### 3.2 Lesson versions
When a lesson is published (in stage 1: loaded by Claude), Evolora saves that version and never changes it. Editing creates a new draft. Publishing the draft saves a new version. A student's work always records which version they started, so students in the middle keep their version (REQ-4.7, D-6).

Copying a lesson (REQ-4.8) creates a new lesson that remembers which lesson it came from. That is how the "Based on a lesson by…" credit works.

### 3.3 Backups
The real site follows the backup protocol in REQ-10.4 (D-95): daily backups kept 14 days, point-in-time recovery for 7 days, delete protection, a weekly copy in a separate storage area, restore tests each term, a weekly check that backups run, and a written procedure. Files (images and audio) are kept by Google in several copies. The test site holds only made-up data and keeps only Google's own short history.

---

## 4. Accounts and permissions

### 4.1 Signing in
People sign in with "Sign in with Google" (REQ-3.1). People use a regular Google account such as Gmail (REQ-3.2, D-19). A newly signed-in person is a student with no classes and can see nothing until they enter a class code (REQ-10.1). Which accounts may sign in is decided in one place, so switching to school accounts later (REQ-3.3) is a small change.

### 4.1.1 Automatic sign-out (REQ-3.5, D-85, D-89)
The website signs a person out by itself:
- **After 30 minutes with no activity.** Activity is typing, clicking, touching or scrolling in Evolora, and any video or audio playing in it (the same check as the time on lessons, section 2.13). Activity in one Evolora tab counts for all the person's Evolora tabs in that browser. A computer that was asleep or closed counts as no activity, so on opening it again after more than 30 minutes, the person is at the sign-in page.
- **After 8 hours from signing in**, even with activity all the time. The 8 hours are counted by the person's own computer from the moment it saw the sign-in, so a computer whose clock is wrong still counts them correctly.
- **What doesn't count as activity:** moving the mouse without clicking, and the page scrolling by itself (for example when a picture finishes loading).
- **The warning:** 2 minutes before an inactivity sign-out, a box in the middle of the screen says "You will be signed out in 2 minutes", with the time left and a **"Stay signed in"** button. Pressing it (or any typing, clicking or scrolling) counts as activity and closes the box. There is no warning before the 8-hour sign-out, since nothing can extend it; nothing is lost either way.
- **Nothing is lost (D-89).** Whatever the person has typed and not yet sent (an open answer, a number, a message to the teacher, a teacher's private note) is kept as a **draft** as they type. Drafts are kept in that browser tab only, never on Evolora's servers. They are gone when the text is sent, when the tab or the browser is closed, and when the person signs out themselves. Each draft belongs to one person, so someone else signing in on the same computer never sees it. Just before an automatic sign-out, work that is waiting to be saved is saved first: an exam answer still being typed is sent, and on the grading page the grade and comment being written are saved (as when moving to the next answer, D-68).
- **The same page.** The address stays as it was, so after signing in again the person is back on the same page, with their drafts in their boxes. The sign-in page says why the person was signed out. If a different person signs in, they start at their home page, and the previous person's drafts are removed.
- **On the test site only**, Claude can shorten both times for a demonstration (REQ-3.5): opening the test site once with `?signout-test=3,10` at the end of the address signs out after 3 minutes without activity (the shortest, since the warning still comes 2 minutes before) and 10 minutes in all. That browser remembers this until the test site is opened with `?signout-test=off`. The real site has no such setting.

### 4.2 Roles
- A person's **role** comes from the **staff list**: a list of email addresses with their role (teacher or system admin). Anyone not on it is a student. Only a system admin can change the staff list (REQ-2.2); in stage 1 Claude does this with a command (`node tools/admin.mjs`, D-47), and the person sees the teacher screens the next time they open Evolora.
- The first system admin is set up by Claude directly, using a Google account Gil chooses.
- Edit mode is a switch on the teacher's own screen (REQ-2.3, stage 2).

### 4.3 Who can see what
Rules inside the database decide what each person can read and change. They apply even if someone tries to get around the website, for example by typing addresses (REQ-3.4). The main rules:

- Students get **their own** work, grades, comments and messages, never anyone else's. Their work comes from the checking service, not straight from the database: when the teacher hides a lesson's grades (REQ-5.22), the marks and grades are left out, so they can't be found even with the browser's developer tools (D-106).
- Students get the content of lessons given to them from the checking service, never straight from the database, and **never** the correct answers or grading instructions. It leaves out the questions above the student's level and those removed by the teacher, and says no question's level, so a student can't work out their level (REQ-5.18, D-106).
- Only the **checking service** can write grades for automatically checked questions. Students can't write grades at all.
- Teachers can read and change everything in **their own classes**, and nothing in other teachers' classes.
- Messages can be read only by the student and the teachers of that class (REQ-5.16). A student's question about marked words in a lesson (REQ-6.16, D-108) is sent through the checking service, only for a teaching or practice lesson a class gave them, and becomes a message in that class's conversation, with the lesson's name, the marked words and the place. The place is kept twice, as it is in the student's lesson and in the full lesson, because the student's lesson leaves out the questions they don't get (D-106).
- **Lesson levels (REQ-4.32, D-109)** are saved apart from the lessons, which students can read, and only teachers and the loading program can read them. The checking service refuses a lesson above the student's level in a class, unless it was given to them by name or they already started it, and tells the student's pages only which lessons to skip, never a level. The teacher's dashboard shows such a lesson as "not for this level".
- Teacher notes about a student can be read only by the class's teachers, never by the student (REQ-5.28).
- A teacher's markings on an answer (highlights and coloured edits, REQ-5.12) are saved next to the answer, without changing the student's original text, and the student can read them once the work is returned.
- Classes, class codes, the class list and assignments are changed only by the checking service (creating a class, joining, new code, joining on or off, removing a student, giving lessons), after it has checked that the person is the class's teacher, or a student with a right code. Nobody's browser writes them directly. The list of class codes and the count of wrong codes can't be read by anyone's browser.
- A student reads the assignments of their classes that are for the whole class or for them, not those for other students. A lesson given to some students can be opened and answered only by them: the checking service sends its content and accepts answers only for students an assignment gives the lesson to (D-96, D-106). The others may see its title, but not its questions.
- A lesson the student's pages show as **locked** (course order, a due date that locks, a lesson sent back to go over first, an exam with a lock) is refused by the checking service too, with the same shared rules (D-133).
- **Exam questions** can't be read by students directly. A student gets them from the checking service, only once the exam is open for them (opened early or inside its time window) or after they submitted it (REQ-4.26, D-96).
- When a piece of work belongs to several classes (a student in two classes that were given the same lesson), the teachers of each of those classes can read it (up to three classes). Work done for one class is linked to another class that gives the same lesson when that class's teacher opens its dashboard, results or the student's page (D-100).
- Lessons in the lesson library can be read by all teachers. In stage 1, only Claude's loading program can add or change lessons. In stage 2, only the lesson's own creator can change it (others make a copy).
- Lesson images in file storage can be seen by anyone signed in who has their exact address. They are shared openly (REQ-1.1) and hold no student data, and only the lessons, which are hidden from strangers, list those addresses (REQ-10.1).

These rules are tested automatically before every release (section 8).

---

## 5. Checking answers and grades

### 5.1 Automatically checked questions (multiple choice and type-a-number)
1. The student submits an answer.
2. The checking service compares it with the correct answer in the protected area.
3. It records the attempt. After the 1st wrong attempt it replies "try again" with the hint (REQ-4.16).
4. After a correct answer, or after the 2nd wrong attempt, it records the question's score (full or half marks, or 0; REQ-6.3). After the 2nd wrong attempt, it sends the full solution (which contains the answer), then picks one check-again question at random and sends it without its answer (REQ-4.17). The check-again question also has 2 attempts; two wrong answers create a red flag for the class's teachers.
5. Type-a-number answers are accepted when they are within 0.1 of the correct answer (REQ-4.22).
6. In an exam, each question has one attempt, and the checking service sends nothing back but "saved" until the teacher releases the results (REQ-4.26).

The correct answer, the hint and the solution are kept in the protected area. The correct answer reaches the student's Chromebook only after the 2nd wrong attempt. Before that, it isn't there to find, even by a student who knows how to look inside web pages (decision D-17).

**Random answer order (REQ-4.19):** the first time a student opens a question, the checking service shuffles its choices and saves that order for the student, so it stays the same when they return.

**Levels (REQ-6.10):** the student's level is stored, per class, where only teachers and the checking service can read it. When the student opens a lesson, they receive only the questions up to their level, so the skipped questions never reach their Chromebook.

**Help tips (REQ-6.15):** tips are not secret, so they are sent with the question. Each time a student opens a tip, it is noted, so the teacher can see it. Tips are not sent during exams.

**Hidden grades (REQ-5.22):** when an assignment's grades are hidden from students, the grades are stored where only teachers can read them. The student's Chromebook receives only "right" or "wrong" for each answer, so a hidden grade can't be found even by looking inside the web page.

**Exam window and lock (REQ-5.23):** the time window is checked by the checking service, using the server's clock, not the Chromebook's. While a lock is on, the checking service refuses to send or check anything other than the exam for the class's students, in the class or in all of Evolora; with a lock on all of Evolora, students' messages are refused too (D-133).

**Locked lessons (D-133).** Which lessons a student may open now (course order, due dates that lock, lessons sent back to go over first, exam locks) is decided by shared rules (`functions/shared/`) that both the student's pages and the checking service use. The checking service refuses to send, check, finish, open a tip in or redo a lesson that the student's pages show as locked, so going around the website doesn't open it.

**Speed (architecture review, 2026-12-14).** For each answer, the checking service reads what it needs about the student and the lesson once, side by side, and keeps lesson versions it has read in memory for 10 minutes (versions never change once loaded, section 3.2).

**Where the work is kept (part 2).** Each student's work on a lesson (answers, attempts, scores, the hints and solutions they have earned, and how many correct answers they have in each topic) is saved by the checking service in one record per student and lesson. The student can read their own record, and the teachers of their class can read it; nobody can write it except the checking service. That record is also how the student returns to the same place (REQ-6.2). Red flags (REQ-4.17, 4.21) are saved the same way, one per class, readable only by that class's teachers. Extra practice questions are skipped once the student has reached the topic's minimum; if the last checked question of a topic is finished below the minimum, the teacher gets a red flag.

**Explanation after a right answer (REQ-4.28).** The "why it's right" explanation is kept in the protected area with the solution, and is sent only after a right answer. Without one, a right answer brings the full solution; a check-again question without one shows only its correct answer.

**After a new release.** The website's start page is never kept by the browser, and if an open page still asks for a file of an older release, it loads itself again, so nobody gets a blank screen.

**Formulas inside sentences (REQ-4.3).** In lesson text, a run of math (for example "P = π × D = 3.14 × 6 = **18.84**") is shown left-to-right even inside a Hebrew or Arabic sentence.

### 5.2 Open and audio questions
The answer is saved and the question is marked **pending**. The student continues. When the teacher grades it on the grading page (REQ-5.12), the checking service recalculates the lesson grade.

### 5.3 Lesson grade
The lesson grade is the average of its questions; every question counts equally until question weights come, much later (REQ-4.4, D-56). It's recalculated whenever something changes:
- a question is graded
- a teacher changes a grade (REQ-5.15)
- a due-date penalty applies (REQ-5.9)
- a redo replaces the old result (REQ-6.5)

It's shown as **pending** while any open question is waiting, and as **not done** (counting as 0) if the lesson isn't finished (REQ-5.11).

### 5.4 Status colours
The class dashboard colour for each student (REQ-5.10) is calculated by the checking service using a small set of rules. The rules are kept in one place so they can be adjusted easily once we've tried them (open question Q-4).

---

## 6. Audio recording

Students record audio answers using the computer's microphone, through the browser (REQ-6.6). The browser asks for microphone permission the first time.

Browsers record in different formats (REQ-11.1, D-84): Chrome, Edge and Firefox record **WebM** (Opus sound); Safari may record **MP4** (AAC sound, saved with the ending `.m4a`). Evolora asks the browser which formats it can record and takes the first of: WebM, then MP4. Each recording is saved with its real format, so the teacher's browser knows how to play it. The latest versions of all four browsers play both formats, so a recording made in one browser plays in any other. Recordings saved before this change are WebM recordings from Chrome, so they keep playing everywhere. The teacher's recorded comments are sent to the checking service, which reads the format from the recording itself and saves it the same way. Recordings are saved in compressed form, so a one-minute answer takes up about half a megabyte. Recordings are private: only the student and the class's teachers can play them. Teachers record audio comments the same way (REQ-5.13).

Automatic deletion at the end of the school year (REQ-10.5) is planned for later.

---

## 7. Hosting and running the system

### 7.1 Where it runs
Everything runs in the Firebase project **evolora**, owned by Gil's personal Google account (D-15), in the Israel region.

### 7.2 The web address
evoloraedu.org is registered at Cloudflare (D-14). To connect it, Claude will give Gil two or three records to add in Cloudflare. Google then sets up the secure connection (the padlock) automatically.

### 7.3 A separate test site
There is a **second, separate Firebase project**, **evolora-test**, used only for testing (decision D-18, REQ-12.4):

| | Test site | Real site |
|---|---|---|
| Address | evolora-test.web.app | evoloraedu.org |
| Sign-in | Made-up test users (one-click switching), or Gil's own Google accounts | Google accounts |
| Data | Made-up test classes and students | Real teachers and students |
| Who uses it | Gil, to check new features | Teachers and students |

**How releases work:**
1. Claude builds a feature and puts it on the test site.
2. Gil checks it against the acceptance criteria.
3. Only after Gil approves does Claude put it on the real site.

This way, real students never see a half-finished feature, and testing never mixes made-up data with real grades.

**Switching users (REQ-12.5).** On the test site, a "Switch user" menu lets Gil become any test user (for example, Test Teacher 1 or Test Student 3) with one click. The test users are simple made-up accounts that exist only in the test project. The menu is built so that it can't appear on the real site: the real site is built without it. Every test-site screen shows a "TEST SITE" banner. On the test site only, the end of each lesson shows the student's score (for example "score 11.5 out of 13"), so Gil can check the scoring rules (REQ-6.3) before the grade screens exist (part 4).

**Students-only test address (REQ-12.8, D-71). Closed by Gil on 2026-11-26: deploy only the full address (`firebase deploy --only hosting:full`).** The test site has a second address, https://evolora-test-students.web.app, built from the same code with "students only" turned on: its "Switch user" list has only the test students, and it has no Google sign-in. It opens in Hebrew whatever the browser's language. Both addresses use the same test project and data. Test teachers have their own password, kept on Gil's computer (in the `.evolora` folder, next to the loading program's password) and built into the full test address only, so the students-only address can't be used to sign in as a teacher. Claude publishes both addresses together.

**Test data (REQ-12.6).** Claude can fill or reset the test site with one command (`node tools/reset-test-site.mjs`) with a standard set: 2 test teachers, 7 test students (two each at levels 1, 2 and 3, and Test Student 7, who hasn't joined any class), a test class ("Test Class 7A", taught by Test Teacher 1, with test students 1 to 6), the three demo lessons and the two demo courses, open to the test class, and a second test class ("Test English 7A", taught by Test Teacher 2, with test students 1 to 3, English as its required class language) with the English course and the Test course open to it. Test Student 5 also gets finished work in the Archimedes and circles teaching lessons, with random answers and written and audio answers waiting to be graded (Gil, 2026-11-25). The test users and how they sign in are described in decision D-52. After every reset, Test Student 5 has finished the Archimedes and circles teaching lessons (`tools/fill-student-5.mjs`): each answer is chosen at random (right first time, on the 2nd attempt, or wrong) and sent through the checking service like a real student's; written answers are "lorem ipsum" and the audio answer is a short test recording, all waiting for the teacher to grade.

### 7.4 Email
Evolora's emails are sent through a free email service from **noreply@evoloraedu.org**. Email invites to classes (REQ-5.3) are on the wish list for after the pilot (D-105).

The first emails Evolora sends are about teachers' comments on lessons (REQ-4.27, D-93): one email to the system admins for each new comment. The checking service writes the email to the `mail` collection in the database (the outbox), and its own `sendMail` part sends each new message through the email service (SMTP, Brevo for now) and marks it as sent or failed (D-94). Nothing is written to `mail` until the setting `settings/email` says emails are on, so comments work without email until Gil finishes the setup (docs/setup-google-cloud.md, step 6). The email service's login and key are put by Gil in Google's Secret Manager (`SMTP_LOGIN`, `SMTP_KEY`) and are never in the project. The service's address is in `settings/email` (`smtpHost`, `smtpPort`), so another service can be used without changing the code. Made-up test addresses (ending in `.test`) are never emailed. Emails are on for the test site since 2026-12-01; the real site needs the same setup (its own two secrets in its own Secret Manager) before its emails are switched on.

**Class-code guessing alerts (REQ-10.7, D-103).** Every wrong class code adds one to that week's count (`codeStats`, numbers only; weeks run Sunday to Saturday, Israel time). When someone must wait after 10 wrong codes in a row, the checking service also writes an alert with their name, Google account and the time (`codeAlerts`). Every morning at 07:00 (Israel time), `codeAlertsDaily` collects the alerts since the last email, grouped by person, and checks the week that just ended against the average of all earlier weeks (once there are 4 since the counting started; a week needs at least 10 wrong codes to be reported). If there is anything to report, it writes one email to the system admins in the outbox and deletes the alerts it reported. Claude can run the same morning check at once from the loading program (`tools/code-alerts.mjs`), and on the test site can add made-up weekly counts to try the weekly alert.

**Teachers' daily email (REQ-5.31, D-104).** Each teacher's settings are kept in `emailPrefs` (on/off, days, hour, and a secret token for the "stop" link); without saved settings a teacher has the defaults (on, Sunday to Thursday, 16:00). The Settings page (`/teacher/settings`) reads and saves them through the checking service only. Every hour on the hour, `teacherDigestHourly` goes over the teachers of all classes; for each whose day and hour it is (and who wasn't sent one today), it collects per class: open red flags raised since the last run, answers waiting to be graded (count and oldest), unread messages, exams handed in since the last run, and on the teacher's last email day of the week the lessons finished since the last weekly list. If anything is there, one email in the teacher's language goes to the outbox. The "stop" link goes to `stopDailyEmail`, which asks once and then turns the email off. Claude can send one teacher's email at once (`tools/teacher-email.mjs send`). On the test site, `settings/email.testTeachersTo = "admins"` sends the test teachers' emails to the system admins instead, since their addresses are made up.

### 7.5 Costs
For the pilot, Firebase's free allowance should cover almost everything. Storage for images and audio may cost a few shekels a month. The 50 ILS monthly alert (D-15) warns Gil well before costs become significant.

### 7.6 If something goes wrong
- If the website fails to load, Google's service status page tells us whether the problem is on Google's side.
- Errors in the checking service are recorded in Google Cloud's logs, so Claude can find out what went wrong.
- If a release causes a problem, Claude can put the previous version back within minutes.

---

## 8. Testing approach

There are two levels of testing.

### 8.1 Automatic tests (Claude)
**One command runs them** (`node tools/run-tests.mjs`):
- **Quick checks**, needing no site, about a minute: the rules of the checking service (`npm test` in `functions`, including the shared lesson rules of D-133), the website's rules and type check, and the lesson check on every lesson. **GitHub runs the quick checks by itself after every push** (`.github/workflows/checks.yml`), so a mistake shows up even when nobody ran them.
- **End-to-end tests** (`--e2e`): every `tools/test-*.mjs`, on the test site, after deploying there. They sign in as test users and the loading program, change test data and clean up after themselves. Tests that send real email run only with `--with-email`. Programs that make up or wipe data (tests, the reset, filling a test student) refuse to run on any site but the test site, so they can never touch the alpha site or the real site.

Before anything goes to the test site, Claude runs automatic tests:
- **Permission tests**: try to break the rules in section 4.3, for example a student trying to read another student's grades. These must all be blocked.
- **Grading tests**: check every scoring case in REQ-6.3, due-date penalties and redo rules.
- **Screen tests** (`tests/screens`, D-80): a robot opens a browser at a Chromebook size (1366 by 768) on the test site and goes through the main flows, in Hebrew, Arabic and English, in each of the four browsers: Google Chrome, Microsoft Edge, Firefox and WebKit (REQ-11.1, D-84). WebKit is the engine inside Safari; Claude's computer runs Windows, so the robot can't open Safari itself. WebKit on Windows is close to Safari but not the same (for example in fonts, sound formats and microphone access), so Safari on a real Mac is checked by a person.
  1. a student goes through the Archimedes teaching lesson: right, wrong then right, wrong twice and a check-again question, fill in the blanks, an open answer, a reload (the lesson opens where the student stopped), and a number question in the practice lesson
  2. the terms of use come first for a student who hasn't agreed yet
  3. a student joins the test class with its class code, after a mistyped code shows "check the code"
  4. a teacher opens the class dashboard, sees a student's finished work, grades an open answer with a comment, and sees the grade in the grade table

  5. the terms of use and the accessibility statement open from the links at the bottom of the page

  On every screen it visits, the robot checks: no text in another language, apart from lesson content and names (REQ-9.1); the page direction (REQ-9.2); no errors in the browser's console; no sideways scrolling (REQ-11.1); no status shown by colour alone (REQ-12.3); and **accessibility** (REQ-12.9, D-86), with axe-core, a widely used checking program, for every rule of WCAG 2.0 levels A and AA (the basis of Israeli standard 5568: colour contrast, names for fields and buttons, page structure and more), plus three checks of our own: no text smaller than 15 pixels; the page enlarged to 200% (the same page in a window half as wide) still fits, with nothing cut off; and pressing Tab moves through the page, always showing clearly where the keyboard is, without getting stuck. Any problem is listed for that screen, in that browser and language, and the test counts as failed. Not checked automatically (later, REQ-12.9): descriptions of pictures inside lessons, which teachers write, and a check with a real screen reader by a person. It saves a screenshot of each screen and writes a short report (`tests/screens/out/report.html`).
- **Browser tests** (`tests/screens/browsers.mjs`): in the same four browsers, the robot checks that the site opens; records an answer with a pretend microphone; plays every browser's recording in every other browser; checks that formulas are drawn and the time on a lesson is sent; and goes through the automatic sign-out (REQ-3.5) with the test site's shortened times: the warning 2 minutes before, "Stay signed in", signing out, the half-typed open answer still there after signing in again on the same page, and signing out at the time limit even with activity. Things WebKit's Windows build can't do (recording, and playing WebM sound) are listed as "not checked here", for a person to check in Safari on a Mac.
- **Browser check and sign-out rules** (`npm test` in `web`): which browser descriptions are let in and which are not, and when the sign-out warning and sign-out come with the real times (28 and 30 minutes, 8 hours).

### 8.2 Acceptance checks (Gil)
Gil checks each requirement's acceptance criteria on the test site. For each feature, Claude tells Gil:
- which REQ numbers it covers
- which test accounts to use
- what to try

---

## 9. Building blocks (for future developers)

| Part | Technology |
|---|---|
| Website | React with TypeScript, built with Vite |
| Lesson editor (stage 2) | Tiptap (a block-based editor that supports right-to-left text) |
| Formula display (and editor in stage 2) | MathLive, with formulas stored as LaTeX |
| Lesson loading program (stage 1) | A small Node.js program in this project that reads lesson files |
| Translations | i18next |
| Sign-in | Firebase Authentication (Google) |
| Database | Cloud Firestore, region me-west1 (Tel Aviv) |
| File storage | Cloud Storage for Firebase, region me-west1 |
| Checking service | Cloud Functions for Firebase |
| Website hosting | Firebase Hosting |
| Automatic tests | Node's own test runner, Playwright, axe-core; GitHub Actions for the quick checks |
| Code licence | AGPL-3.0 (D-5) |

Reasons are in decision D-16.

### 9.1 How the code is organised (architecture review, 2026-12-14)
- **`functions/`**, the checking service. `index.js` only lists the functions. `services/` has one file per job: `lessons.js` (opening lessons, answers, finishing, tips, redo, time, trying, removed questions), `classes.js` (classes, codes, giving lessons, levels, due dates, co-teachers), `following.js` (dashboard, teacher home, results, grading, red flags, sending back, notes), `exams.js`, `messages.js`, `recordings.js`, `terms.js`, `email.js`, `comments.js`, `courseEditor.js`, and `common.js` for what several of them use. Rules that read nothing from the database are in their own small, tested files (`check.js`, `dashboard.js`, `levels.js`, `time.js`, `classcode.js`, `courses.js`, ...).
- **`functions/shared/`**: rules used by both the checking service and the website, so the two always decide the same way (D-133): the course order and due dates (`courseOrder.ts`) and which of a student's lessons are open, locked or done (`classwork.ts`). They are kept in `functions/` because only that folder is sent to Google Cloud; the website reads them from there.
- **`web/src/`**, the website. `pages/` has the screens; the teacher's following screens are in `pages/follow/`, one file each. Every screen calls the checking service through `api.ts`.
- **`tools/`**: the loading program, admin tasks, the lesson check, `run-tests.mjs` and the end-to-end tests.

---

## 10. Open design questions

All four design questions (D-Q1 to D-Q4) were answered on 2026-11-20; see section 14 of requirements.md.

---

## 11. Requirement coverage

Which part of the system delivers each group of requirements:

| Requirements | Delivered by (section) |
|---|---|
| REQ-1.1 (open, attribution, licence) | Database: lesson creator and "based on" fields (3.2); licence shown in the lesson player (2.3) |
| REQ-2.1 to 2.3 (roles, edit mode) | Accounts and permissions (4.2) |
| REQ-3.1 to 3.4 (sign-in, access) | Accounts and permissions (4.1, 4.3) |
| REQ-3.5 (automatic sign-out) | Automatic sign-out (4.1.1) |
| REQ-4.1 to 4.10, 4.24, 4.38, 4.39 (lessons, courses, loading, course editor) | Getting lessons into Evolora (2.2), lesson versions (3.2), permissions (4.3) |
| REQ-5.1 to 5.26 (classes, dashboards, review, messages, levels, grades shown or hidden, exam windows) | Website screens (2.1), classes and assignments (2.6), checking service (5), permissions (4.3), email (7.4) |
| REQ-6.1 to 6.15 (student learning, help tips) | Lesson player (2.3), student home, class and course pages (2.6), checking service (5), audio (6) |
| REQ-4.11 to 4.26 (question features, topics, exams) | Lesson player (2.3), checking service (5.1) |
| REQ-8.1 (subjects, grades) | Lesson details in the database (3.1) |
| REQ-9.1 to 9.4 (languages, direction) | Languages and direction (2.4) |
| REQ-10.1 to 10.4, 10.7 (privacy, class-code alerts) | Permissions (4.3), Israel region and backups (3.3, 7.1) |
| REQ-10.8 (terms of use) | Terms of use (2.12, 2.13) |
| REQ-5.33 (time on lessons), REQ-4.29 (word explanations), REQ-9.5 (class language) | 2.13 |
| REQ-5.34 (sent-back count), REQ-5.33 groundwork (answer times) | Sent-back count and answer times (2.12) |
| REQ-11.1 to 11.3 (platform, hosting, size) | Screen size and browsers (2.5, 2.5.1), audio formats (6), hosting (7) |
| REQ-12.4 to 12.6, 12.8 (test site, user switching, test data, students-only address) | Test site (7.3) |
| REQ-12.1 to 12.3 (speed, no lost work, accessibility) | Lesson player saves after every answer (2.3); tested in screen tests (8.1) |
| REQ-12.10 (accessibility statement) | Terms of use and the accessibility statement (2.12) |
