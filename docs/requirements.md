# Evolora: Requirements

**Status:** Draft 8: teacher screens added (2026-11-22); still in review
**Last updated:** 2026-11-20

## How to read this document

- Each requirement has a number, such as **REQ-5.2**. The first number is the section, the second is the requirement within it.
- Each requirement has **acceptance criteria**: checks you can do yourself in the app to confirm it works.
- Each requirement has a **priority**: **MVP** (must be in the first version) or **Later**.
- Open points are marked **OPEN Q-n** and collected in section 14.
- Terms are used as defined in [glossary.md](glossary.md).

---

## 1. Product overview

Evolora helps students learn on their own, guided by teachers. Creators build lessons made of material (text, images, formulas, video, audio, simulations) and questions that students must answer to move on. Teachers give lessons to their classes, follow progress, review answers and give feedback. Everything in Evolora, both the software and the lessons, is open and shared, in the spirit of Wikipedia.

The first users are 5 teachers and about 120 seventh-grade students at Gil's school, using Chromebooks and the school's Google accounts.

**REQ-1.1: Open and shared** (Priority 2: should have)
Every lesson in Evolora can be used by any teacher and copied and edited by any creator. The creator's name always stays attached to their work. A creator's real name is shown only if they agree; Gil asks each pilot teacher before their first lesson is loaded. A teacher who doesn't agree is shown as "מורה אנונימי/ת" ("anonymous teacher" in English lessons), because lesson files are public on GitHub (Gil, D-79). Lessons are shared under the **CC BY-SA 4.0** licence (the Wikipedia licence). The software code is open source under the **AGPL-3.0** licence (a GNU licence for websites).

*Acceptance criteria:*
- [ ] Every lesson shows the name of its creator, and of the original creator if it is a copy.
- [ ] A lesson by a teacher who didn't agree to be named shows "מורה אנונימי/ת" as its creator, and their name appears nowhere in the lesson file.
- [ ] Every lesson shows that it is shared under CC BY-SA 4.0.
- [ ] Before publishing a lesson for the first time, the creator is told that it will be shared under this licence.

**REQ-1.2: Key principle: each student progresses at their own pace** (Priority 1: foundation)
A major goal of Evolora is individual progress. Slower students get more practice; fast and strong students go further and deeper. Many requirements serve this principle: student levels (REQ-5.18, 6.10), extra practice questions (REQ-4.21), opening lessons early for individual students (REQ-5.20), and course orders that let students choose their practice (REQ-5.8). Every new feature is checked against it.

*Acceptance criteria:*
- [ ] In one class, two students can be at different points of the same course: one has opened lessons ahead of the class, the other is still practising an earlier topic.

**REQ-1.3: Key principle: every student masters every level 1 question** (Priority 1: foundation)
Everything marked level 1 is the core that every student must know well. For every level 1 question, each student either answers it correctly (directly, after the hint, or through a check-again or extra practice question) or is **flagged** to the teacher. The teacher then makes sure the student understands, and clears the flag (REQ-5.19).

*Acceptance criteria:*
- [ ] For every student, the teacher can see which level 1 questions are not yet mastered: each one is either answered correctly or has an open red flag.
- [ ] A student with an open red flag stays visible on the class dashboard until the teacher clears it.

---

## 2. Users and roles

**REQ-2.1: Four roles** (Priority 1: foundation)
Evolora has four roles: **system admin**, **teacher**, **creator** and **student**. One person can hold several roles; for example, a teacher who switches on edit mode is also a creator. In stage 1 there is no lesson creation inside Evolora (D-33): Gil writes lessons with Claude as lesson files, so the creator role starts being used in Evolora only in stage 2.

*Acceptance criteria:*
- [ ] A system admin can see which role each person has.
- [ ] A person with several roles can reach the features of all of them without signing in again.

**REQ-2.2: System admin registers teachers** (Priority 1: foundation)
Only a system admin can make someone a teacher. Anyone else who signs in is a student. In stage 1 there are no admin screens: the system admin's tasks (adding teachers, loading lessons and courses, resetting the test site) are done by asking Claude (D-47). Admin screens come in stage 2, except the comments inbox (REQ-4.27) and the course editor (REQ-4.38). A system admin is also a teacher (D-117): the admin has every teacher feature, such as creating classes, plus the admin pages (the comments inbox, REQ-4.27).

*Acceptance criteria:*
- [ ] The admin enters a teacher's email address; when that person signs in, they see the teacher features.
- [ ] A person not registered as a teacher signs in and sees only student features.
- [ ] The admin can remove the teacher role from someone.

**REQ-2.3: Edit mode for teachers** (Priority: Later, stage 2; see D-33)
Any teacher can switch on edit mode to create and edit lessons and courses.

*Acceptance criteria:*
- [ ] A teacher can switch edit mode on and off.
- [ ] With edit mode on, the teacher sees the tools for creating and editing lessons.

**REQ-2.4: Creators who are not teachers** (Priority: Later)
A system admin can register a person as a creator only, for example someone from the Ministry of Education who writes lessons but does not run classes.

*Acceptance criteria:*
- [ ] A creator-only person can create and edit lessons but cannot create classes.

**REQ-2.5: Schools** (Priority 1: must have; Gil, 2026-11-24, D-69)
A **school** holds teachers. When the system admin makes someone a teacher, they also put them in a school (in stage 1, Claude does both, with no screen, D-47). Only teachers of the same school can be added to a class as co-teachers (REQ-5.5). Each class remembers the school of the teacher who created it.

*Acceptance criteria:*
- [ ] Teacher A and Teacher B are in the same school: A adds B to a class, and B sees it.
- [ ] Teacher C is in another school: A tries to add C, and sees a message that C is in a different school.

---

## 3. Accounts, sign-in and access

**REQ-3.1: Sign in with Google** (Priority 1: foundation)
People sign in with their Google account. There are no separate Evolora passwords.

*Acceptance criteria:*
- [ ] On a school Chromebook, clicking "Sign in with Google" takes you into Evolora with your Google account.

**REQ-3.2: Any Google account during the pilot** (Priority 1: foundation)
During the pilot, people sign in with a regular Google account, such as a Gmail address. School accounts (@taded.org.il) can't be used yet, because a website using them must first be approved by the Ministry of Education (decision D-19).

A new person who signs in is a student with no classes. They see nothing except an empty home page with a box to enter a class code. They can only see lessons once they join a class (OPEN Q-15).

*Acceptance criteria:*
- [ ] Signing in with a Gmail account works.
- [ ] A new person who hasn't joined a class sees only the "enter class code" box, and no lessons, classes or people.

**REQ-3.3: Other sign-in methods** (Priority: Later)
Allow school accounts (@taded.org.il) after Ministry of Education approval, and the Ministry of Education sign-in.

*Acceptance criteria:* to be written when this requirement is planned in detail.

**REQ-3.4: People only see what they are allowed to** (Priority 1: foundation)
Each person sees only what their role and classes allow.

*Acceptance criteria:*
- [ ] A student cannot open any teacher screen, even by typing its web address.
- [ ] A teacher cannot see a class they do not teach.
- [ ] A student cannot see another student's answers, grades or messages.
- [ ] A lesson that the student's pages show as locked (by the course order, a due date that locks, a lesson sent back to go over first, or an exam with a lock) can't be opened or answered even by going around the website (D-133). To try it: a student has a lesson open; the teacher gives an exam that locks all of Evolora, open now; the student's next answer in that lesson is not accepted, with the message "This lesson is locked now, so your answer wasn't sent", and the student can't send their teacher a message until the exam ends.

---

## 4. Lessons: content and creation

**Stage 1 (decision D-33):** lessons are not created inside Evolora. Gil, and pilot teachers who want to write lessons, write each lesson with Claude Code as a **lesson file** (REQ-4.25). Teachers send their finished lesson files to Gil, and Claude loads them into Evolora (REQ-4.24). Stage 1 concentrates on what teachers and students see and do.

So in this section, wherever a requirement says that "the creator writes" or "the creator sets" something (hints, levels, topics, video times and so on), in stage 1 this means it is written in the lesson file. The screens for creating and editing lessons inside Evolora (REQ-2.3, 4.1, the editing part of 4.2, the formula editor in 4.3, 4.6, 4.8) come in stage 2. The first creating screen, the course editor (REQ-4.38, D-123), is already here, for system admins. Acceptance criteria that mention the lesson builder are checked in stage 2; in stage 1, the same check is done by Claude when loading the lesson file.

**REQ-3.5: Automatic sign-out** (Priority 1: foundation; Gil, 2026-11-27, D-85)
To meet the Ministry of Education's security standard (sections 4.1.6 and 4.1.7; see `docs/moe-approval-steps.he.md`, section 12.6), Evolora signs a person out:
- after **30 minutes with no activity**: no typing, clicking or scrolling, and no video or audio playing in Evolora;
- after **8 hours** in any case, even with activity.

These are the standard's limits for sensitive data. Evolora holds students' answers, grades and voice recordings, so the stricter limits apply. Two minutes before an inactivity sign-out, Evolora shows a message in the person's language: "You will be signed out in 2 minutes", with a **"Stay signed in"** button. Nothing is lost: an answer being typed is saved as a draft first (REQ-12.2). After signing in again, the person returns to the same page.

*Acceptance criteria:*
- [ ] Leave Evolora open with no activity: after 28 minutes the warning appears, and after 30 minutes Evolora is at the sign-in page.
- [ ] Pressing "Stay signed in" in the warning keeps the person signed in for another 30 minutes.
- [ ] A student watching a 40-minute video in a lesson is not signed out while the video plays.
- [ ] A half-typed open answer is still there after signing out and in again.
- [ ] After 8 hours Evolora signs the person out, even if they were active the whole time.
- [ ] On the test site, Claude can shorten both times for a demonstration, so Gil does not have to wait 30 minutes.

**REQ-4.1: Create a lesson** (Priority: Later, stage 2; see D-33)
In edit mode, a creator creates a lesson with a title, a short description, a lesson language (Hebrew, Arabic or English), a subject and a grade level.

*Acceptance criteria:*
- [ ] A creator can create a lesson, fill in these details, save it and find it again later.

**REQ-4.2: Lesson content blocks** (Priority 1: foundation)
A lesson is a sequence of blocks, shown to the student in order. In stage 1 the blocks come from the lesson file; in stage 2 the creator can also add, edit, reorder and delete them in the lesson builder. Block types:
- **Text**: with headings, bold, italics, lists and links
- **Note box**: a highlighted text box, for example "Historical note"
- **Quote**: a quotation, such as a verse from the Bible, shown in a classic Hebrew font (David), with its source under it (Gil, D-54)
- **Image**: uploaded from the computer, with an optional caption and a required source (see REQ-4.15)
- **Table**: rows and columns of text and numbers
- **Formula**: see REQ-4.3
- **Video**: a YouTube video, played inside the lesson window, optionally only a part of it (see REQ-4.23)
- **Audio**: an uploaded audio file or a link, played inside the lesson (or opened in a new tab if the website doesn't allow playing it inside Evolora, as with some podcast sites)
- **Simulation**: a link to an outside website, shown inside the lesson where the website allows it
- **Link list**: a list of further-reading links with a title for each
- **Solved example**: a question with its full answer, shown to the student as an example, with nothing to answer. It is shown as "Question: ..." followed by "Answer: to calculate ..., you ...". (Added 2026-11-21; see the circles lesson, which has two in each topic.)
- **Question**: see REQ-4.4

*Acceptance criteria:*
- [ ] A test lesson with one block of each type shows every block correctly to a student.
- [ ] Gil's first lesson (Archimedes and density) can be fully rebuilt in Evolora: story text, 6 images with captions, the metals density table, note boxes, podcast link, videos, the density simulation and the questions.
- [ ] (Stage 2) A creator can move a block up or down and delete it.
- [ ] A YouTube video plays inside the lesson without leaving Evolora.
- [ ] In the circles lesson, each of the four videos plays inside the lesson, and the questions about it come right after it.
- [ ] If a simulation website refuses to be shown inside Evolora, the student sees a button that opens it in a new tab.
- [ ] In the circles lesson, the verse from the Book of Kings ("ויעש את הים מוצק...") is shown in a classic, Bible-like Hebrew font, with its source (ספר מלכים א', פרק ז', פסוק כ"ג) under it in the regular font.

**REQ-4.3: Formulas** (Priority 1: must have)
Formulas display properly inside Hebrew, Arabic and English text. In stage 1 formulas are written in the lesson file. In stage 2, creators write them with a visual editor (buttons and typing, no code).

*Acceptance criteria:*
- [ ] The formulas in the circles lesson (for example P = π × D and S = πR²) display correctly to the student.
- [ ] (Stage 2) A creator can write a fraction, a power, a square root and a Greek letter without typing any code.
- [ ] (Stage 2) The formula looks the same to the student as it did in the editor.
- [ ] A formula written inside a Hebrew (or Arabic) sentence is shown on a line of its own, left-to-right, so Hebrew and math are never mixed on one line (Gil, D-53). For example, in the circles lesson's solved example about a diameter of 14 cm, "R = D ÷ 2 = 14 ÷ 2 = 7 ס"מ" appears as "R = D ÷ 2 = 14 ÷ 2 = 7" on its own line under the Hebrew sentence, reading correctly from left to right, followed by the line "כלומר 7 ס"מ." (the unit is never inside the formula line).
- [ ] Formulas in tables and in answer choices stay where they are.

**REQ-4.4: Question types for the first version** (Priority 1: foundation)
- **Multiple choice**: one correct answer, or several. Checked automatically.
- **Open written answer**: checked by the teacher. Until the teacher checks it (grades it, marks it up or comments on it), the student can press **"Edit the answer"** and change it, as often as they like; the new text replaces the old one, and no earlier versions are kept (Gil, 2026-12-15, D-140). After the teacher checks it, it can't be edited.
- **Recorded audio answer**: the student records on the Chromebook; checked by the teacher.

For each question, the lesson file (in stage 2, the creator) sets:
- the correct answer(s) (multiple choice)
- **grading instructions** describing a good answer (open and audio questions)
- (much later, D-56) a **grade weight**; until then every question counts equally

*Acceptance criteria:*
- [ ] A loaded lesson can contain each of the three question types, and each works for the student.
- [ ] A multiple choice question with two correct choices accepts only the right combination.
- [ ] The teacher sees the grading instructions of an open or audio question on the grading page (REQ-5.12).
- [ ] (Much later, D-56) A question given double weight in the lesson file counts double in the lesson grade.
- [ ] As a student, answer a written question, press "Edit the answer", change the text and save, twice. The teacher's grading page shows only the last text. After the teacher grades, marks up or comments on it, the button is gone and the service refuses an edit (D-140).

**REQ-4.5: Questions block progress** (Priority 1: foundation)
When a student reaches a question, they must answer it before they can see the rest of the lesson. Attempts and scoring are in REQ-6.3.

*Acceptance criteria:*
- [ ] As a student, you cannot scroll or click past an unanswered question.

**REQ-4.6: Preview as a student** (Priority: Later, stage 2; see D-33)
A creator can go through the lesson exactly as a student would, without the answers being recorded as a real student's. In stage 1, Gil checks each new lesson on the test site as a test student instead (REQ-12.4, 12.5).

*Acceptance criteria:*
- [ ] A creator can preview a lesson, answer its questions, and no grade appears on any dashboard.

**REQ-4.7: Lesson versions** (Priority 3: later)
When a lesson that students have already started is changed (in stage 1: when Claude loads a new version of its lesson file), students who started it finish the version they started. Students who start it afterwards get the new version. Existing answers and grades are kept.

*Acceptance criteria:*
- [ ] Student A starts a lesson. A question is changed and the lesson loaded again. Student A still sees the old question.
- [ ] Student B starts the lesson after the change and sees the new question.
- [ ] Student A's earlier answers and grades are unchanged.

**REQ-4.8: Copy any lesson** (Priority: Later, stage 2; see D-33)
Any creator can copy any lesson and edit the copy as their own. The copy shows both the new creator and the original creator. The original lesson does not change.

*Acceptance criteria:*
- [ ] A creator copies another creator's lesson, edits it, and the original is unchanged.
- [ ] The copy shows "Based on a lesson by [original creator]".

**REQ-4.9: Lesson library** (Priority 3: later)
Teachers can browse and search all lessons by title, subject, grade level, language and creator, to choose lessons to assign.

*Acceptance criteria:*
- [ ] A teacher can find a lesson by searching its title.
- [ ] A teacher can filter lessons to show only Hebrew, 7th-grade math lessons.

**REQ-4.10: Courses** (Priority 1: must have)
A course is an ordered list of **teaching lessons**. Each teaching lesson has **zero or more practice lessons** (for example, none, one, or three), which the course's creator names and pairs with it. A practice lesson or an exam can also stand on a line of its own (REQ-4.38). In stage 1, courses are written as **course files** by Gil with Claude, or by pilot teachers with Claude Code (sent to Gil, who loads them), like lessons (D-37). A system admin can also create and edit courses inside Evolora, in the course editor (REQ-4.38, D-123); in stage 2 teachers can too, with edit mode (REQ-2.3). A course is either **public** (listed in the course library) or **private**, which means unlisted: it doesn't appear in the course library and only classes it is assigned to can use it, but its lessons are still open to everyone in the lesson library.

When a lesson is added to a course that classes already have, every class that has the course gets the new lesson by itself, with the same students as the rest of the course (D-72). The teacher doesn't need to give the course again. A lesson taken out of a course stays open to classes that already had it, so students don't lose their work.

*Acceptance criteria:*
- [ ] A course is given to a class. A practice lesson is then added to the course file and loaded. The class's students see the new practice lesson in the course and can open it, and the teacher sees it on the class's follow-up page, without giving the course again.
- [ ] A course file with 3 teaching lessons, the first with 2 practice lessons and the second with none, loads and shows the lessons in the right order and pairing.
- [ ] A system admin can create a course from 3 existing lessons and change their order (REQ-4.38); teachers can in stage 2.
- [ ] A public course appears in the course library; a private one does not.
- [ ] The lessons inside a private course can still be found in the lesson library.

**REQ-4.15: Image sources** (Priority 2: should have)
For every image, the creator must say where it comes from, as on Wikipedia. Lessons are shared under CC BY-SA, so every image must be allowed to be shared that way. The choices are:
- **My own work** (photo or drawing by the creator)
- **AI-generated** (with the name of the AI tool, if known)
- **From another source**: the creator enters the author, a link to the original, and its licence (for example, "Public domain" or "CC BY-SA 4.0")

Students see a small "Source" note under each image. Clicking it shows the full details.

*Acceptance criteria:*
- [ ] A creator can't save an image without choosing its source.
- [ ] For "From another source", the author, link and licence must all be filled in.
- [ ] A student can click "Source" under an image and see where it comes from.
- [ ] In the Archimedes lesson, the Renaissance woodcut shows its Wikimedia Commons source, and the other images show "AI-generated".

**REQ-4.16: Two attempts, a hint and a full solution** (Priority 1: must have)
Every multiple choice question, and every type-a-number question (REQ-4.22), gives the student **2 attempts**. For each one, the creator writes in advance:
- a **hint**: short guidance on how to solve the question, without giving the answer
- a **full solution**: the question solved step by step

After the 1st wrong attempt, Evolora shows the hint and the student tries again. After the 2nd wrong attempt, Evolora shows the full solution with the correct answer, and right away asks a check-again question (REQ-4.17). Scoring is in REQ-6.3.

*Acceptance criteria:*
- [ ] A creator can write a hint and a full solution for a multiple choice question.
- [ ] As a student, a wrong answer shows the hint and lets you try once more.
- [ ] A second wrong answer shows the full solution, followed at once by a check-again question.
- [ ] There is no 3rd attempt.
- [ ] In the Archimedes lesson, each multiple choice question shows the hint and solution written for it.

**REQ-4.17: Check-again questions** (Priority 1: must have)
The creator adds a bank of one or more **check-again questions** to each multiple choice and type-a-number question, to check that the student understands after seeing the full solution:
- If the question is a **calculation** (for example, "what is the density of this block?"), the check-again question is a similar calculation with different numbers or materials.
- If the question is about **understanding** (for example, "why did the king have a doubt?"), the check-again question asks the same thing in different words, mostly with different answers.

Right after the full solution (REQ-4.16), Evolora picks one check-again question from the bank at random and asks it. The check-again question has **2 attempts**, like the original question (Gil, Q-19): after a wrong 1st attempt the student tries again (the creator may write a hint for the check-again question; otherwise the original question's hint is shown again). If the 2nd attempt is wrong too, Evolora shows the correct answer, the teacher gets a **red flag** for that student and question, and the student continues. The check-again question doesn't change the grade: the original question already scored 0, and the check-again question decides only whether the teacher gets a red flag (Gil, Q-31).

*Acceptance criteria:*
- [ ] A creator can add several check-again questions under a multiple choice question.
- [ ] As a student, right after the full solution you get one check-again question; different students may get different ones.
- [ ] A wrong 1st answer to the check-again question lets the student try once more.
- [ ] Two wrong answers to the check-again question show its correct answer and send a red flag; the teacher sees it on the class dashboard (REQ-5.10) with the student's name and the question.
- [ ] Answering it correctly, on the 1st or 2nd attempt, sends no flag.

**REQ-4.18: Question levels** (Priority 2: should have)
Every question has a **level** from 1 to 3: 1 is the easiest, 3 the hardest. The creator sets it, and a new question starts at level 1. Who sees which questions is in REQ-6.10.

For example, in the Archimedes lesson most questions are level 1, the tungsten question is level 2, and the challenge question about ships is level 3.

*Acceptance criteria:*
- [ ] A creator can set each question to level 1, 2 or 3.
- [ ] (Stage 2) In the lesson builder, each question shows its level.

**REQ-4.19: Answers in random order** (Priority 2: should have)
In every multiple choice question (including check-again questions), Evolora shows the choices in a random order, different for each student, so that students sitting next to each other can't simply copy "the second answer". A student who leaves and comes back sees the same order as before.

*Acceptance criteria:*
- [ ] Two test students open the same question and see the choices in different orders (try a few questions; sometimes the order may match by chance).
- [ ] Closing and reopening the lesson keeps the same order for the same student.
- [ ] The correct answer is still marked correct, whatever its position.

**REQ-4.20: Teaching, practice and exam lessons** (Priority 1: must have)
Every lesson has a type, and students always see it marked on the lesson ("Teaching", "Practice" or "Exam"). When creating a lesson, the creator chooses its type:
- **Teaching lesson** (in Hebrew: שיעור הקניה): teaches new material, with text, media and questions, like the Archimedes lesson.
- **Practice lesson** (in Hebrew: שיעור תרגול): only questions, on material the students have already learned. No new material. This matters most in mathematics.
- **Exam** (in Hebrew: מבחן): questions only, like a practice lesson, but with exam rules (REQ-4.26).
- **Summary lesson** (in Hebrew: שיעור סיכום): the important material of a teaching lesson, with no questions, to read and keep before the exam (REQ-4.36, Gil, 2026-12-05).
- **Teaching materials** (in Hebrew: חומרי לימוד): only the videos, simulations, recordings and links of a teaching lesson, collected in one place (REQ-4.37, Gil, 2026-12-06).

*Acceptance criteria:*
- [ ] Every lesson shows its type ("Teaching", "Practice" or "Exam") on the course page, the class page and the lesson itself, in the student's language.
- [ ] The lesson library shows each lesson's type.
- [ ] A practice lesson contains questions only: new questions on material already taught, never new material (Gil, Q-23). Like other lessons, it can have hints, solutions, check-again questions, extra practice questions, levels and help tips.

**REQ-4.21: Topics, with a minimum number of questions** (Priority 1: must have)
A creator can divide a lesson into **topics** (for example, in the circles lesson: what a circle is, the circumference, the number π, the area). Every student must answer at least a **minimum number of questions correctly** in each topic before moving on to the next one, whatever their student level (REQ-6.10). A student who reaches the minimum moves on (Gil, Q-24). The details (Gil, Q-26):
- The creator marks some questions in a topic as **extra practice**. Extra practice questions are asked, in order, only until the student reaches the minimum; students who have reached it skip them. All other questions, including challenge questions at levels 2 and 3, are always asked.
- A correct answer to a check-again question counts toward the minimum.
- Multiple choice, number, drag-and-drop and fill-in-the-blanks questions all count; a drag-and-drop or fill-in-the-blanks question counts as correct when it ends right, on any attempt (Gil, 2026-11-26).
- Open and audio questions don't count, because the teacher grades them later.
- If a student runs out of extra practice questions without reaching the minimum, they continue to the next topic, and the teacher gets a red flag.
- Extra practice questions have a hint and a full solution, but they don't need a check-again question: the next extra practice question plays that part.

- The **creator** sets a default minimum for the lesson: for example, 3 for the circles lesson, and 1 for the Archimedes lesson.
- The **teacher** can change it when assigning the lesson (REQ-5.9).

*Acceptance criteria:*
- [ ] During a topic, the student sees "Correct answers in this topic: 1 of 2 needed", so it is clear how many are still needed (Gil, 2026-12-02, from the QA review).
- [ ] A creator can group blocks into topics and give each topic a name.
- [ ] A creator can set the lesson's default minimum number of questions per topic.
- [ ] When assigning the circles lesson, the teacher sees 3 as the minimum and can change it.
- [ ] If a topic has fewer level 1 questions than the minimum, Claude's loading check warns about it (in stage 2, the lesson builder warns the creator), and the assignment screen warns the teacher (because level 1 students would not reach the minimum).
- [ ] As a test student in the circles lesson, the next topic opens only after you answer 3 questions in the current topic correctly.
- [ ] A student who answers every question correctly skips the extra practice questions.
- [ ] A student who gets one question wrong gets extra practice questions until they have 3 correct answers.
- [ ] A student who runs out of extra practice questions moves on, and the teacher sees a red flag.

**REQ-4.23: Videos inside the lesson** (Priority 1: must have)
YouTube videos are shown with YouTube's own player, **embedded in the lesson window**: the student watches without leaving Evolora, and the video stays on YouTube. For each video, the creator:
- pastes the YouTube link
- may set a **start time** and an **end time** (for example, 1:20 to 3:05), when only part of the video is needed; the player then starts and stops there
- records the **source**: the channel name, filled in automatically from the link
- may ask for **subtitles** in a language (for example Hebrew), for a video in another language; the video then starts with subtitles in that language already on (D-124)

**Subtitles (D-124):** if the video has its own subtitles in the chosen language, those are shown. Otherwise YouTube translates the video's subtitles automatically; this translation is made by a machine, so it can be awkward. The student can turn the subtitles off with the player's CC button. If YouTube can't show subtitles in that language, the video still plays, without them.

Evolora uses YouTube's **privacy-enhanced mode**, which doesn't store tracking information about the student until they press play. Ads may appear before or during some videos; see decision D-32. If a video's owner doesn't allow it to be embedded, the student sees a button that opens it on YouTube instead.

*Acceptance criteria:*
- [ ] Each video in the circles lesson plays inside the lesson window.
- [ ] A creator sets start 0:30 and end 1:00; as a student, the video starts at 0:30 and stops at 1:00.
- [ ] Under each video, the student sees its source (the channel name), and clicking it opens the video on YouTube.
- [ ] A video whose owner doesn't allow embedding shows an "Open on YouTube" button instead of an error.
- [ ] In the oxygen lesson, the photosynthesis video (in English) starts with Hebrew subtitles on, without the student touching anything; the CC button turns them off.
- [ ] A video without a subtitles request starts with no subtitles, as before.

**REQ-4.22: Type-a-number questions** (Priority 1: must have)
A new question type: the student types a number, and Evolora checks it automatically. The creator enters the correct answer and the unit (for example, "ס\"מ"), which is shown next to the box. An answer is accepted if it is correct to one digit after the decimal point: it may differ from the exact answer by up to 0.1. For example, if the exact answer is 11.46, then 11.5 and 11.4 are accepted, but 11 is not.

Type-a-number questions have the same 2 attempts, hint, full solution and check-again question as multiple choice questions (REQ-4.16, REQ-4.17).

*Acceptance criteria:*
- [ ] A creator can write a type-a-number question with its answer and unit.
- [ ] As a student, typing 11.5 or 11.46 for an exact answer of 11.46 is marked correct; typing 12 is marked wrong.
- [ ] The box accepts a decimal point and numbers like 7,850 or 7850, and rejects letters with a friendly message, without using up an attempt.
- [ ] In the circles lesson, all of Gil's calculation questions, and their check-again questions, are type-a-number questions.

**REQ-4.24: Loading lesson files** (Priority 1: foundation)
Claude loads a lesson file, with its images, into Evolora with one command (course files are loaded the same way, REQ-4.10): first into the test site, and after Gil has checked it there, into the real site. Before loading, Claude's loading check makes sure the file is complete: every block is a known type, every image has its file and source, every question has its answer, and every topic has enough questions. If anything is wrong, nothing is loaded and Claude reports what to fix. Loading a changed lesson again follows the lesson versions rule (REQ-4.7).

**Pulling a lesson out** (D-119): when a lesson's creator asks, Claude pulls the lesson out, with any summary or teaching materials made from it: it is taken off the sites, out of its courses and out of the classes that were given it, together with the students' work on it, and out of GitHub. A copy of the lesson files stays only on Gil's computer, in the `pulled-out-lessons` folder, which is never pushed. Before anything is removed, Claude saves a copy of the site records it removes outside the project, and checks that no real student's work would be lost; if some would, Claude asks Gil first.

*Acceptance criteria:*
- [ ] The Archimedes lesson and the circles lesson are loaded into the test site, and look and work as described in their lesson files.
- [ ] A lesson file with a missing image source is refused, with a clear message saying which image.
- [ ] After Gil approves a lesson on the test site, the same lesson appears on the real site.
- [ ] Changing a lesson file and loading it again creates a new version (REQ-4.7); students in the middle of the old version are not affected.
- [ ] Pull a lesson out: it no longer appears on the site, in its course or for any student; its files are in `pulled-out-lessons` on Gil's computer and not on GitHub.

**REQ-4.25: Lesson-writing kit for teachers** (Priority 1: foundation)
Pilot teachers can write lessons themselves with Claude Code, using the **lesson-writing kit** in `lessons/teacher-kit`:
- **Rules for Claude** (`lesson-rules-for-claude.md`): the teacher saves it as `CLAUDE.md` in an empty folder, and Claude Code then follows the lesson file format and the lesson rules (image rights, levels, hints, check-again questions, topics, privacy). Claude interviews the teacher, writes the lesson, suggests improvements and runs a final check.
- **A guide for teachers in Hebrew** (`מדריך-למורים.md`): the steps, in plain language, and the important rules. English and Arabic versions will be added later.

When the lesson is ready, the teacher sends the lesson folder (as a zip file) to Gil, who has Claude load it (REQ-4.24). The kit is kept up to date whenever what a lesson may contain changes.

*Acceptance criteria:*
- [ ] A pilot teacher who has never seen a lesson file follows the guide and, with Claude Code, produces a lesson that passes the loading check (REQ-4.24), at most after one round of fixes.
- [ ] The teacher never has to read or write the lesson file format themselves, unless they want to.
- [ ] When Claude is given an image copied from the internet, it explains why it can't be used and offers an alternative.
- [ ] When the lesson format changes, the kit is updated in the same change, and Gil is told to send the new version to the teachers.

**REQ-4.26: Exams** (Priority 3: later)
An exam is a lesson of type "Exam". It has questions only, and these rules:
- **One attempt** for every question. No hints, no full solution and no check-again question during the exam.
- **No extra practice questions**, and the minimum number of questions per topic doesn't apply.
- **The same questions for every student**, whatever their student level (levels don't apply in exams).
- Multiple choice answers still appear in random order for each student (REQ-4.19), to reduce copying.

Decided with Gil (Q-30):
- An exam opens only when the teacher opens it (REQ-5.20), or at the start of its **exam time window** (REQ-5.23), whatever the course order.
- Students can move between the exam's questions and change answers until they press "Submit exam"; after that, nothing can be changed.
- Students see their grade and the correct answers only when the teacher releases the results. The creator may write a full solution for each question, shown then.
- There is no countdown timer; instead, the teacher can set a time window, and can lock everything else during it (REQ-5.23).
- A wrong answer to a level 1 question in an exam sends a red flag, following the mastery principle (REQ-1.3).
- A student can retake an exam only if the teacher allows it.
- There are no help tips during an exam (REQ-6.15).

*Acceptance criteria:*
- [ ] In an exam, a wrong answer shows no hint and no solution, and the question can't be tried again.
- [ ] A level 1 test student and a level 3 test student get exactly the same exam questions.
- [ ] Two test students see the choices of the same question in different orders.
- [ ] An exam inside a course stays locked until the teacher opens it or its time window starts.
- [ ] Before the exam opens, a student can't see its questions in any way, not even by going around the website (D-96).
- [ ] During an exam, the help line and tips don't appear.

**REQ-4.11: Import from Google Docs and Word** (Priority: Later)
A creator can import a Google Doc or Word document, and Evolora turns it into a lesson: text, images and formulas become blocks.

*Acceptance criteria:* to be written when this requirement is planned in detail.

**REQ-4.12: More question types** (Priority: Later; drag-and-drop built first, at Gil's request, D-70)
Short answer checked automatically (a word or a number), math-expression answers, file or photo upload, and drag-and-drop questions (dragging snippets from a bank onto an image).

**Drag-and-drop checking (Gil, D-70):**
- The answer is right only when every spot has its right card.
- **Correcting before checking, without penalty** (Gil, 2026-12-08, D-122): until the student presses Check, they can change their answer freely: drag a placed card to another spot (if that spot has a card, the two swap places) or back to the pile, drop another card on it to replace it, or click it to pick it up again. Only pressing Check uses an attempt.
- The student gets as many attempts as the number of cards (extra cards included) minus 2, and never fewer than 2.
- After each attempt, each placed card gets a green outline if right and a red outline if wrong. Right cards stay locked; wrong cards go back to the pile.
- The hint shows after the first wrong attempt.
- Grades: full on the first attempt, half on the second, a quarter on a later one, 0 if all fail.
- If all attempts fail, the solution shows the right card on every spot, and the teacher gets a red flag. There is no check-again question.

*Acceptance criteria:*
- [ ] As a student, in the circles teaching lesson, place the cards on the circle drawing by dragging, and also by clicking a card and then a spot: both work.
- [x] Place a card on a spot, then, before checking, drag it to another spot and then back to the pile; also click a placed card and then another spot: the card moves each time, and the attempts left don't change. (Gil, 2026-12-10, on the alpha site)
- [x] Drop a placed card onto a spot that has another card: the two cards swap places, and no attempt is used (Gil, 2026-12-10, on the alpha site).
- [ ] Place one card wrongly and check: the right cards have a green outline and stay on their spots, the wrong card has a red outline and goes back to the pile, and the hint appears.
- [ ] The circle question (4 spots and 1 extra card, 5 cards) gives 3 attempts. A question with 4 cards or fewer gives 2.
- [ ] All cards right on the first attempt gives full marks; on the second, half; on the third, a quarter.
- [ ] Fail every attempt: the solution shows the right card on every spot, no check-again question appears, and the teacher sees a red flag for that student and question on the class dashboard.
- [ ] An extra card that fits nowhere can be left out, and the answer is still right.

**REQ-4.13: Simulations built into Evolora** (Priority: Later)
Interactive simulations that run inside Evolora rather than on an outside website.

*Acceptance criteria:* to be written when this requirement is planned in detail.

**REQ-4.14: Lesson marketplace** (Priority: Later)
A place to discover, rate and share lessons widely, beyond the school.

*Acceptance criteria:* to be written when this requirement is planned in detail.

**REQ-4.27: Teachers send comments to the lesson's creator** (Priority 1: must have; moved from stage 2 by Gil, 2026-11-28, D-93)
While reading or trying a lesson (REQ-5.32), a teacher can comment on any part of it, much like adding a comment in Microsoft Word or Google Docs. For example: "I think you should define this term again here."

- **Marking and commenting:** the teacher marks words in the lesson with the mouse (or a finger on a touch screen): in the material, a question, its answers, a hint or a solution. A small button **"💬 הערה ליוצר/ת השיעור"** appears next to the marked words. The keyboard shortcut **Ctrl+Alt+M** does the same.
- **The comment window:** shows the marked words, a box for the comment, and **Send** and **Cancel**. After sending, the teacher sees "The comment was sent".
- **What is kept with a comment:** the lesson, its version (REQ-4.7), the topic and block it is on, the marked words, the comment, who sent it and when. The marked words are kept so the comment still makes sense after the lesson changes.
- **Who receives comments, for now:** lessons are not linked to their creator's Evolora account yet, so every comment goes to the system admin (Gil, REQ-2.2), who fixes the lesson or passes the comment on to its creator. Later, each lesson can be linked to its creator's account, privately in the database and never in the public lesson file (D-79), and comments go straight to the creator.
- **The comments inbox:** a page for the system admin listing all comments, newest first: the lesson, where in it, the marked words, the comment, who sent it and when. Clicking a comment opens the lesson at that place. Each comment can be marked **"done"** or **"not taken"**. The inbox has three folders (D-116): **New** (shown first), **Handled** (comments marked "done" or "not taken") and **All** (last). A marked comment moves to Handled; there it has an **"Open"** button that makes it new again, back in New, so the admin can come back to it later. A reopened comment shows as "New" in the teacher's sent comments too.
- **Notifying the receiver:** the system admin's home page shows how many new comments arrived. Each new comment is also sent by email, with a link to the inbox. Email needs an email service set up in Google Cloud first (docs/setup-google-cloud.md); until then, comments arrive in the inbox only.
- **The teacher's own comments:** a teacher can see the comments they sent, with their mark ("done" or "not taken") once the admin sets it.
- Students never see comments. A comment is about the lesson, so it should not name students; the comment window reminds the teacher of this.

*Acceptance criteria:*
- [ ] As a teacher, open a lesson and mark a few words in its material: the "הערה ליוצר/ת השיעור" button appears next to them. Press it, write a comment and send it: "The comment was sent" appears.
- [ ] Mark words in a question's answer and press Ctrl+Alt+M: the comment window opens with those words.
- [ ] As the system admin, the home page shows "1 new comment" (or more). The comments inbox lists them with the lesson, the marked words, the comment, the teacher and the time.
- [ ] Click a comment in the inbox: the lesson opens at that place.
- [ ] Mark a comment "done": as the teacher who sent it, see it marked "done" in your sent comments.
- [ ] Open the comments inbox: the New folder is shown first. Mark a comment "done" or "not taken": it leaves New and appears in Handled. In Handled, press "Open": it is back in New, and the teacher sees it as "New". All lists every comment.
- [ ] Once the email service is set up: sending a comment sends the system admin an email with a link to the inbox.
- [ ] As a student, mark words in a lesson: no comment button appears.

**REQ-4.28: Explanation after a right answer** (Priority 1: must have)
When a student answers a multiple choice or type-a-number question correctly, Evolora tells them it is right **and shows a short explanation of why**, so the student knows they got it right for the right reason and grows more confident (Gil, 2026-11-23). The creator writes this explanation in advance, in 1 or 2 sentences ("Why it's right").

- If the creator didn't write one, Evolora shows the full solution (REQ-4.16) instead.
- A check-again question (REQ-4.17) may have its own explanation; if it has none, Evolora shows its correct answer only.
- Writing an explanation for every question is **good practice** for creators, and is in the lesson-writing rules. It is not required: the lesson check gives a reminder (a warning) when explanations are missing, but the lesson can still be loaded.
- Not in exams: during an exam students don't see whether they were right (REQ-4.26).
- In the future, AI can suggest explanations for the creator to approve (REQ-7.2).

*Acceptance criteria:*
- [ ] As a student, answer a question correctly on the first try: you see that it's right and its short explanation.
- [ ] Answer a question correctly on the second try (after the hint): you also see the explanation.
- [ ] For a question without a written explanation, a correct answer shows the full solution.
- [ ] In an exam, no explanation appears after answering.
- [ ] Checking a lesson that has questions without explanations gives a warning that names how many, and the lesson still loads.

---

**REQ-4.29: Explanations of words, shown on hover** (Stage 2)
A creator can mark a word or term in the lesson text and attach a short explanation to it. The word is shown underlined with a dotted line, and the explanation opens in a small window when the student moves the mouse over it (or taps it). This replaces explanations written in brackets inside the sentence, which interrupt reading. For example, in the circles lesson: "עשר **אמות**", with the explanation "אמה בתנ"ך היא בערך 45 ס"מ, האורך של יד מהמרפק עד קצה האצבעות" (Gil, 2026-11-23).

*Acceptance criteria:*
- [ ] In the circles lesson, the word "אמות" is underlined with a dotted line, and moving the mouse over it shows the explanation of a cubit in a small window, without the explanation in brackets.
- [ ] Moving the mouse away closes the window.
- [ ] A creator can add an explanation to a word in the lesson file (and in stage 2, in the lesson builder).

**REQ-4.30: Fill-in-the-blanks questions** (Priority 2: should have; Gil, D-78)
The student sees a text with missing words (blanks) and fills each blank with a word or two. There are three kinds; one question uses one kind:
- **Typed:** the student types into each blank.
- **Choose in each blank:** each blank has a dropdown list of words, in random order.
- **Word list:** the words are shown as cards below the text, in random order. The student drags a card into a blank, or clicks a card and then a blank, as in drag-and-drop questions (REQ-4.12). Each card is used once. The writer may add extra cards that fit nowhere. Before pressing Check, the student can correct the words without using an attempt (D-122): drag a placed word to another blank (if that blank has a word, the two swap places), drag it back to the cards, or click it to pick it up again; a word already placed can also be picked from the cards and put in another blank.

**Checking typed blanks:** extra spaces, nikud and punctuation are ignored. The writer may give more than one right answer for a blank (for example "זהב" or "הזהב"). A typing mistake counts as wrong.

**In teaching and practice lessons**, checking works like drag-and-drop (D-70):
- The answer is right only when every blank is right.
- Attempts: the number of blanks minus 2 (for the word list: the number of cards, extra cards included, minus 2), and never fewer than 2.
- After each attempt, each blank gets a green outline if it's right and a red outline if it's wrong. Right blanks are locked; wrong ones are emptied, to fill again.
- The hint shows after the first wrong attempt.
- Grades: full marks on the first attempt, half on the second, a quarter on a later one, 0 if every attempt fails.
- If every attempt fails, the solution shows the right word in every blank, and the teacher gets a red flag. There is no check-again question.

**In exams:** one attempt. The grade is the share of blanks that are right (3 of 4 right gives 75% of the question's marks). As with every exam question, nothing shows as right or wrong until the exam ends.

Fill-in-the-blanks questions can be used in every type of lesson: teaching lessons, practice lessons and exams, and any type added later.

*Acceptance criteria:*
- [ ] As a student, in the Archimedes teaching lesson, answer the three demo questions (typed, choose in each blank, word list) about the crown.
- [x] Word list: place two words in each other's blanks, then drag one onto the other: they swap, and no attempt is used. (Gil, 2026-12-10, on the alpha site)
- [ ] Typed: "הזהב" and "זהב " are accepted where the writer allowed them; "זהבב" is wrong.
- [ ] The dropdown words and the word-list cards are in a different order for different students.
- [ ] Fill one blank wrongly: it gets a red outline and empties, the right blanks get a green outline and stay, and the hint shows.
- [ ] The crown question with 4 blanks gives 2 attempts; a word list with 4 words and 1 extra card gives 3.
- [ ] Fail every attempt: the solution shows every right word, and the teacher sees a red flag on the class dashboard.
- [ ] In an exam with this question, 3 of 4 blanks right gives 75% of the question's marks, shown only when the exam ends.

**REQ-4.31: A picture that belongs to a question** (Priority 2: should have; Gil, D-82)
A question can have its own picture. The student sees it together with the question, under the question text, before answering. If the question is above the student's level (REQ-6.10), the student doesn't see the question or its picture. The picture has a caption and a source, like every image (REQ-4.15). The teacher also sees it when trying the lesson and on the grading page, and students see it in exams.

A picture written as its own image block right after a question is shown only after the question is answered, so the lesson check warns about it: a picture that belongs to a question is written inside the question.

*Acceptance criteria:*
- [ ] As a level 1 student, in the Archimedes practice lesson (archimedes-density-practice-he-1), the iceberg picture shows under the iceberg question before you answer it.
- [ ] As a level 3 student, the ship picture shows under the ship question before you answer it.
- [ ] As a level 1 or level 2 student, neither the ship question nor the ship picture appears.
- [ ] As a teacher, the grading page of the iceberg question shows the picture.

**REQ-4.32: Lesson levels** (Priority 1: must have; Gil, 2026-12-05, D-109; from Gil's future ideas, idea 1)
Besides its questions' levels (REQ-4.18), a whole lesson can have a **level** from 1 to 3, set by its creator in the lesson file. A student gets a lesson only if it is at or below their level in the class that gives it (REQ-5.18): a level 1 student gets level 1 lessons, a level 2 student levels 1 and 2, a level 3 student all of them. Inside a lesson, each student still sees the questions up to their own level (REQ-6.10).

- **Questions in a leveled lesson:** a lesson's questions are at its level or above: a level 2 lesson has questions at levels 2 and 3, and a level 3 lesson only level 3 questions. The lesson check refuses a question below its lesson's level.
- **No level written:** the lesson is level 1, for everyone. So all of today's lessons stay as they are (Gil).
- **Exams have no level:** everyone given an exam gets it, as levels don't apply in exams (REQ-4.26).
- **Giving lessons:** a lesson given to the whole class reaches only the students at its level or above. A lesson given to students chosen by name reaches them whatever their level, so the teacher can give a harder lesson on purpose (Gil).
- **In courses:** a lesson above a student's level is skipped for them: they don't see it, and the next lesson opens as if it weren't there (REQ-5.8) (Gil).
- **Level 3 lessons are optional** (Gil, 2026-12-08, D-120): a level 3 lesson, teaching or practice, opens for the students who get it, but they may skip it: the lesson after it opens at the same time, in every course order. It works the way finishing a teaching lesson opens both its practice lesson and the next teaching lesson. A skipped level 3 lesson doesn't hold the student back: the course counts as done without it, and it isn't counted in the student's course position or pace. It is graded like any lesson and the teacher sees the grade; until it is finished it shows "not done", with no number, and doesn't lower the average. It is never late or locked by a due date. But if the assignment has a due date and the student hasn't finished the level 3 lesson by then, the teacher gets a **red flag** (cleared as in REQ-5.19), so they can ask the student why they skipped it. When clearing that flag, the teacher can excuse the student from the lesson (REQ-5.19, D-121). Claude's details, for Gil's approval: students don't see that the lesson is optional, since that would tell them their level (REQ-5.18); a level 3 lesson given by name to a student of a lower level is optional for them too; the practice lessons of a level 3 teaching lesson open when it is finished, as usual; one red flag per student and lesson; with no due date, no flag.
- **When a student's level changes:** when it goes up, the lessons of the new level appear. When it goes down, a lesson above the new level that the student already started stays, so no work is lost; one not started yet disappears from their pages (Gil). Its work, if any, is kept.
- **What teachers see:** the lesson's level in the lesson library, when giving lessons, and on the class dashboard, where a lesson a student doesn't get because of their level shows as "not for this level".
- **What students see:** never a lesson's level, as their own level is secret (REQ-5.18).
- **Claude's details, built 2026-12-05 (D-109, approved by Gil, 2026-12-05):** "given by name" means single lessons given to chosen students; a course given to chosen students still skips lessons above each one's level. Inside a harder lesson given by name, the student sees the questions of the lesson's level, so it is never empty. Each topic's minimum counts the questions at the lesson's level. A practice lesson goes by its own level, not its teaching lesson's; when a teaching lesson is skipped, its practice lessons that the student does get follow the lesson before it. The lesson level line is `level: 2` or `level: 3` at the top of the lesson file.

*Acceptance criteria:*
- [ ] A level 2 lesson given to the whole class appears for level 2 and 3 students, and not for level 1 students.
- [ ] The same lesson given to a level 1 student chosen by name appears for them.
- [ ] In a course with a level 3 lesson in the middle, a level 2 student goes from the lesson before it straight to the lesson after it.
- [ ] In the same course, "one after another": when a level 3 student finishes the lesson before it, the level 3 lesson and the lesson after it both open.
- [ ] A level 3 student who skips the level 3 lesson and finishes everything else has the course counted as done; the dashboard shows the level 3 lesson as "not done", with no number, and the average is not lowered.
- [ ] With a due date: the level 3 lesson is never marked late or locked; if it isn't finished by the due date, the teacher gets a red flag for that student.
- [ ] The teacher lowers a student from 3 to 2: a level 3 lesson they started stays; one they didn't start disappears. Raising them back to 3 brings it back.
- [ ] A lesson file with a level 1 question in a level 2 lesson is refused by the lesson check.
- [ ] The class dashboard shows "not for this level" for a level 1 student in a level 2 lesson's column.
- [ ] Nothing on a student's pages, or in what the website receives, shows a lesson's level.

**REQ-4.33: Matching two lists** (Priority 1: must have; Gil, 2026-12-05, D-110; from Gil's future ideas, idea 5)
A question with two lists, for example English words and their Hebrew translations. The student connects each item of the first list to its match in the second.

- **Pairs:** each item of the first list has exactly one match. The second list may have extra items that match nothing, so the last pair can't be worked out by elimination (Gil).
- **Items:** text, formulas, or small pictures (for example a shape to match with its name) (Gil). Every picture has a short description, read by screen readers and shown if the picture can't load, and its source like every image (REQ-4.15).
- **Connecting:** by dragging a line from an item to its match, or by clicking (or tapping) an item and then its match. A line can be changed or removed until the student presses **Check**. In Hebrew and Arabic the first list is on the right; in English, on the left.
- **Order:** both lists are shuffled for each student, and stay in the same order when the student comes back (as REQ-4.19).
- **Checking and grades, as drag-and-drop (D-70) (Gil):** the answer is right only when every item of the first list has its right match. After each attempt, right lines turn green and stay; wrong lines turn red and are removed. The student gets as many attempts as the items in the second list minus 2, never fewer than 2. The hint shows after the first wrong attempt. Full marks on the 1st attempt, half on the 2nd, a quarter on a later one, 0 if all fail. If all fail, the solution shows every right pair, and the teacher gets a red flag. There is no check-again question.
- It counts for a topic's minimum (REQ-4.21) and shows on the grading page and in success rates (REQ-5.12, 5.29). **Not in exams yet**, like drag-and-drop (D-70): the lesson check refuses it in an exam (Claude, 2026-12-05, D-110; approved by Gil, 2026-12-05).
- **In the lesson file:** `[QUESTION: matching]`, then one `- Pair: first item | its match` line per pair (at least 2), optional `- Extra item:` lines, and a picture item written as `picture: file.png (description)` with a `- source:` line (lessons/README.md).

*Acceptance criteria:*
- [ ] As a student, match a demo question's pairs by dragging lines, and also by clicking an item and then its match: both work.
- [ ] Get one pair wrong and press Check: the right lines turn green and stay, the wrong one turns red and goes, and the hint appears.
- [ ] A question with 5 items in the second list gives 3 attempts; one with 4 or fewer gives 2.
- [ ] A question with picture items shows the pictures, and a screen reader reads their descriptions.
- [ ] In Hebrew, the first list is on the right.
- [ ] Two students see the lists in different orders; leaving and coming back keeps the same order.
- [ ] Failing all attempts shows every right pair, and the teacher sees a red flag.

**REQ-4.34: Sorting sentences in order** (Priority 1: must have; Gil, 2026-12-05, D-111; from Gil's future ideas, idea 6)
A question with sentences written one below the other, for example the events of a story or the steps of an experiment. The student puts them in the right order.

- **Moving sentences:** the student drags a sentence up or down; when it moves up, the sentences in between move down one line, and the other way round (Gil). Each sentence also has small up and down arrow buttons, for keyboard and screen-reader users and small phones (Gil). The order can be changed until the student presses **Check**.
- **Order:** the sentences are shuffled for each student, never starting in the right order, and stay in the same order when the student comes back (as REQ-4.19).
- **Checking and grades, as drag-and-drop (D-70) (Gil):** right only when every sentence is in its place. After each attempt, sentences in their right place turn green and lock; the others can be moved again. Attempts: the number of sentences minus 2, never fewer than 2. The hint shows after the first wrong attempt. Full marks on the 1st attempt, half on the 2nd, a quarter on a later one, 0 if all fail. If all fail, the right order is shown, and the teacher gets a red flag. There is no check-again question.
- **In exams (Gil):** one attempt, checked after submitting; each sentence in its right place earns its share of the marks, as fill in the blanks (REQ-4.30).
- It counts for a topic's minimum (REQ-4.21), and shows on the grading page and in success rates (REQ-5.12, 5.29).
- **Claude's details (D-111, approved by Gil, 2026-12-05):** one right order per question; sentences are text, with formulas allowed; 3 to 10 sentences. Each student's starting order is made by the checking service, which alone knows the right order. In an exam, a sorting question the student never touched counts as not answered (0), since its starting order is never the right one.
- **In the lesson file:** `[QUESTION: sorting]`, then the sentences in the right order, one `- Sentence:` line each, then `- Hint:`, `- Solution:` and `- Why it's right:`.

*Acceptance criteria:*
- [ ] As a student, drag a sentence from the bottom to the top: the others move down one line.
- [ ] Move a sentence with the arrow buttons, also using only the keyboard.
- [ ] Get two sentences wrong and press Check: the right ones turn green and stay; the wrong ones can be moved; the hint appears.
- [ ] A question with 6 sentences gives 4 attempts.
- [ ] Failing all attempts shows the right order, and the teacher sees a red flag.
- [ ] Two students see different starting orders; leaving and coming back keeps the same order.
- [ ] In an exam, 4 of 6 sentences in place gives 4/6 of the question's marks after the results are released.

**REQ-4.35: Language code in lesson names** (Priority 1: must have; Gil, 2026-12-05, D-112; from Gil's future ideas, idea 3)
Every lesson's folder name carries the two-letter code of the language the lesson is written in, to prepare for translated lessons (REQ-7.5).

- **Form (Gil):** `<topic>-<type>-<language>-<number>`, for example `circles-teaching-he-1`, `present-tenses-practice-en-1`. The code is the lesson's own language (`language:` at the top of the file: he, ar or en), so an English lesson for Hebrew speakers is `en`.
- **The lesson check** refuses a folder name without the code, or with a code that is not the lesson's language.
- **In the app (Gil):** teachers see a small label with the code (HE, AR, EN) next to each lesson's title in the library, the give-lessons form and the follow-up page (in each student's list of lessons; the grade table's column headers leave it out, so the table still fits on the screen at 200%, REQ-12.9). Students don't see it. Titles are not changed.
- **Existing lessons (Gil):** renamed, and everything on the test site moves to the new names: student work, grades, given lessons, courses, comments, flags and messages. Nothing is deleted until the counts match. Course files keep their names.

*Acceptance criteria:*
- [ ] Every lesson folder on GitHub has its language code, for example `circles-teaching-he-1`.
- [ ] As a teacher, the library, the give-lessons form and the follow-up page show HE or EN next to each lesson.
- [ ] Students' finished work, grades and given lessons are all still there after the move.
- [ ] As a student, no language label shows.

**REQ-4.36: Summary lessons** (Priority 1: must have; Gil, 2026-12-05, D-113)
A fourth type of lesson. A summary lesson comes after a teaching lesson and holds all of its important material, to help students get ready for the exam.

- **Content (Gil):** text, formulas and pictures; no questions. Claude's details (D-113): also tables, note boxes, quotations and solved examples; no videos, audio or simulations, since they can't be printed. Topics may divide it; no levels and no minimum questions. It keeps to what students need for the exam: no history, stories or openings unless the subject is history; useful tips, like "the circumference is about 3 times the diameter, a good quick approximation", stay (Gil, 2026-12-05).
- **Not required, no grade (Gil):** students get only a "done" mark. A summary the student hasn't finished shows as "not done" to the teacher. It never counts in averages, never holds back the next lesson in a course, and is never late or locked by a due date (D-113).
- **Done (Gil):** the student opens the summary and presses **Finish** at the bottom. Reaching the end without pressing it doesn't mark it done.
- **Save as PDF (Gil):** a "Save as PDF" button opens the browser's print window with a clean printable page: the summary only, without menus or buttons, with its formulas and pictures. There the student can save it as a PDF file or print it. Evolora stores nothing.
- **In courses (Gil):** listed under its teaching lesson, like a practice lesson: `- [SUMMARY] circles-summary-he-1` in the course file. It opens when its teaching lesson is finished, or at once when the course order opens everything.
- **Checks (Gil):** when a summary or an exam is written or changed, Claude reads the teaching lesson, the summary and the course's exams, and writes a review report: (a) important material of the teaching lesson missing from the summary; (b) exam questions the summary doesn't cover; (c) material in the summary that no exam question asks about, with suggested exam questions for it. The report is for Gil or the teacher; it doesn't stop loading. The teacher kit asks for the same check.
- **In the lesson file:** `type: summary lesson`, in a folder named `<topic>-summary-<language>-<number>`, for example `circles-summary-he-1`.

*Acceptance criteria:*
- [ ] As a student, the course page shows the summary under its teaching lesson, marked "Summary", open once the teaching lesson is finished.
- [ ] Reading to the end doesn't mark it done; pressing Finish does.
- [ ] Save as PDF opens the print window with only the summary, formulas and pictures included.
- [ ] As a teacher, the follow-up page shows "done" or "not done" for the summary, with no grade, and averages don't change.
- [ ] A summary not done doesn't hold back the next lesson.
- [ ] The lesson check refuses a question in a summary lesson.

**REQ-4.37: Teaching materials** (Priority 1: must have; Gil, 2026-12-06, D-118)
A fifth type of lesson. Teaching materials come after a teaching lesson and collect its videos, simulations, recordings and links in one place, so students can come back to them.

- **Content (Gil):** only videos, simulations, recordings (audio) and link lists, each with its title. No text, no questions, no pictures, and no instructions for the simulations (Gil: titles only). Topics may divide it; no levels and no minimum questions.
- **Copied, not moved (Gil):** the videos and simulations stay in the teaching lesson too; teaching materials gather them again.
- **Only when there is something (Gil):** a teaching lesson with no videos, simulations, recordings or links gets no teaching materials.
- **Done on opening, no grade (Gil):** opening the teaching materials marks them done. There is no grade; they never count in averages, never hold back the next lesson in a course, and are never late or locked by a due date, like a summary (REQ-4.36).
- **In courses (Gil):** listed under its teaching lesson, last, after its summary and practice lessons (Gil): `- [MATERIALS] archimedes-density-materials-he-1` in the course file. It opens when its teaching lesson is finished, or at once when the course order opens everything.
- **In the lesson file:** `type: teaching materials`, in a folder named `<topic>-materials-<language>-<number>`, for example `archimedes-density-materials-he-1`.

*Acceptance criteria:*
- [ ] As a student, the course page shows the teaching materials under the teaching lesson, last, after its summary and practice lessons, marked "Teaching materials", open once the teaching lesson is finished.
- [ ] The teaching materials show only the videos, simulations, recordings and links, each with its title.
- [ ] Opening them marks them done; there is no grade and no Finish button.
- [ ] As a teacher, the follow-up page shows "done" or "not done" for them, with no grade, and averages don't change.
- [ ] Teaching materials not opened don't hold back the next lesson.
- [ ] The lesson check refuses text, a picture, a question or simulation instructions in teaching materials.
- [ ] A teaching lesson with no videos, simulations, recordings or links has no teaching materials.

**REQ-4.38: The course editor** (Priority 1: must have; Gil, 2026-12-08, D-123)
The first screen for creating in Evolora (REQ-2.3 starts here). A system admin creates a new course, or edits any course, inside Evolora, without a course file. Teachers get the course editor later, with edit mode (REQ-2.3); for now it is for **system admins only** (Gil).

- **Where:** a **"Courses"** button on the system admin's home page opens the list of all courses, with the number of lessons in each and how many classes have it. **"New course"** asks for a **title** and a **short description**, and opens the new course in the editor. **"Edit"** opens any course in the editor.
- **The editor has two lists side by side:** the **course's lessons**, on the left in English, and **all the lessons in Evolora**, next to it, on the right. In Hebrew and Arabic the screen is mirrored: the course's lessons are on the right (REQ-9.1). Above the list of all lessons is a **search box** that narrows the list by the words typed, looking in each lesson's title, tags and short description (REQ-4.39). Each lesson in the list shows its title, type, level and short description, with an **"Add"** button; a lesson already in the course shows "In the course" instead.
- **Adding a teaching lesson brings its related lessons** (Gil): its summary, practice lessons and teaching materials come under it, and its exam comes right after it, on a line of its own. Related lessons are known by their names (Gil): a teaching lesson `oxygen-teaching-he-1` brings `oxygen-summary-he-1`, `oxygen-practice-he-1` (and `-2`, `-3`...), `oxygen-materials-he-1` and `oxygen-exam-he-1`, if they exist. Under the teaching lesson they come in the usual order: summary, practice lessons, teaching materials last (REQ-4.37). Each related lesson has a **remove** button (×); a removed one shows as "Add back" under its teaching lesson, so it can be returned.
- **A practice lesson or an exam can be added on its own** (Gil), on a line of its own. In the course order it takes its turn like a teaching lesson: it opens when the lesson before it is finished (Gil, REQ-5.8). Summaries and teaching materials are added only with their teaching lesson.
- **Optional lines** (Gil, REQ-5.38): each line has an **"Optional"** switch. An optional line is open to students from the start and isn't required; teachers can change it for their class when giving the course.
- **Changing the order:** each line of the course (a teaching lesson with the lessons under it, or a practice lesson or exam on its own) moves up and down by **dragging it with the mouse**, or with its **up and down arrow buttons** (also from the keyboard). The lessons under a teaching lesson move with it. Each line also has a **remove** button.
- **Course details:** the title and short description can be changed at any time. A new course is **private** (Gil): only classes it is given to see it. A switch makes it **public**, so it will appear in the course library (REQ-4.10). The course's language, subject and grade are taken from its first lesson.
- **Saving:** changes are kept only when the admin presses **"Save"**. Leaving the page with unsaved changes asks first. If someone else saved the same course in the meantime, Save says so and nothing is overwritten; the admin opens the course again.
- **Classes that already have the course** (Gil): saving works like loading a course file (D-72): every class that has the course gets the added lessons by itself, with the same students, and sees the new order. A lesson removed from the course stays open to those classes, so no student loses their work. Before saving, the editor shows how many classes have the course.
- **Courses made in Evolora stay** (Gil): what is saved in the course editor is the course's master copy, in Evolora. Course files written by Claude still work. Each time Claude loads lessons or courses, the loading program first checks the website for courses created or changed in the course editor and copies them into their course files in the `courses` folder, so loading never erases them (Gil). If a course was changed both in the editor and in its course file since the last load, nothing is loaded, and Claude asks Gil which to keep. Publishing courses to GitHub straight from Evolora comes later (Gil; future idea 12).

*Acceptance criteria:*
- [x] Gil checked the course editor on the test site: "checked, ok" (2026-12-09). The real site still needs his approval.
- [ ] As the system admin, the home page has a "Courses" button; it lists all courses. As a teacher, there is no such button, and typing the editor's address shows a message that the page is for the system admin only.
- [ ] "New course" with a title and a short description opens an empty course in the editor; after Save it appears in the list of courses.
- [ ] Typing "חמצן" in the search box leaves only the lessons whose title, tags or description contain it.
- [ ] Adding `oxygen-teaching-he-1` adds its summary, practice lesson and teaching materials under it, in that order. Removing the practice lesson leaves the other two; "Add back" returns it.
- [ ] A practice lesson added on its own shows on a line of its own. A summary has no "Add" button of its own.
- [ ] Dragging the second line above the first, or pressing its up arrow, swaps them, with the lessons under each moving along. After Save and opening the course again, the new order is there.
- [ ] In Hebrew, the course's lessons are on the right and all the lessons on the left; in English, the other way round.
- [ ] A course given to Test Class 7A gets a new lesson in the editor and is saved: a student of 7A sees the new lesson in the course, in its place, without the teacher giving the course again. A lesson removed in the editor stays open to the student.
- [ ] A practice lesson on its own, in "one after another", opens only when the lesson before it is finished.
- [ ] A course made in the editor is in the `courses` folder as a course file after Claude's next load, and loading again doesn't change it.
- [ ] Two admins edit the same course: the second to press Save is told it was changed meanwhile, and the first one's changes are kept.

**REQ-4.39: Tags and a short description for each lesson** (Priority 1: must have; Gil, 2026-12-08, D-123)
So lessons can be found in the course editor (REQ-4.38), each lesson file has two new lines at the top (Gil):
- `description:` one or two sentences on what the lesson teaches, in the lesson's language.
- `tags:` a few words, separated by commas, for example `tags: חמצן, גזים, כימיה, נשימה`.

Both are optional for now; the lesson check warns when one is missing. Claude writes them for the lessons already in Evolora. Changing only these two lines doesn't make a new version of the lesson (REQ-4.7): students in the middle of it see no change.

*Acceptance criteria:*
- [x] Gil checked the course editor on the test site: "checked, ok" (2026-12-09). The real site still needs his approval.
- [ ] Every lesson in Evolora shows a short description in the course editor.
- [ ] The lesson check warns about a lesson file with no `description:` or no `tags:` line, and still lets it load.
- [ ] Adding a tag to a lesson file and loading it again keeps the lesson at the same version, and the new tag finds it in the course editor's search.

## 5. Class management (teachers)

**REQ-5.1: Create a class** (Priority 1: must have)
A teacher creates a class with a name, such as "Grade 7B Science".

*Acceptance criteria:*
- [ ] A teacher creates a class and sees it in their list of classes.

**REQ-5.2: Join with a class code** (Priority 1: must have)
Each class has a unique **class code**, made by Evolora. On their home page, a student clicks **"Join a class"** and types the code. They join at once, with no approval needed.

The code, similar to Google Classroom's:
- is 7 characters long: letters and digits, without characters that are easy to confuse (0 and O, 1, I and L)
- is made at random, so it can't be guessed
- ends with a **check character**, so a typing mistake is caught at once ("check the code") instead of joining a wrong class
- works in upper or lower case
- After 10 wrong codes in a row, the student must wait 5 minutes before trying again. This stops computer programs from trying many codes.

The teacher can **reset** the code (the old one stops working) and **turn joining off**, for example once all students have joined.

*Acceptance criteria:*
- [ ] A teacher sees the class code and can copy it.
- [ ] A student enters the code and the class appears in their list.
- [ ] A wrong code shows a clear message.
- [ ] A teacher can create a new code, after which the old one stops working.
- [ ] With joining turned off, the code doesn't work, and the student sees a message saying the class is closed to new students.
- [ ] A code with one character mistyped is rejected with "check the code".
- [ ] After 10 wrong codes in a row, the student sees a message asking them to wait 5 minutes.
- [ ] A student can't leave a class on their own; only the teacher can remove a student (REQ-5.4).

**REQ-5.3: Join by email invite** (Later: wish list, after the pilot; Gil, 2026-12-04, D-105)
A teacher enters students' email addresses. Each student gets an email with a link that adds them to the class.

Moved out of the pilot: in the beta, students have no email to receive invites, and the staff is small, so class codes (REQ-5.2) and adding co-teachers by email address (REQ-5.5) are enough. When it comes back, also consider emailing a co-teacher when they're added, and inviting a teacher who hasn't signed in yet.

*Acceptance criteria:*
- [ ] A teacher invites a student by email; the student receives the email, clicks the link, and joins the class.
- [ ] The teacher can paste a list of many email addresses at once.

**REQ-5.4: Class list** (Priority 1: must have)
A teacher sees the list of students in a class and can remove a student.

*Acceptance criteria:*
- [ ] A removed student no longer sees the class, but their past work is kept for the teacher.

**REQ-5.5: Co-teachers** (Priority 1: must have; raised by Gil on 2026-11-23, D-66)
A teacher can add other teachers **of the same school** (REQ-2.5) to a class. All teachers of a class have the same permissions. The added teacher is found by the account they sign in with, never by an email address saved in someone's profile, so nobody (a student, for example) can be added in a teacher's place (QA review, 2026-12-14). That account's address must be proven (a Google sign-in, or a verified address), so nobody can make an account with a teacher's address before the teacher first signs in (code review, 2026-12-15). When two teachers change the same thing (for example, a grade or a due date), the last change counts.

*Acceptance criteria:*
- [ ] Teacher A adds Teacher B to a class; Teacher B sees the class and can do everything Teacher A can.
- [ ] Teacher A sets a grade to 80, Teacher B then sets it to 90; the grade is 90.
- [ ] A student who saves Teacher B's email address in their own profile is not added when Teacher A adds Teacher B; Teacher B is.

**REQ-5.6: Many classes per student** (Priority 1: must have)
A student can belong to any number of classes, with different teachers.

A lesson is done once: when two classes give the student the same lesson, the work counts for both, and the teachers of both classes see it, grade it and can send it back, whichever class it was done for (Gil, Q-49, 2026-12-03).

*Acceptance criteria:*
- [ ] A student in two classes sees both, with each class's own assignments.
- [ ] A student finishes a lesson for class A; later class B gives the same lesson. The student sees it as done in class B, and class B's teacher sees the work, can grade its open answers and send it back.

**REQ-5.7: Assign lessons** (Priority 1: must have)
A teacher can assign a single lesson, a course, or any selection of lessons, to the whole class or to selected students.

*Acceptance criteria:*
- [ ] A teacher assigns a lesson to the whole class; every student in the class sees it.
- [ ] A teacher assigns a lesson to 3 students only; only those 3 see it.
- [ ] Another student of the class can't answer that lesson, not even by typing its address or going around the website (D-96).
- [ ] A student who joins the class later also receives assignments given to the whole class.

**REQ-5.8: Course order** (Priority 2: should have; until then, lessons open one after another)
When assigning a course, the teacher chooses how its lessons open for each student:
- **One after another**: learning A → practice A → learning B → practice B, and so on. Each lesson opens when the one before it is finished.
- **Paired** (recommended): teaching lessons open in order, each one when the previous teaching lesson is finished. The practice lessons of every finished teaching lesson are open, and the student does them in any order, whenever they like.
- **Any order**: everything is open from the start. The teacher sees it marked "optional, not recommended".

A practice lesson or an exam on a line of its own (REQ-4.38) takes its turn like a teaching lesson: it opens when the lesson before it is finished. In every order, the student must finish all the lessons for the course to count as done (except summaries, teaching materials, level 3 lessons and optional lines, which are optional: REQ-4.36, REQ-4.37, REQ-4.32, REQ-5.38), and the teacher can open any lesson early (REQ-5.20). For a selection of single lessons, the same three choices apply.

*Acceptance criteria:*
- [ ] In "one after another", practice A is locked until learning A is finished, and learning B until practice A is finished.
- [ ] In "paired", finishing learning A opens practice A and learning B together; finishing learning B opens learning C even if practice A isn't done yet.
- [ ] In "any order", all lessons are open, and the assignment screen shows "optional, not recommended" next to this choice.
- [ ] The course counts as done only when all its lessons are finished.

**REQ-5.9: Assignment settings** (Priority 2: should have)
When assigning, the teacher sets:
- **Due date** (optional), and what happens after it: the grade is reduced by a set percentage, or the lesson is locked.
- **Redo counts**: whether redoing a finished lesson replaces its grade (see REQ-6.5).
- **Who checks open answers**: in the MVP, always the teacher. AI options are in REQ-7.1.
- **Minimum questions per topic**: starts at the lesson's default, set by the creator (REQ-4.21); the teacher can change it.
- **Students see grades**: yes or no (REQ-5.22).
- For exams: an optional **time window** and **lock** (REQ-5.23).

*Acceptance criteria:*
- [ ] With "reduce by 10% after the due date", a lesson finished late gets 10% off its grade.
- [ ] With "lock after the due date", a student cannot open an unfinished lesson after the due date.
- [ ] A teacher can extend the due date for the whole class or for one student, and the lesson opens again for them.
- [ ] A lesson given twice with different due dates shows the same due date to the student and on the teacher's dashboard: the one from the latest assignment with a due date (D-60, D-99).

**REQ-5.10: Class dashboard** (Priority 1: must have)
For each class, the teacher sees one table with a row per student (Gil, Q-33). The columns:
- **status**: a colour with a word (REQ-12.3):
  - **red**: the student has an open red flag (REQ-5.19)
  - **orange**: the student is behind: more than 1 lesson behind the middle of the class in a course
  - **soft yellow**: an assignment is past its due date and unfinished
  - **green**: everything else

  When more than one applies, the most serious shows, in this order: red, orange, yellow (Gil, Q-41). The rules are kept in one place so they can be changed after trying them. A small **star** marks students who are ahead of the class, so strong students are noticed too (REQ-1.2).
- **level**, with **− and +** buttons to change it, and a **suggested change** of one level, with the reason (REQ-5.18)
- **where they are** in each course (the progress map, REQ-5.24)
- **average grade**, **open flags**, and **when they last worked**

The table can be sorted by any column. Clicking a student opens their student page (REQ-5.28).

*Acceptance criteria:*
- [ ] The dashboard shows every student in the class with a status colour and a word.
- [ ] A student with an open red flag shows red; one with an unfinished assignment past its due date, and no flag, shows soft yellow; one more than 1 lesson behind the middle of the class shows orange.
- [ ] A student ahead of the class has a star.
- [ ] Pressing + next to a student's level raises it by one; the change is saved at once.
- [ ] A student whose average is well above their level shows a suggested change, which the teacher can accept with one click or ignore.
- [ ] Clicking a column header sorts the table by it.
- [ ] Red flags from check-again questions (REQ-4.17), from drag-and-drop questions (REQ-4.12) and, later, from the help line (REQ-6.9) appear here, saying which question caused them.

**REQ-5.11: Grade dashboard** (Priority 1: must have)
A teacher sees grades per class, per course, per lesson and per question. An unfinished lesson counts as grade 0 and is clearly marked as not done. The grade table can be downloaded as a **CSV file** (a spreadsheet file), for example to copy grades into the school's system, Smart School (Gil, Q-39).

*Acceptance criteria:*
- [ ] A teacher sees a table of students and lessons with a grade in each cell.
- [ ] A teacher can open one lesson and see each student's result per question.
- [ ] Lessons not finished show "not done" and count as 0 in averages.
- [ ] Pending grades (waiting for the teacher) are shown as pending, not as 0.
- [ ] Clicking "Download as CSV" saves a file that opens in a spreadsheet program, with a row per student and a column per lesson.

**REQ-5.12: Grading page** (Priority 1: must have; marking up answers: priority 3)
In a class, when the teacher opens a lesson that has open or audio answers, a button **"Grade open answers"** opens the grading page. It shows one answer at a time (Gil, 2026-11-22):
- **at the top**: the question and its grading instructions
- **below it**: the student's answer
- **below that**: in stage 2, the AI's suggested grade and comment (REQ-7.1); and the teacher's own grade and comment, which the teacher can change at any time

**Grade:** a score for the question out of its full marks, with quick buttons for full, half and zero marks, or any number.

**Marking up the answer (Gil, D-64):** the teacher marks up the student's written answer **in place**, like "track changes" in Word: click into the answer and type, with no button to open first. Deleted words stay visible, crossed out; the teacher's words appear in the teacher's colour (purple), underlined. Selecting words shows a small **Highlight** button. Ctrl+Z undoes, and **Undo all changes** returns the original. Changes are marked exactly where they were made, so fixing a comma marks only the comma. The student sees the highlights, the edits and the comment when the work comes back to them.

**Audio answers** have a player for the recording instead; the teacher comments in writing or by recording audio (REQ-5.13).

**Moving around:**
- sideways: the same question for the next or previous student in the class. The arrows follow the reading direction, so in Hebrew and Arabic the left arrow goes to the next student.
- up and down: the next or previous question for the same student.
- keyboard shortcuts: Alt + arrow keys, so the plain arrow keys still move inside the comment box.

The page shows how many answers are graded ("graded 7 of 24"), has a button to jump to the next answer not yet graded, and lets the teacher **send the answer back for corrections** (REQ-5.14) from the same page. Moving to another student or question saves what the teacher changed (grade, comment, mark-up or recorded comment), as if they had pressed the save button; a comment without a grade is saved too (Gil, D-68). The "Save the grade" and "Send back for corrections" buttons sit on the grade's line, and the "must go over it before going on" choice sits on the comment's title line, so the teacher reaches them without scrolling (Gil, 2026-12-15). After either button succeeds, its confirmation shows for a moment and the page moves on to the next answer not yet graded (Gil, 2026-12-15). The how-to for marking up and the keyboard keys show on hover over a small "?" circle at the answer's corner; "Undo all changes" sits between the previous and next question buttons; the answer box is compact (Gil, 2026-12-15).

*Acceptance criteria:*
- [ ] Clicking "Grade open answers" on a lesson opens the first answer not yet graded, with the question and grading instructions above it.
- [ ] In Hebrew, the left arrow (or Alt + left) shows the same question for the next student; the down arrow (or Alt + down) shows the next question for the same student.
- [ ] The teacher corrects a spelling mistake in an answer and saves 100%: the student finds a message with the approval sentence, the lesson and question, the wrong and right word, and the comment. Saving 100% again without changes sends nothing new.
- [ ] With 3 answers to a question, one graded and one sent back, the arrows move only between the answers not yet checked; ticking "Show checked answers too" lets the teacher reach the graded one.
- [ ] Pressing "half" sets half of the question's full marks; typing a number also works.
- [ ] A teacher highlights two words and replaces one word in their colour; signed in as that student after the work is returned, the student sees the highlight, the crossed-out word and the teacher's word in colour.
- [ ] Audio answers can be played on the page.
- [ ] The counter shows how many answers are graded, and "next not graded" skips graded ones.
- [ ] After grading, the student's lesson grade is no longer pending.
- [ ] On the grading page, click into a student's written answer and type: no button is needed, the new words appear purple and underlined, and deleted words stay visible, crossed out.
- [ ] Select words: a Highlight button appears next to them, and pressing it marks them yellow.
- [ ] Remove only a comma: only the comma is crossed out. Ctrl+Z undoes the last change, and "Undo all changes" returns the original answer.
- [ ] Move to the next student, then sign in as the student: the marked-up answer shows the same marks.

**REQ-5.13: Teacher comments** (Priority 1: must have; audio comments: priority 3)
A teacher can add a comment to any answer, either written or as an audio recording, on the grading page (REQ-5.12).

*Acceptance criteria:*
- [ ] A teacher records a short audio comment on a student's answer; the student can play it.

**REQ-5.14: Send back for review or corrections** (Priority 2: should have)
A teacher can send a finished lesson, or selected questions from it, back to a student:
- **For review**: the student must read or listen to the comments.
- **For corrections**: the student must also answer those questions again; the new answers are graded again.

When sending back, the teacher marks either (Gil, D-68):
- **the student must go over it before going on**: lessons of the same course that the student hasn't started yet stay locked until they do; or
- **at their own time**: nothing is locked.

In either case, a lesson the student is in the middle of isn't stopped.

**Correcting an open answer (Gil, D-77):**
- The student sees their last answer, with the teacher's marks and comment, under "Your last answer was:". It can't be edited.
- Below it is an empty box: "Write a new answer, based on your teacher's corrections."
- The student sends the new answer once, and it waits for the teacher's grade, as the first time.
- On the grading page, the teacher sees both answers, one above the other: the last answer with its marks, which can't be changed any more, and the new answer, which the teacher marks up and grades.
- If it still needs work, the teacher can send it back again; each time is counted (REQ-5.34).
- **Only answers still to check (Gil, 2026-12-19):** the grading page shows only answers not yet graded. The arrows, the next and previous buttons and the Alt + arrow keys skip graded answers. A sent-back answer leaves the page until the student answers again. A "Show checked answers too" box brings the graded ones back, to change a grade. When none are left, the page says that all answers are checked.
- **Every comment sends a message (Gil, 2026-12-19 and 2026-12-26, D-143, D-149):** when the teacher saves a grade for an answer in a lesson (not an exam), the student gets a private message from the teacher:
  - **with any grade**, if the teacher wrote or recorded a comment;
  - **with 100%**, also if the teacher only corrected words (track changes). Below 100%, corrections alone send no message.

  The message opens with "המורה בדק/ה את השאלה ואישר/ה את תשובתך, אך יש הערה:" at 100%, and with "המורה בדק/ה את תשובתך והוסיף/ה הערה:" below 100%. Then come the lesson's name and the question's number, each corrected word as "instead of … : …", and the comment. For a recorded comment it says that the recording can be heard in the lesson, next to the question. The grade isn't written in the message. It is sent once; saving again sends it again only if the corrections or comment changed, or there is a new recording. A comment saved without a grade sends nothing until the grade is saved. Sending an answer back for corrections shows its comment in the lesson, as before, with no message.
- **If the student changed the answer meanwhile (D-140):** when the teacher saves a grade or sends back an answer the student edited after the grading page loaded it, nothing is saved; the page shows the new answer and says so.
- **The comment stays with the question (Gil, 2026-12-15, D-139):** the comment the teacher writes when sending the answer back is shown under "Your last answer was:", at the question itself, not only in the notice at the top of the lesson. After the student sends the new answer, the earlier answer and the teacher's comment stay visible above it.

*Acceptance criteria:*
- [ ] As a teacher, mark up and comment on an open answer, then send it back for corrections. As the student, the question shows "Your last answer was:" with the marks and comment, which can't be edited, and an empty box below.
- [ ] As the student, send the new answer: it waits for grading, with no second attempt.
- [ ] As a teacher, write only a comment (no marks) on an open answer and press "Send back for corrections". As the student, the comment shows under "Your last answer was:" at the question; after sending the new answer, the earlier answer and the comment are still there above it (D-139).
- [ ] As the teacher, the grading page shows the last answer with its marks (not editable) above the new answer, which can be marked up and graded.
- [ ] As a teacher, give an open answer 50% with a written comment. As the student, the class card says there is a new message, and the message has the comment and doesn't say the answer was approved (D-149).
- [ ] As a teacher, give an open answer any grade with only a recorded comment. As the student, a message says there is a recorded comment in the lesson (D-149).
- [ ] After a lesson is sent back for review, the student sees the comments, and new lessons are locked until they open them.
- [ ] After questions are sent back for corrections, the student can answer those questions again, and the teacher sees the new answers to grade.

**REQ-5.15: Teacher controls grades** (Priority 2: should have)
A teacher can change any grade, up or down, at any time.

*Acceptance criteria:*
- [ ] A teacher changes an automatic grade from 67 to 100; the student and dashboard show 100.

**REQ-5.16: Messages** (Priority 3: later)
Each student has one private conversation with the teachers of each class they are in. All teachers of the class share it. No one else can see it. Students cannot message each other.

*Acceptance criteria:*
- [ ] A student sends a question; both teachers of the class can see and answer it.
- [ ] A teacher of a different class cannot see it.
- [ ] The student sees a notice when a teacher replies.
- [ ] There is no way for a student to message another student.

**REQ-5.18: Student levels (secret)** (Priority 2: should have)
Each student has a **student level** from 1 to 3 **in each class** (Gil, Q-21): a student can be at level 3 in science and level 2 in English. Only the class's teachers can see it; the student and other students never do. Every student starts at level 2. Only a teacher can raise or lower a student's level, and the change stays until the teacher changes it again. A change made while a student is in the middle of a lesson applies from the next question.

To help the teacher, Evolora **keeps suggesting** level changes in each class (Gil, Q-47, 2026-12-03). A suggestion is always **one level** up or down (3→2, 2→1, 1→2, 2→3); a student at level 1 is never suggested lower, and one at level 3 never higher. There are three reasons for a suggestion:
- **Grades:** the average of the student's **last 4 graded lessons** in the class (including lessons whose grades are hidden from students) is in the **top 10%** of the class (one level up) or the **bottom 10%** (one level down). Only students with at least 4 graded lessons in the class are compared.
- **Pace:** in a course of the class, the student has finished **2 or more lessons more** than the class average (one level up), or **2 or more fewer** (one level down). Archived courses don't count.
- **Red flags:** the **10% of the class with the most red flags** in the last 4 weeks (cleared or not) are suggested one level down. A student with no red flags is never in this group. When students are tied, the one with the lower grade average comes first.

In every 10% group, 10% is rounded to the nearest whole student, and is at least one student. Next to each suggestion, Evolora writes **why** (for example, "average of the last 4 lessons in the top 10% of the class (94)" or "2 lessons ahead of the class average in the course Circles").

If the reasons **disagree** (one says up, another says down), Evolora suggests nothing and instead raises a **red flag** for the teacher, listing the reasons, so the teacher can look into it (Gil, Q-47). Such a flag isn't raised again for the same student while it is open, nor in the 4 weeks after the last one, and it doesn't count in the red-flags reason.

The suggestions are checked every time the class dashboard is opened, and appear there; the teacher accepts or ignores each one. **Evolora never changes a level by itself.** The teacher sees every student's level on the class dashboard (REQ-5.10).

*Acceptance criteria:*
- [ ] On the class list, a teacher sees each student's level and can change it.
- [ ] A new student in the class is at level 2.
- [ ] A level 2 student answers a level 2 question wrong and has another try left; the teacher lowers them to level 1. The student can still try that question again and go on; the next level 2 questions don't appear.
- [ ] In a class of 20 test students at level 2, each with 4 graded lessons, the dashboard suggests level 1 for the 2 lowest averages and level 3 for the 2 highest, each with the reason written next to it, and nothing changes until the teacher accepts.
- [ ] A student 2 lessons ahead of the class average in a course is suggested one level up, with the course named in the reason.
- [ ] A student among the 10% with the most red flags in the last 4 weeks is suggested one level down.
- [ ] A student with top grades who is also 2 lessons behind gets no suggestion; the teacher gets a red flag listing both reasons.
- [ ] A student at level 3 with top grades gets no suggestion.
- [ ] A student moved to level 3 in one class is still at level 2 in another class.
- [ ] The class dashboard shows each student's level.
- [ ] Signed in as a student, you cannot see your level anywhere.

**REQ-5.19: Clearing a red flag** (Priority 1: must have)
A red flag stays until the teacher clears it. After making sure the student understands (for example, by talking with them), the teacher clears the flag, optionally with a short note. Cleared flags stay in the student's history.

**Excusing a student from a level 3 lesson** (Gil, 2026-12-08, D-121): when the teacher clears the red flag for a level 3 lesson not finished by its due date (REQ-4.32), they can also **excuse** the student from it, for example after talking with them and deciding they don't need to do it. The teacher chooses whether the lesson **stays open** for the student, who can still do it if they want, or **disappears** from the student's pages. On the dashboard the lesson shows a muted **"excused"** instead of "not done"; if the student does it anyway, their grade shows as usual. The teacher can take the excuse back later: the lesson counts as "not done" again (and reappears, if it had disappeared), and no new red flag is raised for it. Excusing is offered only when clearing that red flag. Claude's detail, for Gil's approval: a lesson the student already started stays on their pages even when the teacher chooses "disappears", so no work is lost (as in REQ-4.32).

*Acceptance criteria:*
- [ ] A teacher clears a student's red flag; the student's status on the dashboard updates.
- [ ] The teacher can still see the cleared flag, with the date and note, in the student's history.
- [ ] Clearing the red flag of a level 3 lesson, the teacher excuses the student and chooses "stays open": the dashboard shows "excused", and the student can still open the lesson. With "disappears", the student no longer sees it.
- [ ] The teacher takes the excuse back: the dashboard shows "not done" again, and no new red flag appears.

**REQ-5.20: Opening lessons early for individual students** (Priority 1: must have)
In any course order, the teacher can open any lesson of the course early: for the whole class, or for one or more students they choose. This lets strong students move ahead (REQ-1.2).

*Acceptance criteria:*
- [ ] A teacher opens teaching lesson D for 2 students only; only they see it as open, and for everyone else it stays locked.

**REQ-5.21: Archiving courses** (Priority 3: later)
At the end of a semester (or any time), a teacher can archive a course in a class. It moves to "Archived courses" on the students' class page (REQ-6.11). Students can still open its lessons to read them, and grades are kept.

*Acceptance criteria:*
- [ ] After archiving, the course appears under "Archived courses" for every student in the class.

**REQ-5.22: Whether students see their grades** (Priority 2: should have)
Students should learn without the stress of grades. So when assigning, the teacher chooses whether students see the grades of that assignment. The defaults (Gil, 2026-11-22):
- **teaching lessons**: students don't see grades
- **practice lessons**: students see grades
- **exams**: students see grades (after the teacher releases the results, REQ-4.26)

When grades are hidden, the student still sees whether each answer is right, the hints, the solutions and their progress (lessons done), but no marks or grades anywhere for that assignment. The teacher always sees all grades, to understand each student's level and see who needs support.

*Acceptance criteria:*
- [ ] Assigning a teaching lesson, the "students see grades" setting starts as "no"; for a practice lesson or an exam it starts as "yes".
- [ ] With grades hidden, a student finishes the lesson and sees no grade or marks on the lesson, course page, class page or home page, but still sees which answers were right.
- [ ] The teacher sees the grades of the same lesson on the grade dashboard.

**REQ-5.23: Exam time window and lock** (Priority 3: later)
When assigning an exam, the teacher can set a **time window** (a date, a start time and an end time). The exam opens at the start and closes at the end. A student who hasn't pressed "Submit exam" by the end has their answers submitted automatically (Gil, Q-31). Everything on the student's screen when time runs out counts, even an answer typed in the last second: the answers go with the submit, and are accepted up to a minute after the end (D-99). A retake the teacher allowed after the window ended is not submitted by that window, and a student who has the same exam open in another class keeps working until that window ends.

The teacher can turn on an **exam timer** (on by default when there is a time window). The timer shows the student how much time is left until the window ends, and a notice appears 5 minutes before the end, saying the exam will be submitted automatically.

During the window, the teacher can **lock** Evolora for the class's students, so that only the exam can be opened:
- **in this class**: the class's other lessons can't be opened, or
- **in all of Evolora**: nothing else can be opened, including other classes and messages.

Locking works in two layers (Gil, Q-31):
- **The Chromebook**: during exams, the school's Google Admin allows only Evolora's web address on the students' Chromebooks, so students can't open other websites. This is set up by the school's IT person, not inside Evolora. (Google Classroom's "locked mode" can't do this: it works only with Google Forms quizzes.)
- **Inside Evolora**: Evolora's own lock shows only the exam, because the school's tool can't tell Evolora's exam apart from Evolora's lessons.

*Acceptance criteria:*
- [ ] An exam with a window of 10:00 to 10:45 can't be opened at 9:55, opens at 10:00 and closes at 10:45.
- [ ] An answer typed a second before the end of the window is in the submitted exam.
- [ ] If an answer couldn't be saved (for example the internet dropped), "Submit exam" still sends it; if the submit itself fails, the student sees a message and can press it again.
- [ ] With "lock in this class", during the window a student can open the exam but not the class's other lessons; other classes still work.
- [ ] With "lock in all of Evolora", during the window the student can open only the exam.
- [ ] After the window ends, everything opens again.
- [ ] With the timer on, the student sees the time left, and a notice 5 minutes before the end; with the timer off, neither appears.
- [ ] A student still working when the window ends finds their answers submitted, and the teacher sees them.

**REQ-5.24: Progress map** (Priority 1: must have)
On the class dashboard, the teacher sees where each student is in each course: which lessons each student has finished, and which they are working on, so it is clear at a glance who is ahead and who is behind (REQ-1.2; Gil, Q-27).

*Acceptance criteria:*
- [ ] In a class where students are at different points of the same course, the progress map shows each student's current lesson.

**REQ-5.25: "Not yet mastered" list** (Priority 2: should have)
For each student, the teacher sees a list of the level 1 questions the student hasn't mastered yet: questions they didn't answer correctly, with any open red flags (REQ-1.3; Gil, Q-27).

*Acceptance criteria:*
- [ ] A test student who answered one level 1 question wrongly twice, and its check-again question wrongly twice, has that question on their "not yet mastered" list, with its red flag.
- [ ] After the teacher clears the flag (REQ-5.19), the question leaves the list.

**REQ-5.26: Nudge when a student runs out of work** (Priority: Later)
When a student finishes everything open to them, the teacher gets a nudge suggesting to open more lessons or raise the student's level (Gil, Q-27).

*Acceptance criteria:*
- [ ] As a student, finish every lesson open to you: the teacher sees a nudge for that student, suggesting to open more lessons or raise the level.
- [ ] Once the teacher opens a new lesson for the student, the nudge disappears.

**REQ-5.27: Teacher's home page** (Priority 1: must have)
After signing in, a teacher sees a card for each of their classes, like the student's home page. Each card shows what needs attention in that class: open red flags, answers waiting to be graded, unread messages and level suggestions. Beside the cards, a teacher **"To do" list** shows the same items for all classes together (Gil, Q-32).

*Acceptance criteria:*
- [ ] A teacher with 2 classes sees 2 cards, each with its own counts.
- [ ] The "To do" list shows an open red flag, an answer to grade and an unread message, and clicking each opens the right screen.

**REQ-5.28: Student page** (Priority 2: should have)
For one student in one class, the teacher sees (Gil, Q-34):
- their progress in each course, and their grades
- the "not yet mastered" list, with red flags to clear (REQ-5.25, 5.19)
- how many help tips they opened (REQ-6.15)
- how many times their answers were sent back for corrections (REQ-5.34), and, in stage 2, the time on each lesson and the time away (REQ-5.33)
- their level, with − and + buttons, and the suggested change, if any (REQ-5.18)
- a box to **message the student** (REQ-5.16)
- **teacher notes**: private notes about the student, seen only by the class's teachers, never by the student (for example, "talked with the parents; needs more time on fractions")

*Acceptance criteria:*
- [ ] A teacher writes a teacher note; a co-teacher of the class sees it; the student can't see it anywhere.
- [ ] A teacher can open the student page only for students of their own class (current or removed), never for a student of another class (D-96).
- [ ] A teacher changes the student's level with − or + on this page, and the class dashboard shows the new level.
- [ ] A teacher sends a message from this page, and the student sees it in their messages.

**REQ-5.29: Which questions are hard for the class** (Priority 3: later)
For every lesson, and for every exam after its results are released, the teacher sees each question's **success rate**: how many students got it right on the 1st attempt, on the 2nd, and not at all. This shows what to teach again (Gil, Q-35).

*Acceptance criteria:*
- [ ] In a lesson where 4 of 10 test students got question 3 right on the 1st attempt, the teacher sees "40% right on the 1st attempt" for that question.

**REQ-5.30: Live view during class** (Priority: Later)
A screen for when the class works on a lesson together: who is working right now, on which question, and who is stuck (Gil, Q-36: later).

*Acceptance criteria:* to be written when this requirement is planned in detail.

**REQ-5.31: Daily email summary for teachers** (Priority 3: later)
Besides seeing everything inside Evolora, each teacher can get one email a day with what is new: red flags, answers to grade and messages. Each teacher can turn it off (Gil, Q-37).

**Details (Gil, 2026-12-04, D-104):**
- **On from the start**, for every teacher. Each teacher of a class (co-teachers too, REQ-5.5) gets their own email and changes only their own settings.
- **When:** by default at **16:00** (Israel time) on **Sunday to Thursday**; no email on Friday and Saturday. Never more than one email a day.
- **A Settings page** for teachers, opened from the teacher home page: the daily email on or off, **7 checkboxes** for the days of the week, and the **hour** (on the hour, from a list). Turning off every day is the same as turning the email off.
- **Stop these emails:** every email has a link at the bottom. It opens a page with one button, "Yes, stop it", that turns the daily email off without signing in, and says how to turn it on again (on the Settings page). The button is there because some email programs open links by themselves, which would otherwise turn the email off.
- **What it lists**, one section per class, each line linking straight to the right page in Evolora:
  - red flags raised since the last email;
  - answers waiting to be graded: how many, and the date of the oldest;
  - messages from students that the teacher hasn't read;
  - exams handed in since the last email;
  - **once a week**, on the teacher's last email day of the week (Thursday by default): the lessons students finished that week.
- **No email on a day with nothing to report.**
- **Language:** the teacher's language in Evolora (Hebrew, Arabic or English).
- **Privacy:** students' names appear in the email; the terms of use (REQ-10.8) say that teachers get daily summaries by email.

*Acceptance criteria:*
- [ ] A new teacher's Settings page shows the daily email on, Sunday to Thursday checked, Friday and Saturday unchecked, at 16:00.
- [ ] A teacher with the email on gets one email at the chosen hour on a chosen day, listing per class the new red flags, answers to grade, unread messages and exams handed in, each with a link that opens the right page.
- [ ] On the teacher's last email day of the week, the email also lists the lessons finished that week.
- [ ] On a day that isn't checked, or with the email off, or with nothing new, no email arrives.
- [ ] "Stop these emails" in an email, then "Yes, stop it", turns it off; the Settings page then shows it off.
- [ ] On the test site, the test teachers' emails reach the system admin (the test teachers' addresses are made up), with the teacher's name at the start of the subject.
- [ ] A co-teacher who turns their email off still leaves the other teacher's email on.
- [ ] A teacher whose Evolora language is English gets the email in English.

**REQ-5.32: Teacher tries a lesson** (Priority 2: should have)
A teacher can try any lesson or exam they can see, straight from the teacher screens: from the lesson list, from a course, and from a class's assigned lessons. This works both before the lesson is given to students and after. A clear banner says "Trying the lesson: answers are not saved".

- **The whole lesson at once** (Gil, 2026-11-27, D-90): the lesson opens with all its topics, material and questions on one page, so the teacher can scroll through it without answering anything. Questions can still be answered, in any order: they are checked as for a student, wrong answers show the hint, then the solution and a check-again question, and help tips work.
- Every question is shown, including extra practice questions and questions above some students' level. Each of those has a small label ("Extra practice", "Level 2", "Level 3"), so the teacher knows which students will see it.
- **See it as a student:** a button on the banner switches to the student's step-by-step view, where questions block progress exactly as they do for a student. Another button switches back to the whole lesson. Switching starts the try again from the beginning.

- What the teacher does while trying is never recorded as a student's: it does not appear on any dashboard, grade table, grading page or CSV, and it does not change any student's level or the question success rates.
- The teacher can leave at any moment and start again from the beginning.
- After the lesson is given to students, trying it shows the same version the students get (REQ-4.7).
- Each question also has two buttons only the teacher sees: **Skip** (move on without answering) and **Show answer** (show the correct answer and the full solution), so checking a long lesson is quick (Gil, Q-43).

This is different from REQ-4.6, which is about a lesson's creator previewing it while writing it inside Evolora (stage 2).

*Acceptance criteria:*
- [ ] As a teacher, open a lesson that is not yet given to any class and press "Try the lesson": it opens with the "Trying the lesson" banner, and you can scroll from the first topic to the end of the lesson without answering anything.
- [ ] In the whole lesson, extra practice questions are labelled "Extra practice", and level 2 and 3 questions are labelled with their level.
- [ ] Answer a question wrongly: the hint appears and you get a second attempt, as a student would.
- [ ] Press "See it as a student": the lesson starts again from the beginning and stops at the first question, as it does for a student. Press "See the whole lesson": the whole lesson is back.
- [ ] Give the same lesson to a class, then try it again from that class's page: it still works, and it is the same version the students see.
- [ ] After trying, the class dashboard, grade table, grading page and CSV show nothing from your attempt.
- [ ] Leave in the middle and press "Try the lesson" again: it starts from the beginning.
- [ ] On any question, press **Skip**: the lesson moves on. Press **Show answer**: the correct answer and the full solution appear.
- [ ] Signed in as a student, the lesson has no Skip or Show answer buttons.

**REQ-5.33: Time on each lesson, and time away** (Stage 2; Gil, Q-44)
For each student and each lesson, Evolora measures:
- **Total time**: from the moment the student started the lesson to the moment they finished it, in real-world time, even when it took several sittings.
- **Net time**: only the time the student was actually working. The counter stops when the student is **away** and starts again when they come back.

The student counts as **away** when:
- the Evolora tab is not the one in front (another tab, or another app, is in front), or the browser is closed or minimised, or the computer is closed or asleep; or
- there has been no mouse, keyboard or touch screen use for **2 minutes**. While a video or audio in the lesson is playing, the student is not away for this reason (only while the tab is in front).

Evolora also counts the **times away** (every time, however short) and the **time away** in each lesson. A student who keeps wandering off is not well concentrated, so the teacher should see it (Gil).

- **Where the teacher sees it:** on the student page (REQ-5.28), for each lesson: total time, net time, times away and time away. On the class dashboard (REQ-5.10), a small sign next to a student who was **away a lot** in a lesson.
- **Away a lot:** more times away in one lesson than a number the teacher sets for the class; the default is **5**. Since 2026-12-20 being away a lot gives **no red flag** (Gil, D-147): the sign on the dashboard and the numbers on the student page are enough, and the teacher decides. Red flags for it raised before then are no longer shown or counted.
- Evolora can't know what the student did while away (which tab or app), and doesn't try to.
- Students are told about this in a general note in the terms of use (Gil).

*Acceptance criteria:*
- [ ] As a student, work on a lesson for 5 minutes, close the laptop for 10 minutes, then finish it in 5 more minutes. As the teacher, the student page shows a total time of about 20 minutes and a net time of about 10 minutes.
- [ ] As a student, switch to another tab 3 times during a lesson, for a few seconds each time: the student page shows 3 times away.
- [ ] As a student, leave the lesson open without touching anything for 3 minutes: that counts as one time away, and the net time grows by only about 2 minutes.
- [ ] As a student, watch a 4-minute video in the lesson without touching anything: no time away is counted.
- [ ] As a student, leave the tab 6 times in one lesson (default number 5): the class dashboard shows the "away a lot" sign next to the student, and no red flag.
- [ ] As the teacher, change the number to 10 for the class: the same student no longer gets the sign for a new lesson with 6 times away.

**REQ-5.34: Count of answers sent back for corrections** (Priority 2: should have; Gil, Q-45)
For each student, Evolora counts how many times the teacher sent their answers back for corrections (REQ-5.14). A high number shows a problem, so the teacher should notice it.
- **Student page** (REQ-5.28): the count for each lesson and the total for each course.
- **Class dashboard** (REQ-5.10): the total per course, and a warning sign when it reaches a number the teacher sets for the class; the default is **10** in one course.

*Acceptance criteria:*
- [ ] As a teacher, send a student's answers back for corrections twice in one lesson and once in another lesson of the same course: the student page shows 2 and 1, and a course total of 3.
- [ ] With the default number (10), the warning sign appears on the class dashboard when the student reaches 10 in one course, not before.
- [ ] As the teacher, change the number to 3 for the class: the warning sign appears for that student at once.

**REQ-5.35: Courses in the class** (Priority 1: must have; Gil, 2026-11-27, D-91)
A class page has a fourth tab, **"קורסים בכיתה"** (Courses in the class), next to the class dashboard, grades and class settings. It lists everything the class was given, so the teacher can find any lesson quickly:

- Each course given to the class, by its title. Clicking a course opens or closes the list of its lessons, in the course's order, with each teaching lesson's practice lessons under it (REQ-4.10).
- Lessons given one by one, not as part of a course, appear after the courses, in a group called **"שיעורים בודדים"** (Single lessons).
- Courses the teacher archived for this class (REQ-5.7) appear at the bottom, under a closed line **"קורסים בארכיון"** that opens with a click.
- Clicking a lesson opens it in the teacher's whole-lesson view (REQ-5.32, D-90): answers are not saved.
- The settings of what was given (order, grades, due dates, archiving) stay on the class settings tab.

*Acceptance criteria:*
- [ ] As Test Teacher 1, open Test Class 7A: there are four tabs, the fourth called "קורסים בכיתה".
- [ ] On that tab, both courses given to the class appear. Click "מדעים לכיתה ז'": its lessons appear in order, with the two density practice lessons under the Archimedes lesson.
- [ ] Click a lesson: it opens with the "Trying the lesson" banner, and the whole lesson can be scrolled.
- [ ] Give the class a single lesson (not a course): it appears under "שיעורים בודדים".
- [ ] Archive a course for the class: it moves to "קורסים בארכיון" at the bottom.

**REQ-5.36: Teacher removes questions for a class** (Priority 2: should have; Gil, 2026-11-28, D-92)
A teacher can remove questions of a lesson for one class, without changing the lesson itself. This was future idea 4.

- **Where:** when a teacher opens a lesson from the class's "קורסים בכיתה" tab (REQ-5.35), each question in the whole-lesson view (D-90) has a checkbox **"הסרה מהכיתה"** (Remove from the class). Opening the same lesson from the lesson library shows no checkboxes.
- **Who:** the removal is for the whole class. Any teacher of the class (including co-teachers, REQ-5.5) can tick or untick, and all of them see the same removed questions. Other classes that got the same lesson are not affected.
- **Students:** removed questions simply aren't there, and the remaining questions are numbered without them.
- **Answers already given:** they stay saved, and the teacher can still see them, but they don't count in the grade, which is worked out from the remaining questions (REQ-6.3).
- **Confirming:** ticking removes the question at once, unless students already answered it. Then the teacher is asked: "3 students already answered this question; their answers won't count. Remove it?"
- **Bringing back:** unticking brings the question back for the class, and answers given before count again.
- **Topic minimum:** if removing questions leaves fewer level 1 questions in a topic than its minimum (REQ-4.21), the minimum for this class drops to the number left, so students can always finish the topic. The teacher sees a short note about it next to the topic.
- In the teacher's view, a removed question stays visible to the teacher, greyed out, with its checkbox ticked.
- **Replacement questions** (check-again questions, REQ-4.17): removing a question always removes its replacement questions too. Under each question, a closed line **"שאלות חלופיות (2)"** opens to show its replacement questions, each with its own checkbox, so the teacher can also remove some of them and keep the question. A student who fails the question gets one of the remaining replacement questions at random. If the teacher removes the last one, they are warned first: "No replacement questions are left. A student who fails this question twice will see the solution and move on." The teacher can then remove it or cancel.
- **A topic with no questions left:** allowed, with a warning first: "No questions are left in this topic. Students will only read its material." The teacher can then remove it or cancel.
- **Exams** (REQ-4.26): questions can be removed only until the first student of the class starts the exam. A student starts the exam when they open it (D-99). After that, the checkboxes are locked, so every student gets the same exam.

*Acceptance criteria:*
- [ ] As Test Teacher 1, open a lesson from Test Class 7A's "קורסים בכיתה" tab: every question has a "הסרה מהכיתה" checkbox. Open the same lesson from the lesson library: no checkboxes.
- [ ] Tick a question nobody answered: it greys out at once. As a student of the class, open the lesson: the question isn't there, and the questions are numbered without it.
- [ ] As a student of another class that got the same lesson: the question is still there.
- [ ] Tick a question a student already answered: the confirmation says how many students answered it. After removing, that student's grade for the lesson no longer counts the question.
- [ ] Untick it: the question is back for the students, and the earlier answer counts again.
- [ ] Remove level 1 questions in a topic until fewer remain than the minimum: a note appears next to the topic, and a student can still finish the topic.
- [ ] As Test Teacher 2 (a co-teacher of the class, if set up), the same questions show as removed and can be unticked.
- [ ] Open "שאלות חלופיות" under a question and remove one of its two replacement questions: a student who fails the question twice gets the other one.
- [ ] Remove the last replacement question: the warning appears. After removing, a student who fails the question twice sees the solution and moves on.
- [ ] Remove every question in a topic: the warning appears; after removing, a student reads the topic's material and moves on.
- [ ] In an exam no student has started, remove a question: it's gone from the exam. After a student starts the exam, the checkboxes are locked.

**REQ-5.37: Class element** (Priority 1: must have; Gil, 2026-12-05, D-114)
Gil's school, the first in the pilot, has a theme of the four elements, and opens four classes named after them. A teacher picks an **element** for each class: **Fire, Earth, Air, Water**, or **None**. Any teacher of the class (including co-teachers, REQ-5.5) can pick it when creating the class or change it later. The class then wears its element (REQ-12.7):
- the class's colour is the element's colour, on its class card, its dashboard and the lessons it gives; this replaces the colour given in turn (D-57) for classes with an element;
- the element's symbol shows next to the class name;
- on the student's home page, the student's class element is marked "My class".

A class with **None** keeps a colour from the fixed set, as before. Claude's details, for Gil's approval: a student in two classes sees each lesson in the colour of the class that gave it, and the home page marks every element the student has a class in.

*Acceptance criteria:*
- [ ] As Test Teacher 1, create a class and pick Fire: the class card and the class dashboard show the flame and the fire colour.
- [ ] Change the class to Water: the colour and symbol change at once, for the teacher and for the class's students.
- [ ] As a student of the class, the home page marks Water as "My class", and the class's lessons use the water colour.
- [ ] A class with None looks as before, in its own colour.
- [ ] The choice shows in Hebrew (אש, אדמה, אוויר, מים), Arabic (نار، تراب، هواء، ماء) and English.

**REQ-5.17: Google Classroom connection** (Priority: Later)
Import class lists from Google Classroom, and possibly post assignments and grades back to it. Not planned yet: see docs/future-ideas.md, idea 9 (D-11).

*Acceptance criteria:* to be written when this requirement is planned in detail.

---

**REQ-5.38: Optional lessons in a course** (Priority 1: must have; Gil, 2026-12-11, D-131)
A line of a course can be marked **optional** ("רשות"): a teaching lesson with everything under it, or a practice lesson or exam on a line of its own (Gil). A practice lesson under a required teaching lesson can't be optional on its own. The name is "optional lesson", not "extra practice", which is the name for extra practice questions (REQ-4.21).
- **Who marks it (Gil):** the course editor (REQ-4.38) marks lines as optional by default, with an "Optional" switch on each line; in a course file it is written `[OPTIONAL]` after the line's kind, for example `2. [TEACHING] [OPTIONAL] nitrogen-teaching-he-1`. When giving the course to a class, the teacher sees the course's lines with the optional ones ticked, and can tick or untick any line for their class. Later, on the class's **"Courses in the class"** tab (REQ-5.35), each line of a course the class has has an **"Optional"** box next to it, so the teacher can change it at any time (Gil, 2026-12-11). The change is for the whole class: every student given that course in the class. Another class taking the same course is unaffected. Students' work is kept either way; a line made required again counts for the course and has its due date again.
- **For students:** an optional line is **open from the start**, whatever the course order, with everything under it: its summary, teaching materials, practice lessons and exam (Gil). It never holds back the next lesson; the course counts as done without it. On the course page it stays in its place, with a small label **"Optional"** next to its title. The course's count line shows required and optional lessons separately, for example "Required lessons done: 0 of 1 · Optional lessons: 1 of 1"; the progress bar counts required lessons only (Gil, 2026-12-12).
- **No due date** (Gil): an optional lesson is never late and never locked by a due date, and no red flag is raised for not doing it.
- **Answers and grades are recorded** as in any lesson (Gil). The teacher sees the grade on the dashboard and in the lesson's results, but an optional lesson's grade **never counts in the student's average** (Gil). Not finished, it shows "not done" with no number.
- A level 3 lesson (REQ-4.32) inside an optional line is optional like the rest of the line, and opens from the start with it.

*Acceptance criteria:*
- [ ] In the course editor, a line switched to "Optional" stays optional after Save and opening the course again.
- [ ] When giving that course, the line is ticked as optional; unticking it makes it required for this class only.
- [ ] On "Courses in the class", ticking "Optional" next to a line makes it optional for the class's students at once, and unticking it makes it required again.
- [ ] In "one after another", a student sees the optional teaching lesson, its summary, teaching materials and practice lessons open from the start, with the label "Optional", and the lesson after it opens when the lesson before the optional line is finished.
- [ ] The course counts as done for a student who skipped the optional line.
- [ ] A student finishes an optional lesson: the teacher sees its grade, and the student's average is the same as before.
- [ ] An assignment with a due date: the optional lesson is never shown as late, and no red flag is raised.


**REQ-5.39: Class red flag** (Priority 2: should have; Gil, 2026-12-14; **not built yet**, on the list of features to develop)
When many students in a class get a red flag on the **same question**, the problem is the class's, not each student's. If more than **20% of the class's students** have a red flag on one question, their separate red flags are replaced by **one class red flag** on that question. It tells the teacher that the class as a whole needs that question (or its topic) gone over. Seen on the alpha site's first day: the matching question in the oxygen practice lesson failed for many students.

To settle with Gil before building: whether the student flags come back if the class flag is cleared without going over the question; whether a class flag can also come from 20% of the students who did the lesson so far, or only from the whole class; and whether "away a lot" flags count (they are not about a question).

*Acceptance criteria:*
- [ ] In a class of 25, 6 students (24%) get a red flag on question 2 of a lesson: the teacher sees one class red flag on question 2, and not the 6 separate ones.
- [ ] In the same class, 5 students (20%) get a red flag on another question: the 5 separate flags stay.

**REQ-5.40: Red flag next to the lesson** (Priority 2: should have; Gil, 2026-12-14)
When the teacher works on a red flag, pressing a red-flagged answer opens the lesson **side by side** with the red flags list, with the lesson already at that question. The teacher sees the question, its answers, hint and explanation while deciding what to do, without opening a second tab.

Claude's details, for Gil's approval:
- **Where:** on a student's page (both "Not mastered yet" and "Open red flags") and in the class dashboard's open red flags. The question's text is the button.
- **Which flags:** those about one question (check-again wrong, fill-in, matching, ordering, drag and drop, exam). "Away a lot", "minimum not reached", mixed levels and level 3 flags are about a whole lesson, so they stay as they are.
- **The lesson** is the same page the teacher gets from "Courses in the class": it can be scrolled and tried, and pressing another flag moves it to that question. A "Close the lesson" button brings the page back to full width. On a narrow screen the lesson goes under the page instead of beside it.

*Acceptance criteria:*
- [ ] On a student's page, press a red-flagged question: the lesson opens beside the page, at that question, and the red flags stay in view.
- [ ] Press "Close the lesson": the page is back to full width.

**REQ-5.41: Open questions to grade** (Priority 2: should have; Gil, 2026-12-15)
A fifth tab in the class menu, **"Open questions to grade"**, after "Courses in the class". It lists every question in the class that has answers waiting for the teacher's grade, grouped by lesson, in the class's lesson order: the question's number and the start of its text, and how many answers wait. Pressing a question opens the grading page (REQ-5.12) at the first answer to that question not yet graded. Written and recorded answers in lessons and exams count; an answer sent back for corrections counts again once the student answers it. Students removed from the class aren't counted. When nothing waits, the tab says so.

*Acceptance criteria:*
- [ ] As a teacher, with two students who answered a written question, the tab shows the lesson, the question, and "2 answers to grade". Pressing the question opens the grading page at one of those answers.
- [ ] After grading both, the question is gone from the tab; with nothing left, the tab says there is nothing to grade.

**REQ-5.42: Red flags by importance** (Priority 1: must have; Gil, 2026-12-20, D-147)
On the first two days of the alpha site, two classes got 151 red flags, and most of them told the teacher little (Gil: "there are many red flags and it doesn't help me"). So red flags are shown grouped, with the most important first:
- **One line per student and lesson:** all of a student's open red flags in one lesson are one line, listing the problems, for example "oxygen lesson: question 2 wrong after the check-again question; matching question 5 failed". One **Clear**, with one note, clears them all. Each question in the line can still be opened beside the page (REQ-5.40).
- **Hard question:** when **3 or more students** in the class have an open red flag for the same question, the class gets one **"hard question"** card instead: the lesson, the question, and the students' names. Those students' flags for that question are in the card, not in their own lines. One Clear clears the card for all of them. Probably the question, or the way it was taught, needs a look, more than each student.
- **Order:** hard-question cards first (more students first), then the students' lines by weight: a question still wrong after the check-again question, or a wrong level 1 question in an exam, counts 2; every other problem counts 1. Equal weights: newest first.
- **No red flag for leaving the lesson** (REQ-5.33): the "away a lot" sign and the numbers stay.
- **Where:** the red flags on the class dashboard, the student page, and the teacher home (its class cards count lines and cards, and its To do list has one item for each). The student's status is red while they have any open red flag, as before (REQ-5.10).

Claude's details, for Gil's approval:
- A red flag about a whole lesson or topic (a level 3 lesson not finished in time, a topic's minimum not reached) goes in the student's line for that lesson. A "mixed level" flag (D-98), which is about no lesson, is a line of its own.
- On the student page, the student's flags for a hard question show in their own line, marked "also in a hard-question card".
- Level suggestions (REQ-5.18) still count each red flag on its own, as before.

*Acceptance criteria:*
- [ ] A student fails two questions in the same lesson: the dashboard shows one red flag line for the student and lesson, naming both questions. One Clear clears both, and both show in the student's cleared history with the note.
- [ ] Three students fail the check-again question of the same question: the dashboard shows one "hard question" card first, with the three names, and no separate lines for them about that question. Clearing the card clears it for all three.
- [ ] A student with a wrong check-again question shows above a student with one failed matching question.
- [ ] A student leaves the lesson 6 times: the "away a lot" sign shows, and no red flag.
- [ ] The teacher home's class card counts lines and cards, not single flags.

## 6. Student learning

**REQ-6.1: Student home page** (Priority 1: must have)
After signing in, a student sees a page similar to Google Classroom:
- a **card for each class** they belong to, with the class name, the teacher's name and a colour
- a **"Join a class"** button (REQ-5.2)
- a **"To do" list** beside the cards: lessons waiting in all their classes, those with the nearest due date first, and their pending notes
- (Stage 2) an **"Open courses"** tab and an **"Open classroom"** card (REQ-6.7)

*Acceptance criteria:*
- [ ] After signing in, a student sees what to do next, without searching.
- [ ] A student in 2 classes sees 2 cards, and clicking a card opens that class (REQ-6.11).
- [ ] The "To do" list shows the lesson with the nearest due date at the top.
- [ ] Pending notes are clearly highlighted.

**REQ-6.11: Class page for students** (Priority 1: must have)
Inside a class, the student sees, from top to bottom:
1. **Active courses**: usually one per semester, sometimes more.
2. **Waiting lessons**: single lessons the teacher assigned outside a course, for example extra work for this student or the class.
3. **Finished this semester**: courses and single lessons the student has finished.
4. **Archived courses**: courses the teacher has archived, for example from past semesters (REQ-5.21).

*Acceptance criteria:*
- [ ] A test student sees an active course and a single waiting lesson in separate sections.
- [ ] After finishing the single lesson, it moves to "Finished this semester".
- [ ] A course the teacher archived appears under "Archived courses".

**REQ-6.12: Course page for students** (Priority 1: must have)
Inside a course, the student sees all its lessons in order, each teaching lesson with its practice lessons. Every lesson shows its status: **open**, **done**, or **locked**. Locked lessons show their titles, greyed out, so students see what's ahead. Which lessons are open follows the course order the teacher chose (REQ-5.8) and any lessons the teacher opened early (REQ-5.20).

*Acceptance criteria:*
- [ ] Locked lessons show their titles, greyed out, and can't be opened.
- [ ] A practice lesson appears under the teaching lesson it belongs to.
- [ ] The course page shows the percentage done (REQ-6.4).

**REQ-6.13: Going back to finished lessons** (Priority 2: should have)
A student can open any finished lesson again, to read it and see their own answers. This is not a redo: answers can't be changed and the grade stays (redo is REQ-6.5).

*Acceptance criteria:*
- [ ] A student opens a finished lesson and sees the material and their answers, without being able to change them.

**REQ-6.14: Asking for more practice** (Priority: Later, stage 2)
On a finished lesson, a student can ask for more practice, and gets more questions on the same topics.

*Acceptance criteria:*
- [ ] As a student, on a finished lesson, press "More practice": you get new questions on the same topics, not ones you already answered.

**REQ-6.2: Taking a lesson** (Priority 1: foundation)
The student moves through the lesson block by block: reads, watches, listens and answers questions. If they leave, they continue from the same point next time.

**Back** (Gil, 2026-12-08, D-122): the lesson's Back button returns to the page the student came from, for example the course page, so they can go on to other lessons. A lesson opened straight from its address (with no page of Evolora before it) goes back to the home page.

*Acceptance criteria:*
- [ ] A student closes the lesson in the middle and later returns to exactly where they stopped.
- [ ] Answers already given are kept.
- [ ] Open a lesson from a course page and press Back: the course page shows again. Open it from the home page: Back returns to the home page.

**REQ-6.3: Attempts and scoring** (Priority 1: foundation)
For multiple choice questions, a student has **2 attempts** (REQ-4.16):
- correct on the 1st attempt: full marks
- correct on the 2nd attempt, after the hint: half the marks (Gil, Q-18)
- 2 wrong attempts: the full solution is shown, the question scores 0, and a check-again question follows (REQ-4.17)

For open and audio questions, the student submits once and continues. The lesson grade stays **pending** until the teacher grades them.

The lesson grade is based only on the questions the student received (see REQ-6.10). Using the help line or help tips (REQ-6.9, 6.15) never lowers the grade. Whether the student sees the grade is set per assignment (REQ-5.22).

*Acceptance criteria:*
- [ ] A wrong answer says it is wrong, shows the hint and lets you try once more.
- [ ] After 2 wrong attempts, the full solution is shown and you can continue.
- [ ] A question answered correctly on the 2nd attempt scores half its marks.
- [ ] A lesson with an open question shows "grade pending" until the teacher grades it.

**REQ-6.4: Student progress view** (Priority 1: must have)
For each course or set of assigned lessons, the student sees the titles of the lessons ahead, which are done, and the percentage complete, with a progress bar.

*Acceptance criteria:*
- [ ] A student who finished 2 of 5 lessons sees 40% and the titles of the remaining 3.

**REQ-6.5: Redo a lesson** (Priority 3: later)
A student can redo a finished lesson. If the teacher allowed it when assigning (REQ-5.9), the grade of the latest redo replaces the old one, even if it is lower. Otherwise the redo is for practice only.

*Acceptance criteria:*
- [ ] With "redo counts" on, redoing a lesson with a better result raises the grade.
- [ ] With "redo counts" on, redoing a lesson with a worse result lowers the grade.
- [ ] With it off, the grade stays the same after a redo.
- [ ] A lesson finished on time, then redone after the due date, gets no lateness penalty: the due date goes by when the lesson was first finished (D-99).

**REQ-6.6: Recording audio answers** (Priority 3: later)
A student can record, listen back to, re-record and submit an audio answer on a Chromebook.

*Acceptance criteria:*
- [ ] The first time, the browser asks for microphone permission; after allowing it, recording works.
- [ ] The student can listen to the recording before submitting.

**REQ-6.7: Public courses without a teacher** (Priority: Later, stage 2)
On their home page, a student has an **"Open courses"** tab, where they can browse public courses and enroll in one on their own, as they please, without a grade. All the open courses a student joined are grouped in one card on their home page, called **"Open classroom"**. Open courses use the **paired** course order (REQ-5.8). In stage 1 only Gil publishes open courses, through Claude. Automatically checked questions work as usual. Audio questions are skipped. Open written questions can be answered for practice, but are not graded. No teacher reviews their work.

*Acceptance criteria:*
- [ ] A student enrolls in a public course and sees it on their home page.
- [ ] Automatically checked questions work as usual.
- [ ] Audio questions don't appear.
- [ ] Open written questions can be answered, and show "practice, not graded".

**REQ-6.8: Game-like progress** (Priority: Later)
A more playful progress display (for example, a figure advancing along a path, like in a building-block instruction booklet) and possibly points or coins.

*Acceptance criteria:* to be written when this requirement is planned in detail.

**REQ-6.9: "I didn't understand" help line with AI** (Priority: Later, stage 2; uses AI)
Under every question there is a help line: **"I didn't understand ______, please explain."** The student fills in the gap and sends it. AI answers in writing and tries to help **without revealing the answer**. It may go on for a few messages back and forth.

The help must stay on the subject of the question. If the student asks about anything else (for example, a chocolate cake recipe), the AI politely refuses and brings them back to the question.

Asking for help never lowers the student's grade (Gil, Q-20). If, after a few messages back and forth, the student still can't answer the question, the teacher gets a **red flag**. The class's teachers can read every help conversation. The school must agree before students chat with AI. Until AI is ready, the help line shows the lesson's written help tips instead (REQ-6.15).

*Acceptance criteria:*
- [ ] Every question shows the help line.
- [ ] Asking "I didn't understand what density is" gets a short explanation that doesn't give away the answer.
- [ ] Asking directly "what is the answer?" gets help, not the answer.
- [ ] Asking for a cake recipe gets a polite refusal and a reminder to stay on the question.
- [ ] After the set number of messages without a correct answer, the teacher sees a red flag.
- [ ] A teacher can open and read a student's help conversation.

**REQ-6.15: Help tips (the help line before AI)** (Priority 1: must have)
Until AI help is ready (REQ-6.9), every question shows the line **"I didn't understand… show me a tip"**. It opens the question's **help tips**: short explanations written in advance in the lesson file, each with a title the student can choose (for example, "What is a radius?" or "How do I multiply by 3.14?"). Tips explain the ideas and methods needed for the question, but **never give its answer**. Opening tips never lowers the grade, and there are no tips in exams (REQ-4.26). *Proposed:* the teacher can see how many tips each student opened on each question, as another sign of who needs support.

*Acceptance criteria:*
- [ ] Under a question with tips, a student clicks "I didn't understand…" and sees the list of tip titles; clicking a title shows the tip.
- [ ] No tip contains the answer to its question.
- [ ] Opening tips doesn't change the grade.
- [ ] In an exam, no tips appear.

**REQ-6.16: Asking the teacher about a part of the lesson** (Priority 1: must have; Gil, 2026-12-05, D-108)
A student who doesn't understand something in a lesson can mark it and ask the teacher about it, much as a teacher comments on a lesson (REQ-4.27). The question goes to the student's private conversation with the class's teachers (REQ-5.16), so they can talk it over there.

- **Where:** in teaching and practice lessons, never in exams (Gil). The student can mark anything they can see: the material, a question, its answers, a hint or a solution. The teacher decides how much to say before the student answers.
- **Marking and asking:** the student marks words with the mouse (or a finger on a touch screen). A small button **"❓ שאלה למורה"** ("Ask my teacher") appears under them; the keyboard shortcut **Ctrl+Alt+M** does the same. A window shows the marked words, a box for the question, and **Send** and **Cancel**. After sending, the student sees "Your question was sent to your teacher".
- **Which teachers:** the teachers of the class that gave the student the lesson. If more than one of the student's classes gave it, the window asks which class's teachers to ask.
- **In the conversation:** the question appears as a message from the student, with the lesson's name and the marked words above it, and a link **"Open in the lesson"** that opens the lesson at that place (for the teacher, the full lesson; for the student, their own lesson). The teacher answers in the conversation as usual.
- **Notifying the teacher:** like any message from a student: it counts as unread on the teacher's home page and class pages, and is listed in the teacher's daily email (REQ-5.31).
- Teachers trying a lesson keep the comment to the lesson's creator (REQ-4.27); the student's button never appears for them.

*Acceptance criteria:*
- [ ] In a teaching or practice lesson, a student marks words in the material, and a "❓ Ask my teacher" button appears; it, or Ctrl+Alt+M, opens the question window with the marked words.
- [ ] The same works on a question, its answers, a hint and a solution.
- [ ] In an exam, no button appears.
- [ ] After sending, the student's conversation with the class's teachers shows the question with the lesson's name and the marked words; both teachers of the class see it, and it counts as unread for them.
- [ ] "Open in the lesson" opens the lesson at the marked place, for the teacher and for the student.
- [ ] A student given the lesson by two classes chooses which class's teachers to ask.
- [ ] A student can't ask about a lesson not given to them.

**REQ-6.17: Bigger or smaller text in lessons** (Priority 1: must have; Gil, 2026-12-05, D-115)
In a lesson (and an exam), a student can make the text bigger or smaller with two buttons, **A−** and **A+**, in the lesson's top bar. Everything inside the lesson grows together: the text, the questions, the answer choices, hints and feedback, and pictures too (never wider than the lesson). The top bar and menus around the lesson stay as they are.

Claude's details, for Gil's approval:
- **Four sizes:** normal, bigger, bigger still and biggest (100%, 115%, 130% and 150%). Normal is the smallest, so text never goes below 15 pixels (REQ-12.9).
- **Remembered for the student:** the choice is saved with the student's account, so it is the same on any Chromebook and in every lesson until they change it.
- **Keyboard:** both buttons work with Tab and Enter, and a screen reader reads them as "Smaller text" and "Bigger text" (in the student's language).
- This is besides the browser's own enlarging (Ctrl and +), which still works.

*Acceptance criteria:*
- [ ] As a student in a lesson, press A+ three times: the lesson text, the question and its answers grow each time, up to the biggest size; A+ then does nothing more.
- [ ] Press A− until the normal size: A− then does nothing more.
- [ ] At the biggest size, nothing is cut off or overlaps, and the Check and Hint buttons can still be pressed.
- [ ] In a matching question, at every size, each line starts and ends at the items it connects (Gil, 2026-12-14; tools/test-match-lines.mjs).
- [ ] Leave the lesson, open another one, or sign in on another computer: the size is still the one chosen.
- [ ] Works the same in Hebrew, Arabic and English.

**REQ-6.18: Reading long passages aloud (trial)** (Priority 2: should have; Gil, 2026-12-14, D-137)
In a lesson marked for the trial, every long passage of text (more than about 5 lines) has a **🔊 Read aloud** button. The student presses it and hears the passage in the lesson's language, read by Google's speech service; a small player lets them pause it and go back. Questions, answers, hints and feedback are never read aloud.

Claude's details, for Gil's approval:
- **Which lessons:** lessons whose file says `read aloud: yes` (D-137). Since 2026-12-19 every lesson has it on the test site, except exams (Gil: "All lessons", D-142). The alpha site stays off until Gil says.
- **Long:** a text, note or solved-example block with at least 400 letters (about 5 lines in the lesson).
- **The sound is made once:** the first time anyone presses a passage's button, the sound is made and kept with that lesson version; everyone after that gets the same file. A new version of the lesson makes new sound. Teachers can press it in their own view of the lesson, so Gil can listen before students do.
- **Voices:** Hebrew, Arabic or English, by the lesson's language. Hebrew is read by Google's Charon voice (Gil, 2026-12-19, D-141).
- **Reading rules (D-141, D-145):** between paragraphs (and between the lines of a list) the voice pauses for 0.75 seconds (Gil, 2026-12-20). Brackets are read like commas, with a short pause. Hebrew words that the voice reads wrong go on one shared word list with the spelling to read (vowel marks); the fix applies in every lesson. Gil or a teacher reports a wrong word in one line; nobody reviews every passage. The lessons' text doesn't change.
- **Counted:** each press is counted per lesson, so after the trial we can see how much it was used.
- Students need earphones in class (Gil: they have them).

*Acceptance criteria:*
- [ ] In a lesson with `read aloud: yes`, a passage of 6 lines has a Read aloud button; pressing it plays the passage. A 2-line passage and the questions have none.
- [ ] A lesson without `read aloud: yes` has no Read aloud buttons.
- [ ] Pressing the same passage again, or as another student, plays at once (the sound was already made).
- [ ] In a Hebrew lesson, a passage with "(מוצק)" and "כגולות" is read by Charon, with a pause around the brackets and כגולות stressed on "גו".
- [ ] After a word is added to the list, the next press of a passage with that word makes new sound with the fix.

**REQ-6.19: A second way to show the course page (trial)** (Priority 2: should have; Gil, 2026-12-22, D-148)
Students said the course page would be easier to use with the summaries and course materials apart from the lessons. On the course page, a small switch at the top (next to the course title) changes between two views:
- **In order** (today's view, REQ-6.12): every lesson in order, with its practice, summary and materials under it.
- **Summaries at the end:** teaching lessons and their practice lessons in order; then a thin line, a small title "סיכומים" and all the summaries one after another; then a thin line, a small title "חומרי לימוד" and all the course materials one after another. Each part keeps the course order. Status (open, done, locked) is the same in both views.

Claude's details, for Gil's approval:
- **Starts in today's view;** the new view shows only for students who choose it (Gil). The choice is kept for the student (on any computer) and used for all their courses until they switch back.
- **Counted for Gil:** for each student and class, how many times the course page was opened in each view, and how many times the switch was pressed. Gil gets the numbers by class on request (counts only, no names); teachers don't see them (Gil). For each class the report also splits the students into three groups: **never pressed** the switch (probably didn't notice it), **tried it and went back** (the most telling group; also how many of them came back to a course page while the new view was on, so not a quick double press), and **kept it** (Gil, 2026-12-23).
- A part with nothing in it (for example, a course with no materials) isn't shown.

*Acceptance criteria:*
- [ ] A student who never touched the switch sees today's course page.
- [ ] After pressing the switch, the summaries and materials show at the end, each part under its title, and the teaching and practice lessons stay in order above them.
- [ ] The choice stays after signing out and back in.
- [ ] Each course-page visit is counted under the view that was shown.

**REQ-6.10: Each student sees questions up to their level** (Priority 2: should have)
A student sees only questions at or below their student level (REQ-5.18), and the lesson simply skips the others:
- level 1 student: level 1 questions only
- level 2 student: levels 1 and 2
- level 3 student: all questions

The lesson grade is calculated only from the questions the student received (Gil, Q-21). The teacher sees each student's level next to their grade. Students may notice that a friend got more questions; that is acceptable (Gil, Q-31).

*Acceptance criteria:*
- [ ] Signed in as a level 1 test student, the Archimedes lesson has no tungsten question and no ships question.
- [ ] As a level 2 student, you get the tungsten question but not the ships question.
- [ ] As a level 3 student, you get both.
- [ ] Nothing on the student's screen says that questions were skipped.

---

## 7. AI features (all Later, stage 2)

The MVP has no AI. The design must leave room for it. Gemini is preferred because the school has approved it. Before building any AI feature, Claude will prepare an estimate of its running costs for Gil to approve.

**REQ-7.1: AI grading options** (Priority: Later)
When assigning, the teacher chooses who checks open answers:
- (a) the teacher
- (b) AI grades, the teacher approves
- (c) AI grades and writes a comment, the teacher approves
- (d) AI grades and comments, without the teacher; the teacher can still look at the dashboard

*Acceptance criteria:*
- [ ] As a teacher, when assigning, choose each of the four options (a) to (d), and check that open answers are graded by the right person, with or without an AI comment.
- [ ] With option (b) or (c), no AI grade reaches the student before the teacher approves it.
- [ ] With option (d), the student gets the AI grade and comment, and the teacher still sees them on the dashboard.

**REQ-7.2: AI help and AI-suggested check-again questions** (Priority: Later)
The help line is in REQ-6.9. In addition, AI may suggest check-again questions (REQ-4.17) and explanations for right answers (REQ-4.28) for the creator to approve or change.

*Acceptance criteria:* to be written when this requirement is planned in detail.

**REQ-7.3: AI lesson suggestion** (Priority: Later)
A creator gives Evolora a document; Evolora suggests a complete lesson, which the creator reviews and improves. AI can also suggest improvements to existing lessons.

*Acceptance criteria:* to be written when this requirement is planned in detail.

**REQ-7.4: Audio transcription** (Priority: Later)
Audio answers are turned into text by AI (see REQ-10.5).

*Acceptance criteria:*
- [ ] As a student, record an audio answer: as the teacher, the grading page shows the recording and its text.

**REQ-7.5: Automatic translation of lessons** (Priority: Later)
A lesson can be translated into another language, and the translation reviewed by a person.

*Acceptance criteria:* to be written when this requirement is planned in detail.

**REQ-7.6: Teacher sees a student's answered lesson, with the AI conversations** (Stage 2)
From the student page (REQ-5.28) or the class dashboard, a teacher can open any lesson a student has worked on and see it as the student went through it: each question with the student's answers and attempts, the hints and solutions they got, the help tips they opened, and the full conversation they had with the AI help line (REQ-6.9) next to the question it was about. This helps the teacher understand what the student needs.

- Students are told, in the help line itself, that their teacher can read these conversations.
- Only the student's own teachers (and co-teachers of that class) can see them.

*Acceptance criteria:*
- [ ] As a student, answer a question wrongly and ask the AI help line about it. As that student's teacher, open the student's lesson: you see the wrong answer, the second attempt and the whole AI conversation, placed by that question.
- [ ] As a student, the AI help line says that the teacher can read the conversation.
- [ ] As a teacher of a different class, you cannot open this student's lesson.

**REQ-7.7: AI summary of a student's difficulties** (Stage 2)
When a student finishes a lesson in which they talked to the AI help line, the AI writes a short summary for the teacher: which questions the student asked about, what they found hard and what doubts they had. The summary appears on the student's card on the student page (REQ-5.28), with a link to the full conversations (REQ-7.6). A lesson without AI conversations gets no summary.

*Acceptance criteria:*
- [ ] As a student, finish a lesson after asking the AI help line about two questions. As the teacher, the student's card shows a short summary naming those two questions and what the student found hard, with a link to the conversations.
- [ ] As a student, finish a lesson without using the AI help line: no summary appears.
- [ ] The summary is written in the teacher's language.
---

## 8. Subjects and age groups

**REQ-8.1: Any subject, grades 7 to 12** (Priority 1: foundation)
Evolora is not tied to any subject. Lessons are tagged with a subject and a grade level (7 to 12). The pilot is 7th grade.

- **Test-only lessons (D-132):** a lesson or course marked "test only" may be for any grade from 1 to 12. It can be loaded only into the test site, never into a school site. This lets Gil try lessons for younger grades without opening them to schools.

*Acceptance criteria:*
- [ ] A creator can choose a subject from a list (or add a new one) and a grade from 7 to 12.
- [ ] On the test site, the course "מדעים לילדים" with its grade 3 lessons "מחזור הירח" and "כלבים: מזאב לחבר הכי טוב" can be given to a class. The same course is not on the alpha site.

---

## 9. Language and right-to-left support

**REQ-9.1: Interface in Hebrew, Arabic and English** (Priority 1: foundation)
All menus, buttons and messages are available in Hebrew, Arabic and English.

*Acceptance criteria:*
- [ ] Switching the interface language changes every menu and button to that language.
- [ ] No untranslated text appears in any screen.

**REQ-9.2: Right-to-left and left-to-right layout** (Priority 1: foundation)
In Hebrew and Arabic, the whole layout is right-to-left; in English, left-to-right.

*Acceptance criteria:*
- [ ] In Hebrew, menus, text alignment, progress bars and arrows run right-to-left.
- [ ] In English, they run left-to-right.

**REQ-9.3: Lesson content in its own direction** (Priority 1: foundation)
A lesson is displayed in its own language direction, whatever the interface language. Mixed text, such as English words or numbers inside a Hebrew sentence, displays correctly.

*Acceptance criteria:*
- [ ] A Hebrew lesson shown in the English interface is still right-to-left.
- [ ] A Hebrew sentence containing an English term and a number reads correctly.

**REQ-9.4: Choose interface language** (Priority 1: foundation)
A new person's interface starts in their browser's language, if it is Hebrew, Arabic or English, and in English otherwise. Each person can change their interface language at any time, without anyone's approval, and Evolora remembers it.

*Acceptance criteria:*
- [ ] A student switches to Arabic, signs out and in again, and still sees Arabic.
- [ ] On a computer whose browser is set to Arabic, a new student sees Arabic at first sign-in; with a browser set to French, they see English.

**REQ-9.6: Teacher changes a student's interface language** (Priority 3: later)
A teacher can change a student's interface language remotely, for example when a student is stuck in a language they don't read.

*Acceptance criteria:*
- [ ] A teacher changes a student's language to Hebrew; the next time the student opens Evolora, it is in Hebrew.

**REQ-9.5: Class language setting** (Priority: Later)
A teacher sets a class language and chooses whether students must use it or may choose. A student can be in classes with different required languages (for example, Science in Hebrew and English class in English); the class's language applies while the student is inside that class.

*Acceptance criteria:*
- [ ] With the language set to English and required, students see the English interface inside that class.
- [ ] The same student sees Hebrew inside their Hebrew-only Science class.

---

## 10. Privacy, safety and protection of minors

Most students are minors (12 to 18). During the pilot, not every privacy rule will be fully met, and no formal school approval is needed (decision D-13). The requirements below are the minimum. Full compliance comes before any wider release (REQ-10.6).

**REQ-10.1: Strangers see nothing** (Priority 1: foundation)
Anyone with a Google account can sign in (REQ-3.2), so a person who hasn't joined a class must see no lessons, classes, names or student work.

*Acceptance criteria:*
- [ ] A Google account that has never joined a class sees only the "enter class code" box.

**REQ-10.7: Alerting the system admin about attempts to guess class codes** (Priority 3: later)
Evolora tells the system admin when someone may be trying to guess class codes:
- when one person enters **more than 10 wrong class codes** (the point where they must wait 5 minutes, REQ-5.2), and
- when the number of wrong class codes in a week, across all of Evolora, is **more than twice the average of past weeks**.

The alert says who tried (their Google account), how many times and when. In stage 1 there is no admin page (D-47), so alerts are sent by email only, at most once a day; the weekly comparison starts after 4 weeks of use, so there is a fair average to compare with (Gil, Q-29).

**How it works (Gil, 2026-12-04, D-103):**
- **One person:** a person counts when they enter 10 wrong codes in a row and have to wait 5 minutes (REQ-5.2). Each wait counts once; a person who waits twice is listed with 2 waits and both times.
- **The email:** one email each morning at about 07:00 (Israel time) to the system admins, listing everyone who had to wait since the last email (name, Google account, how many waits and when), and the weekly alert when there is one. No email on a quiet day.
- **The weekly comparison:** a week runs from Sunday to Saturday (Israel time). On the first morning after a week ends, Evolora compares its wrong codes with the average of all earlier weeks since the alerts were switched on, once there are at least 4 earlier weeks. A week needs **at least 10 wrong codes** to be reported, so a few typing mistakes after quiet weeks don't set it off (Gil, 2026-12-04).
- **Email only** for now; an admin page for alerts can come with the stage 2 admin screens.
- Once an alert is emailed, Evolora deletes its record of who tried; only the weekly counts (numbers, no names) are kept.

*Acceptance criteria:*
- [ ] On the test site, a test student enters 10 wrong codes in a row and has to wait; the next morning's email to the system admin names that student, with their Google account, 1 wait, and the time.
- [ ] On a morning after a day with no waits (and no weekly alert), no alert email arrives.
- [ ] With made-up numbers on the test site (an average of 20 wrong codes a week, then 45 in one week), the system admin gets the weekly alert in the next morning's email.
- [ ] After weeks with no wrong codes, a week with fewer than 10 gives no weekly alert.

**REQ-10.8: Terms of use** (Priority 1: must have; Gil, Q-46)
Evolora has short **terms of use**, written in plain language in Hebrew, Arabic and English, that say what Evolora records about students and teachers, who can see it, and how long it is kept. They include, as each feature arrives:
- **Answers and grades**: every answer, attempt, hint and solution seen, and every grade and teacher comment. Only the student and their class's teachers see them (REQ-10.3).
- **Audio recordings** (Gil, 2026-11-25): students' recorded answers (REQ-6.6) and teachers' recorded comments (REQ-5.13). Only the student and their class's teachers can listen to them. They are kept until the end of the school year and then deleted, or turned into text and deleted sooner (REQ-10.5).
- **Time on lessons and time away** (Gil, 2026-11-25): total and net time per lesson, and how many times and for how long the student was away (REQ-5.33). Evolora never knows what else the student did while away.
- **Conversations with the AI help line** (stage 2): the student's class teachers can read them (REQ-7.6).
- **Teachers' daily email** (Gil, 2026-12-04, REQ-5.31): teachers get a daily email summary of their classes, which includes students' names; each teacher gets only their own classes' summary and can turn it off (terms version 0.3).
- **Where the data is kept**: on Google Cloud in Israel (REQ-10.4). No advertising, and student data is never sold or shared outside the school.

How people see and agree to them:
- On first sign-in, before anything else, Evolora shows a short summary, a link to the full text and an **"I agree"** button. Nobody can use Evolora without agreeing.
- When the terms change, everyone sees the new summary and agrees again at their next sign-in.
- A **"Terms of use"** link at the bottom of every page opens the full text at any time.

Claude drafts the text for Gil to edit and approve. A lawyer checks it before Evolora is used beyond the pilot (REQ-10.6). For the pilot, the school also sends parents a short letter (Claude drafts it) explaining Evolora and what it records.

*Acceptance criteria:*
- [ ] Sign in for the first time with a new test student: the terms summary and the "I agree" button appear before anything else, and nothing else can be opened until you agree.
- [ ] Agree, sign out and sign in again: the terms don't appear again.
- [ ] Claude loads a changed version of the terms: at the next sign-in, the test student must agree again.
- [ ] The "Terms of use" link at the bottom of any page opens the full text, in the language Evolora is shown in.
- [ ] The full text has a part about audio recordings and a part about time measurement.

**REQ-10.2: Private messages** (Priority 3: later)
See REQ-5.16. Messages are visible only to the student and that class's teachers.

*Acceptance criteria:*
- [ ] See the acceptance criteria of REQ-5.16.

**REQ-10.3: Students cannot see each other's work** (Priority 1: foundation)
See REQ-3.4.

*Acceptance criteria:*
- [ ] See the acceptance criteria of REQ-3.4.

**REQ-10.4: Data stored in a safe place, with a backup protocol** (Priority 1: foundation; protocol approved by Gil 2026-12-01, D-95)
Student data is stored on Google Cloud in its Israel (Tel Aviv) region. On the **real site**, from the day its database is created, and before any real student uses it:
1. **Daily backups** of the database, each kept for **14 days**, in Israel.
2. **Point-in-time recovery**: the database can be brought back to any minute of the last 7 days, for example to undo a mistake noticed the next day.
3. **Delete protection**: the database cannot be deleted by one wrong click; turning the protection off is a separate, deliberate step.
4. **A weekly copy in a separate place**: once a week, a full copy of the database and of the files (pictures and recordings) goes to a separate storage area in Israel that only Gil can open, so one mistake or one broken account cannot destroy both. Each weekly copy is kept for 2 weeks. This also meets the Ministry of Education's rule that backups are kept "separately from the system".
5. **Deleting a file is final** (Gil): a deleted picture or recording cannot be brought back. Google's "soft delete" for files is turned off. A deleted file disappears from the weekly copies too, within 2 weeks, when those copies expire. Google still keeps several copies of every file that has not been deleted, against hardware failure.
6. **A restore test** at the start of each school term: Claude restores the latest backup into a temporary database, checks that it is complete, deletes the temporary copy, and writes a short report for Gil.
7. **A check that backups really run**: every week, Evolora checks that a new backup exists; if not, Gil gets an email.
8. A short written **backup and restore procedure** (what is backed up, where, for how long, how to restore, who may restore), as the Ministry asks.

The test site keeps only Google's own short history, because it holds only made-up data.

*Acceptance criteria:*
- [ ] Claude shows Gil, in the Google Cloud console of the real site, where the data is stored, the list of daily backups from the last 14 days, and that point-in-time recovery and delete protection are on.
- [ ] Claude shows Gil the separate storage area with last week's copy.
- [ ] After a restore test, Gil gets a short report: the date, what was restored, and that it was complete.
- [ ] If a backup is missing (Claude can simulate this on the test site), Gil gets an email within a day.
- [ ] The backup and restore procedure is in the project and Gil has read it.
- [ ] A picture or recording deleted on the real site cannot be found or restored the next day, and is gone from all weekly copies within 2 weeks.

**REQ-10.5: Keeping audio recordings** (Priority: Later)
Audio recordings are kept until the end of the school year (end of July) and then deleted, or transcribed to text by AI and deleted sooner. The choice depends on AI costs.

*Acceptance criteria:*
- [ ] On the test site, with the date set after the end of July, recordings from the past school year are deleted, and the grading page says the recording was deleted.

**REQ-10.6: Full privacy compliance** (Priority: Later)
Before Evolora is used beyond the pilot, it must meet Israeli privacy law and Ministry of Education rules for student data.

*Acceptance criteria:* to be written when this requirement is planned in detail.

---

## 11. Platform, hosting and scale

**REQ-11.1: Web app for Chromebooks and laptops** (Priority 1: foundation)
Evolora is a website. It works on school Chromebooks and on Windows and Mac laptops and computers, in the latest versions of **Google Chrome, Microsoft Edge, Mozilla Firefox and Apple Safari** (Safari is on Mac only). This replaces "Chrome only" (Gil, 2026-11-27, D-84), so that Evolora meets the Ministry of Education's compatibility standard (at least three browsers; see `docs/moe-approval-steps.he.md`, section 12.6). Older browser versions, and browsers not on this list, show a short message, in the person's language, suggesting one of the four browsers. "Latest versions" means versions from about the last year, so a school computer that updates a little late still works (D-88). Phones are not supported yet; they may come later, if needed.

*Acceptance criteria:*
- [ ] Every screen works on a school Chromebook, at its normal screen size, without zooming.
- [ ] On a Windows laptop, every screen works in Chrome, Edge and Firefox, including recording an audio answer, playing it back, and writing a formula.
- [ ] On a Mac, every screen works in Safari and Chrome, including recording an audio answer and playing it back.
- [ ] An audio answer recorded in one browser (for example Safari) plays for the teacher in any other (for example Chrome on a Chromebook), and the other way round.
- [ ] The teacher's live class dashboard and the time spent on lessons work the same in all four browsers.

**REQ-11.2: Cloud hosting and own web address** (Priority 1: foundation)
Evolora runs on Google Cloud (Firebase) and is reached at **evoloraedu.org**.

*Acceptance criteria:*
- [ ] Typing evoloraedu.org in any of the four browsers opens the Evolora sign-in page.
- [ ] The browser shows the address as secure (padlock icon).

**REQ-11.3: Pilot size** (Priority 1: foundation)
Evolora supports 5 teachers and 120 students, with at least one full class of 30 students working at the same time. It can grow later.

*Acceptance criteria:*
- [ ] With 30 students working in the same lesson at once, pages still open quickly (see REQ-12.1).

**REQ-11.4: Ready to run as several separate sites** (Priority 1: foundation; Gil, 2026-11-27, D-83)
Evolora is built so that the same code can run as several **separate sites**, each with its own web address and its own data. Examples: a site for Israeli schools that meets the Ministry of Education's rules, a general site for everyone else, and later sites for other countries' ministries of education. Setting up a new site means changing only that site's **settings**, not the code. Each site's settings say:
- its web address and name;
- where its data is kept (which country and cloud region);
- how people sign in (for example ordinary Google accounts, school Google accounts, or a ministry's own sign-in);
- its terms of use, and whether parents' consent is needed;
- which features are on, for example audio recordings and AI;
- its languages.

Students' and teachers' data never moves between sites. Lessons are open content (D-5), so they may later be shared between sites; how is decided separately. Only the readiness is built now; the second site itself is set up only when Gil decides (see `docs/moe-approval-steps.he.md`, section 13).

*Acceptance criteria:*
- [ ] Claude sets up a second, empty test site from the same code by changing only its settings. Gil opens it at its own address and signs in.
- [ ] Nothing from the first test site (classes, students, answers) appears on the second site, and nothing from the second site appears on the first.
- [ ] Turning audio recordings off in the second site's settings removes the "record an answer" option there, and the first site still has it.

---

## 12. Quality: speed, reliability, accessibility

**REQ-12.1: Speed** (Priority 1: foundation)
On the school network, pages open within 3 seconds and answers are checked within 1 second.

*Acceptance criteria:*
- [ ] During a class session, no page takes noticeably longer than 3 seconds to open.

**REQ-12.2: No lost work** (Priority 1: foundation)
An answer is saved as soon as the student submits it. If the internet connection drops, the student sees a clear message, and nothing already submitted is lost.

*Acceptance criteria:*
- [ ] Turning off Wi-Fi in the middle of a lesson shows a message; after turning it back on, the student continues without losing answers.

**REQ-12.3: Basic accessibility** (Priority 1: foundation)
Text is readable, colours are not the only way information is shown (status colours also have a label or icon), and main actions work with the keyboard. Lesson text is real text (not pictures of text), so the Chromebook's built-in **"Select to speak"** can read it aloud for students who struggle with reading. Teachers are told about this in their guide.

*Acceptance criteria:*
- [ ] Each status colour on the dashboard also shows a word or icon.
- [ ] With "Select to speak" turned on, a student selects a paragraph of a Hebrew lesson on a Chromebook and hears it read aloud; the same works in Arabic and English.
- [ ] The teachers' guide explains how to turn on "Select to speak".

**REQ-12.9: Accessibility checks and fixes, level AA** (Priority 1: foundation; Gil, 2026-11-27, D-86)
To meet the Ministry of Education's accessibility procedure (Israeli standard 5568, based on WCAG 2.0 levels A and AA; see `docs/moe-approval-steps.he.md`, section 12.8), every screen of Evolora is checked automatically for accessibility problems, in all four browsers (REQ-11.1), as part of the automatic tests. Everything the check finds is fixed, in particular:
- **colour contrast:** text and buttons stand out clearly from their background (at least 4.5 to 1 for normal text);
- **font size:** text is at least 15 pixels, and can be enlarged to 200% without anything being cut off or overlapping;
- **keyboard use:** everything can be done with the keyboard alone, in a sensible order, the focused item is clearly marked, and the keyboard never gets stuck;
- **labels:** every field and button has a name that a screen reader reads aloud;
- **error messages:** a screen reader reads them aloud, and they say what to fix.

No "accessibility toolbar" or plug-in is added; the fixes are in Evolora itself. Not yet included (later, separate decisions): image descriptions and audio transcripts in lessons, plural forms instead of slashes in Hebrew texts, the accessibility statement page, and a screen-reader check by a person.

*Acceptance criteria:*
- [ ] Claude gives Gil a short report, in plain language, listing every screen checked in each of the four browsers, with no remaining level A or AA problems.
- [ ] Gil opens a lesson, answers a question and moves to the next one using only the keyboard (Tab, Enter, arrows), and always sees where he is.
- [ ] Gil enlarges the page to 200% (Ctrl and +) on the lesson page and the teacher's class page: everything can still be read and used, and nothing overlaps.
- [ ] Leaving a required field empty and pressing save shows an error message next to the field, and the Chromebook's screen reader (ChromeVox) reads it aloud.
- [ ] If a later change brings back an accessibility problem, the automatic tests fail and say which screen.

**REQ-12.10: Accessibility statement** (Priority 1: foundation; Gil, 2026-11-27, D-87)
Evolora has an **accessibility statement** page in Hebrew, Arabic and English, as the Ministry of Education's accessibility procedure and Israeli law ask (see `docs/moe-approval-steps.he.md`, section 12.8). The text is in `terms/accessibility.he.md`, `terms/accessibility.ar.md` and `terms/accessibility.en.md`: Claude drafts it, Gil approves it, and Claude loads it, the same way as the terms of use (REQ-10.8). It says honestly how far Evolora meets the standard today, what is still being improved, known limits, how to use the computer's own accessibility tools, and how to contact the accessibility coordinator. The page shows in the person's language and can be opened **without signing in**. A link to it, **"Accessibility"**, is at the bottom of every page, next to "Terms of use", including the sign-in page and the "please use another browser" message. The statement is updated whenever the accessibility of Evolora changes (for example after REQ-12.9).

*Acceptance criteria:*
- [ ] Every page, including the sign-in page, has an "Accessibility" link at the bottom.
- [ ] The link opens the statement in the page's language (Hebrew, Arabic or English), without signing in.
- [ ] The statement shows the coordinator's name, email and reply time, and the date it was last updated.
- [ ] The link can be reached and opened with the keyboard alone.

**REQ-12.7: One design language** (Priority 1: foundation)
All screens share one **design language** (in Hebrew: שפה עיצובית): colours, fonts, icons, spacing and the look of buttons and cards. Claude proposes it, with mockups Gil can click through, and Gil approves it before the screens are built (D-38).

**The Four elements look** (Gil, 2026-12-05, D-114; this was future idea 7). Gil chose it from four clickable demos (warm and friendly, playful, scientific, four elements), kept in `docs/look-demos/`. It replaces the first teal look, because that one looked like many AI apps.
- **Feeling:** warm and friendly. Students and teachers share one look; students' screens are a little livelier (bigger titles, more colour), teachers' screens stay tidy.
- **Colours:** a warm stone background with white cards. The four elements each have a colour: **fire** (red-orange), **earth** (olive), **air** (teal) and **water** (blue). A thin stripe of the four colours runs under the top bar on every page. Buttons, links, progress bars and highlights take the colour of the class element (REQ-5.37); a class with no element uses dark ink. Status colours on the dashboard (red, orange, yellow, green) stay as they are, always with a word (REQ-12.3).
- **Logo:** a sprout with four leaves, one per element, in softer versions of the four colours that sit well together (colouring 8 of the demos). A designer may polish it later.
- **Fonts:** **Varela Round** for Hebrew and English, **Tajawal** for Arabic. Both are free and rounded, easy for 12-year-olds to read. Text stays at least 15 pixels (REQ-12.9).
- **Shapes:** rounded cards, round (pill) buttons, round icons for the elements (a flame, a mountain, wind lines, a drop).
- **The student's home page** shows all four elements side by side, with the student's own class element marked "My class".
- **One place:** all colours, fonts and shapes are set in one place, so the whole look can be changed later without changing how anything works.

*Acceptance criteria:*
- [x] Gil has approved the design language from mockups (2026-12-05).
- [ ] The student and teacher screens look like parts of the same product, in Hebrew, Arabic and English.
- [ ] On the test site, every page has the sprout logo, the four-colour stripe under the top bar and the stone background.
- [ ] Hebrew and English text is in Varela Round, Arabic text in Tajawal.
- [ ] As a student, the home page shows fire, earth, air and water, with "My class" on the student's own class element.
- [ ] Everything works exactly as before: the same buttons, in the same places, doing the same things.
- [ ] The automatic accessibility check (REQ-12.9) still finds no contrast problems on any screen.

---

**REQ-12.4: Test site** (Priority 1: foundation)
There is a separate test site, with made-up data only, where Gil checks every new feature before it goes to the real site (decision D-18).

*Acceptance criteria:*
- [ ] The test site has its own address and clearly shows a "TEST SITE" banner on every screen.
- [ ] Nothing done on the test site appears on the real site, and the other way round.

**REQ-12.5: Switching users on the test site** (Priority 1: foundation)
On the test site only, Gil can switch between made-up test users (for example, "Test Teacher 1" or "Test Student 3") with one click, without signing out. This lets Gil see each screen as each role. Gil's own Google accounts can also be used.

*Acceptance criteria:*
- [ ] On the test site, a "Switch user" menu lists the test users with their roles.
- [ ] Choosing a test user shows Evolora exactly as that person would see it.
- [ ] The "Switch user" menu doesn't exist on the real site.

**REQ-12.8: Students-only test address** (Priority 1: foundation)
A second address for the test site lets a student test Evolora and look for bugs without being able to act as a teacher (D-71). It shows the same test data, but its "Switch user" list has only the test students, and it has no Google sign-in. It opens in Hebrew, whatever the browser's language; the language can still be changed.

**Closed (Gil, 2026-11-26):** the students-only test address is closed and shows "Site not found". Deploying to the test site must leave it closed (deploy only the full address). To open it again, Claude deploys it again, at Gil's request.

*Acceptance criteria:*
- [ ] At https://evolora-test-students.web.app, in a browser that has never opened it (for example, an English one), the page is in Hebrew.
- [ ] At https://evolora-test-students.web.app, the sign-in page lists Test Student 1 to 7 and no teachers, and has no "Sign in with Google" button.
- [ ] Choosing a test student there shows Evolora as that student, with the same classes and work as on the full test site.
- [ ] At https://evolora-test.web.app, everything works as before, including switching to Test Teacher 1 and 2.

**REQ-12.6: Ready-made test data** (Priority 1: foundation)
The test site can be filled with a standard set of test data with one command, by Claude: test teachers, test students, a test class, the particle model lesson, the Archimedes lesson with its two practice lessons, the circles lesson and the circles practice lesson, with their two demo courses (`courses/circles-demo.md`, `courses/density-demo.md`). It can be reset to that state at any time.

**Two teachers, two subjects (Gil, 2026-11-26):**
- Test Teacher 1 is shown as **"Math and Science teacher"** and teaches the test class "Test Class 7A" (test students 1 to 6), in Hebrew, with the density and circles courses.
- Test Teacher 2 is shown as **"English teacher"** and teaches a second test class, "Test English 7A" (test students 1 to 3), whose class language is English (REQ-9.5), with the English course (`courses/english-present-tenses.md`) and a **Test course** (`courses/test-course.md`): one test lesson with an easy multiple-choice question and one open question, "What is your name?", for quickly trying out grading, marking up and sending back (Gil, 2026-12-01).
- So test students 1 to 3 are in both classes, and see Math and Science in Hebrew and English in English.
- Test Teacher 1 also teaches **"כיתה ג' לבדיקה"** (Test Class 3), with one student, **"תלמיד צעיר"** (Test Student 8, level 1, in no other class), and the test-only course "מדעים לילדים" (Gil, 2026-12-12, D-132).

**A test system admin (2026-11-28, D-93):** "Test Admin" (admin@evolora.test) is a system admin (REQ-2.2) in no class, so Gil can try the comments inbox (REQ-4.27). Like the test teachers, it has its own password and is not on the students-only address. **Comment emails on the test site (2026-12-01, D-94):** Gil's own account is also a system admin on the test site, so the comment emails reach Gil; made-up `.test` addresses like Test Admin's are never emailed. A reset keeps both.

**Test Student 5 comes with finished work (Gil, 2026-11-25):** after every reset, Test Student 5 has finished the Archimedes teaching lesson and the circles teaching lesson, so Gil can try grading without filling in answers first.
- The answers are chosen at random on each reset: some right on the first attempt, some on the second, some wrong.
- Written answers are filler text ("lorem ipsum"); the audio answer is a short test recording.
- The written and audio answers wait for the teacher to grade them.

*Acceptance criteria:*
- [ ] After a reset, the test site has the same test users, class and lesson as before, and no leftover answers, except Test Student 5's.
- [ ] After a reset, Test Teacher 1 sees Test Student 5's written and audio answers in the Archimedes and circles teaching lessons waiting to be graded, and the class dashboard shows Test Student 5 has finished both lessons.
- [ ] After a second reset, Test Student 5's answers are different.
- [ ] The test students include at least one student at each level (1, 2 and 3), so REQ-6.10 can be checked.
- [ ] After a reset, the "Switch user" list shows "Math and Science teacher" and "English teacher".
- [ ] As Test Student 1, the home page shows two classes: Test Class 7A in Hebrew, and Test English 7A, whose pages and English lessons are in English.
- [ ] As the English teacher, the class Test English 7A has test students 1 to 3 and the English course.

## 13. Out of scope for now

- Phone apps
- Student-to-student communication
- Parents' access
- Payment of any kind

---

## 14. Open questions

### Still open

| # | Question | Notes |
|---|---|---|
| Q-48 | Parents' letter (REQ-10.8): a notice, or a consent form? | Gil is asking the school (2026-11-26): did parents sign the Ministry's general consent for digital tools in the parents' portal, and how does the school treat a tool the Ministry hasn't approved? Voice recordings may need parents' consent (research, docs/moe-approval-steps.he.md section 7.1). **Later (Gil, 2026-12-05, D-107): not needed for stage 1.** |

### Answered (2026-12-03)

| # | Question | Answer |
|---|---|---|
| Q-49 | A lesson done for class A, later given by class B: done again, or counts for both? | Counts for both; both classes' teachers see the work (Gil). (REQ-5.6, D-100) |
| Q-47 | Suggested level changes: when? | One level at a time, for three reasons: the average of the last 4 lessons in the top or bottom 10% of the class; 2 lessons ahead of or behind the class average in a course; among the 10% with the most red flags in the last 4 weeks (down). Reasons that disagree give a red flag instead of a suggestion. Evolora writes the reasons and never changes a level by itself. (REQ-5.18, D-98) |

### Answered (2026-11-20)

| # | Question | Answer |
|---|---|---|
| Q-14 | Lessons on GitHub? | Yes. The original Word files stay out of GitHub once converted (they also contain images without permission). |
| Q-15 | Who may sign in? | As proposed: anyone with a Google account may sign in, but sees nothing until joining a class; under-13 Gmail accounts through Family Link are acceptable. (REQ-3.2, 10.1) |
| Q-16 | "Creator" or "builder"? | Creator for the person, lesson builder for the editing screen (stage 2). |
| Q-17 | Hebrew and Arabic spelling of the name | OK. The name stays Evolora (D-27). |
| Q-18 | Marks for a correct 2nd attempt? | Half. Also: the teacher chooses whether students see grades; by default hidden for teaching lessons, shown for practice lessons and exams. (REQ-6.3, 5.22) |
| Q-19 | Check-again question tries? | Two attempts, like the original question. (REQ-4.17) |
| Q-20 | The help line before AI? | In the demo, written help tips in the lessons instead of AI. (REQ-6.15) |
| Q-21 | Levels | Per class; a teacher's change stays until the teacher changes it again; Evolora keeps suggesting (weakest 10% lower, strongest 10% to level 3); the teacher sees levels on the dashboard. (REQ-5.18, 6.10) |
| Q-23 | Practice lessons | New questions on material already taught; no new material. (REQ-4.20) |
| Q-27 | More support for individual progress | Agreed: progress map and "not yet mastered" list in the MVP, the nudge later. (REQ-5.24 to 5.26) |
| Q-29 | Class-code guessing alerts | On the admin's page and by email at most once a day; weekly comparison after 4 weeks. (REQ-10.7) |
| Q-30 | Exams | As proposed, but instead of "no time limit": the teacher can set a time window and lock everything else during it. (REQ-4.26, 5.23) |
| Q-41 | Status colour order | Red, then orange (behind), then soft yellow (past due). (REQ-5.10) |
| Q-4 | Status colours | Red = open red flag; orange = behind the class; **soft yellow = past due date**; green = everything else; a star for students ahead. (REQ-5.10) |
| Q-32 | Teacher's home page | Class cards with what needs attention, and a teacher "To do" list. (REQ-5.27) |
| Q-33 | Class dashboard | One table per class, with − and + to change levels and a suggested change when the average is well above or below the level. (REQ-5.10) |
| Q-34 | Student page | As proposed, plus − and + for the level, messaging the student, and private teacher notes the student can't see. (REQ-5.28) |
| Q-35 | Hard questions | Success rate for every question. (REQ-5.29) |
| Q-36 | Live view | Later. (REQ-5.30) |
| Q-37 | Notifications | Inside Evolora, plus an optional daily email. (REQ-5.31) |
| Q-42 | Priority of teacher tries a lesson | Priority 2: should have (Gil, 2026-11-23). (REQ-5.32) |
| Q-43 | Shortcuts while trying | Like a student, plus Skip and Show answer buttons. (REQ-5.32) |
| Q-44 | Time on lesson | Total and net time, times away and time away. Away = tab not in front, or no use for 2 minutes (a playing video counts as use); every time away counts; "away a lot" above a number the teacher sets (default 5) gives a sign and a red flag; stage 2 (Gil, 2026-11-25). (REQ-5.33) |
| Q-45 | Sent back for corrections | Counted per lesson and per course; warning above a number the teacher sets (default 10 in a course); priority 2 (Gil, 2026-11-25). (REQ-5.34) |
| Q-46 | Terms of use | Claude drafts, Gil approves, a lawyer checks before wider use; "I agree" at first sign-in and when the terms change; a letter to parents from the school for the pilot; priority 1 (Gil, 2026-11-25). (REQ-10.8) |
| Q-38 | Level suggestions | Average of the last 4 weeks, after at least 5 graded lessons. (REQ-5.18) |
| Q-39 | Exporting grades | The school uses Smart School; a CSV download is enough. (REQ-5.11) |
| Q-40 | Devices | Chromebooks and Windows and Mac laptops, in Google Chrome only; other browsers (Edge, Safari) are blocked for now with a "please use Chrome" message; phones much later, maybe never. Level suggestions confirmed. (REQ-11.1, 5.18) |
| Q-40 (update) | Browsers | Changed on 2026-11-27: Chrome, Edge, Firefox and Safari, latest versions; phones still later (Gil, D-84). (REQ-11.1) |
| Q-31 | Follow-ups: check-again and grade; fewer questions; exam end; Chromebook lock | Check-again questions don't change the grade; fewer questions than a friend is OK; answers are submitted automatically at the end of the exam window, with a timer the teacher can turn on or off and a notice before the end; the school's Google Admin allows only Evolora's address during exams, and Evolora locks itself to show only the exam. (REQ-4.17, 6.10, 5.23) |
| Q-26 | Extra practice questions? | Accepted as proposed: the creator marks extra practice questions, which are asked only until the student reaches the minimum; other questions are always asked; check-again answers count; open and audio answers don't; running out means moving on with a red flag to the teacher. (REQ-4.21) |
| Q-24 | Minimum questions per topic: who sets it, and what does it mean? | The teacher sets it when assigning; the creator gives a default (3 for the circles lesson, 1 for Archimedes). The student moves on to the next topic once they answer the minimum correctly. (REQ-4.21, 5.9) |
| Q-25 | A type-a-number question? | Yes. All of Gil's calculation questions in the circles lesson are typed in; one digit after the decimal point is enough. (REQ-4.22) |
| Student screens (2026-11-22) | Home page, joining, class page, course page, course orders, open courses, language | Class cards with a "To do" list; open courses in stage 2; 7-character class codes with a check character and a 5-minute pause after 10 wrong tries; joining needs no approval, only the teacher removes students; class page sections down to archived courses; locked lessons greyed out with titles; three course orders with "any order" not recommended; any lesson can be opened early for chosen students; 0 or more practice lessons per teaching lesson; courses as course files in stage 1; browser language first. (REQ-5.2, 5.8, 6.1, 6.7, 6.11 to 6.14, 9.4, 9.6) |
| Q-28 | The "16." in Gil's message? | A typing mistake; nothing to add. |
| Q-22 | When to build each feature? | When the requirements are finished, Claude gives Gil a list of all features with suggested priorities, and Gil sets each one to one of 3 priority levels. (Roadmap, D-26) |
| Q-18 (part) | Attempts with hints? | 2 attempts for multiple choice. After the 1st wrong attempt, a hint; after the 2nd, the full solution and a check-again question. (REQ-4.16, 6.3) |
| Q-19 (part) | When is the check-again question asked? | Right away, after the full solution. (REQ-4.17) |
| Q-20 (part) | Does asking for help lower the grade? | No. (REQ-6.3, 6.9) |
| Q-21 (part) | Grade from which questions? | Only the questions the student received. (REQ-6.3, 6.10) |
| Q-1 | Which open licences? | CC BY-SA 4.0 for lessons, AGPL-3.0 for code. (REQ-1.1, D-5) |
| Q-2 | What does "private course" mean? | Unlisted: not in the course library; its lessons stay open. (REQ-4.10, D-12) |
| Q-3 | Student's choice: all lessons or some? | All of them, in any order. (REQ-5.8) |
| Q-5 | Redo: latest or best grade? | Latest. (REQ-6.5) |
| Q-6 | Open and audio questions in public courses? | Audio questions are skipped; written answers allowed for practice, not graded. Not MVP. (REQ-6.7) |
| Q-7 | Student in two classes with different required languages? | Possible (for example, Science in Hebrew, English class in English). Not MVP. (REQ-9.5) |
| Q-8 | Hosting? | Google Cloud. (REQ-11.2, D-10) |
| Q-9 | Web address? | **evoloraedu.org**, bought at Cloudflare. (REQ-11.2, D-14) |
| Q-10 | School approval before the pilot? | Not needed for now. (D-13) |
| Q-11 | First lesson? | "Density: Archimedes and his discovery", in the lessons_drafts folder. |
| Q-12 | Image rights? | All images in the Archimedes lesson are AI-generated, except the Renaissance woodcut from Wikimedia Commons. Every image must record its source, like Wikipedia. (REQ-4.15, D-20) |
| Q-13 | Questions inside the lesson? | Yes: add questions during the lesson, move the simulation and the videos into the lesson itself, and develop the lesson together in an Evolora lesson file (now lessons/archimedes-density-teaching-he-1). |
| D-Q1 | First admin's school account? | School Google sign-in needs Ministry of Education approval, so the pilot uses regular Google accounts instead. (REQ-3.2, D-19) |
| D-Q2 | Separate test site? | Approved. Created as Firebase project evolora-test. (REQ-12.4, D-18) |
| D-Q3 | Email invites? | Approved: a free email service sending from noreply@evoloraedu.org (Milestone B). |
| D-Q4 | Test accounts? | Approved, with a one-click user switcher on the test site; Gil's own Google accounts can also be used. (REQ-12.5, REQ-12.6) |
