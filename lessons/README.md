# Lesson files

Each folder here holds one lesson in **lesson file** form: a plain-text version of the lesson, block by block, written with Claude before the lesson goes into Evolora. Claude loads these files into the test site and, after Gil checks them, the real site (REQ-4.24).

Pilot teachers write lessons with the **lesson-writing kit** in [teacher-kit](teacher-kit) (REQ-4.25). Whenever this format changes, the kit is updated too.

## How a lesson file is written

**Folder names** (Gil, 2026-11-22, 2026-11-26 and 2026-12-05, D-81, D-112): each lesson folder is named `<topic>-<type>-<language>-<number>`: the type is `teaching`, `practice`, `exam`, `summary` or `materials`, matching the lesson's type, and the language is the two-letter code of the language the lesson is written in (`he`, `ar` or `en`, the same as its `language:` line), all in lowercase English with dashes. **Numbering always starts from 1**, even when the lesson is the only one of its type on the topic: for example `circles-teaching-he-1`, `circles-practice-he-1`, `circles-practice-he-2`, `circles-exam-he-1`, `present-tenses-practice-en-1`. Lessons on the same topic share the topic part, so they sit together. The lesson check refuses a folder whose name doesn't match its type or language, or has no number.

The top of the file has the lesson details (title, language, subject, grade, creator, licence, type: teaching lesson, practice lesson, exam, summary lesson or teaching materials, REQ-4.20, and the default minimum questions per topic, REQ-4.21, except in exams, summaries and teaching materials). An optional `level: 2` or `level: 3` gives the whole lesson a level (REQ-4.32, D-109): only students at that level or above get it, unless the teacher gives it to them by name; with no level line the lesson is level 1, for everyone. A leveled lesson's questions are at its level or above, and each topic's minimum counts the questions at the lesson's level. Exams have no level. Practice lessons go by their own level, not their teaching lesson's. The creator is the teacher's real name only if the teacher agreed to be named; otherwise `creator: מורה אנונימי/ת` (`Anonymous teacher` in English lessons), because lesson files are public (D-79). A lesson or course marked `test only: yes` in its details goes only to the test site, never to a school site, and may be for any grade from 1 to 12; every other lesson is for grades 7 to 12 (REQ-8.1, D-132). A course that lists a test-only lesson must be test only too.

**Reading aloud** (Gil, 2026-12-14, REQ-6.18, D-137): an optional `read aloud: yes` line in the details gives every long passage in this lesson (about 5 lines or more) a 🔊 Read aloud button. Every lesson has it, except exams (Gil, 2026-12-19, D-142): exams are never read aloud, so an exam's passages can't be heard before it opens.

**Tags and a short description** (REQ-4.39, D-123): right after the title, a `description:` line says in one or two sentences what the lesson teaches, and a `tags:` line gives a few words separated by commas, both in the lesson's language, for example `tags: חמצן, גזים, אוויר, נשימה`. They are used to find the lesson in the course editor (REQ-4.38). The lesson check warns when one is missing. Changing only these two lines doesn't make a new version of the lesson.

A heading like `# [TOPIC 2: name]` starts a new topic (REQ-4.21). Every block after it, until the next topic, belongs to that topic.

Each block starts with a heading in square brackets, matching the block types in REQ-4.2:

| Heading | Block |
|---|---|
| `[TEXT]` | Text |
| `[NOTE BOX]` | Highlighted side note |
| `[QUOTE]` | A quotation, such as a verse from the Bible, shown in a classic Hebrew font: the quoted words, then a `- source:` line (D-54) |
| `[IMAGE]` | Image, with `file`, `caption` and `source` lines (REQ-4.15) |
| `[TABLE]` | Table |
| `[FORMULA]` | Formula |
| `[VIDEO]` | YouTube video: `link`, `title`, `source` (the channel), optional `start` and `end` times like `1:20`, and optional `subtitles` with a language code (`he`, `ar`, `en`) to start the video with subtitles in that language, for a video in another language (REQ-4.23, D-124) |
| `[AUDIO]` | Audio link or file |
| `[SIMULATION]` | Simulation link, with instructions for the student |
| `[LINK LIST]` | Further-reading links |
| `[QUESTION: multiple choice]` | Choices marked `(✔)` are correct |
| `[QUESTION: open]` | Includes `Grading instructions` for the teacher |
| `[QUESTION: audio]` | Recorded answer (up to 30 seconds, D-67), with `Grading instructions` |
| `[QUESTION: drag and drop]` | Word cards placed on spots on an image (REQ-4.12, D-70). Lines: `- file:` (in the `images` folder), `- caption:`, `- source:`, then one `- Spot: 30% 45% | card text` per spot (across, then down, in percent of the image, measured from the top left), optional `- Extra card: text` lines for cards that fit nowhere, then `- Hint:`, `- Solution:` and `- Why it's right:` as in multiple choice. Checked automatically: the student gets the number of cards minus 2 attempts (at least 2), sees each card marked right or wrong after each attempt, and failing every attempt sends the teacher a red flag. No check-again question (not needed); not in exams yet. |
| `[QUESTION: fill in the blanks]` | A text with missing words (REQ-4.30, D-78). A blank is 3 or more underscores, written right after the text before it (for example `ה____`). One kind per question: **typed** `____ [זהב \| הזהב]` (right answers separated by `\|`; spaces, nikud and punctuation are ignored, a typo is wrong); **choose in each blank** `____ [*זהב, כסף, אלומיניום]` (words separated by commas, `*` before the right one; shown in random order); **word list**: blanks without brackets, then `- Words:` with the right words in the order of the blanks and optional `- Extra words:` (shown as cards in random order, each used once). Then `- Hint:`, `- Solution:` and `- Why it's right:`. In lessons, checked like drag and drop: attempts are the blanks minus 2 (word list: the cards minus 2), at least 2; right blanks lock and wrong ones empty. No check-again question. Allowed in exams: one attempt, credit for each right blank. The lesson check refuses a mix of kinds. |
| `[QUESTION: matching]` | Two lists to connect (REQ-4.33, D-110): the question, then one `- Pair: first item \| its match` line per pair (at least 2), optional `- Extra item: text` lines for items of the second list that match nothing, then `- Hint:`, `- Solution:` and `- Why it's right:`. An item may be text (formulas too) or a picture: `picture: file.png (description for screen readers)`, with the file in the `images` folder and a `- source:` line. Both lists are shuffled for each student; in Hebrew and Arabic the first list is on the right. Checked like drag and drop: the items of the second list minus 2 attempts (at least 2); right lines lock and wrong ones are removed; failing every attempt sends the teacher a red flag. No check-again question; not in exams yet. |
| `[QUESTION: sorting]` | Sentences to put in order (REQ-4.34, D-111): the question, then 3 to 10 `- Sentence:` lines **in the right order**, then `- Hint:`, `- Solution:` and `- Why it's right:`. Each student starts from their own shuffled order, never the right one, and moves sentences by dragging them up or down or with arrow buttons. In lessons, checked like drag and drop: the sentences minus 2 attempts (at least 2); sentences in their right place lock. No check-again question. Allowed in exams: one attempt, credit for each sentence in its right place. |
| `[QUESTION: number]` | The student types a number: `Answer` and `Unit` lines; correct to one digit after the decimal point is enough (REQ-4.22) |
| `[SOLVED EXAMPLE]` | A question with its full answer, written as **שאלה:** and **תשובה:**; nothing for the student to answer |

Extra lines for questions (REQ-4.16 to 4.18):

| Line | Meaning |
|---|---|
| `[LEVEL 1]`, `[LEVEL 2]` or `[LEVEL 3]` after the heading | Question level: 1 is easiest, 3 hardest (REQ-4.18) |
| `[EXTRA]` after the heading | Extra practice question: asked only until the student has answered the topic's minimum correctly (REQ-4.21) |
| `- Hint:` | Shown after the 1st wrong answer (REQ-4.16) |
| `- Solution:` | The full worked solution, shown after the 2nd wrong answer (REQ-4.16) |
| `- Why it's right:` | A short explanation (1 or 2 sentences) of why the correct answer is right, shown after a correct answer (REQ-4.28). Good practice for every multiple choice and number question; if it's missing, the full solution is shown instead, and the lesson check gives a warning. A check-again question may have its own. Not used in exams. |
| `### Check-again question` | A similar question under the main one, asked right after the solution (REQ-4.17). Several can be added; each student gets one at random. It has 2 attempts, like the original; it may have its own `- Hint:` line (otherwise the original's hint is shown). Choices are shown in random order (REQ-4.19), so the order in the file doesn't matter. |
| `- file:`, `- caption:`, `- source:` | A picture that belongs to the question (REQ-4.31, D-82): shown under the question text before the student answers, and left out with the question when it is above the student's level. Same rules as an image block (REQ-4.15). **A picture that belongs to a question always goes inside the question**: an `[IMAGE]` block written after a question shows only after the student answers, and the lesson check warns about it. |
| `- Tip: title \| text` | A help tip for the question, shown from the "I didn't understand…" line (REQ-6.15). Several per question; write them after the solution. A tip explains an idea or a method, and never gives the answer. Not allowed in exams. |

**Lists inside a question:** In a question, a line starting with "- " is an answer choice (multiple choice) or a field like `- Hint:`. **For a list inside the question text, number it (`1.`, `2.`, `3.`), never with "- "**: in other kinds of questions such lines would be left out, and so would any question text written after them. Write all the question text before the first choice or field. The lesson check reports this as an error.

**Explanations of words** (REQ-4.29, D-76): to explain a word without interrupting the sentence, write `[[word|explanation]]`, for example `עשר [[אמות|אמה בתנ"ך היא בערך 45 ס"מ]]`. The student sees the word underlined with dots, and the explanation in a small window when they move the mouse over it or tap it. Keep each one on one line, with one `|`, and a sentence or two at most. It works anywhere in the lesson text, questions and answers, and in image captions.

**Formulas in text** (Gil, D-53): don't mix Hebrew and math on one line. When text needs a formula, write it on a line of its own. Keep units out of the formula line: write the result with its unit in a Hebrew sentence after it, for example `כלומר 18.84 ס"מ.` (The lesson player also does this by itself for formulas found inside a Hebrew sentence.)

**Calculations and arrows** (Gil, D-97): every calculation goes on its own line, never in the middle of a sentence. In one-line parts (hints, solutions, "why it's right", tips), write it as a whole formula with "=" (`למשל: 5² = 5 × 5`), and don't put "ו-" or "ש-" right before it. In Hebrew and Arabic sentences, arrows point right to left (`מעריך זוגי ← תוצאה חיובית`); in math they point left to right (`2→4→8`). The lesson player always shows math left to right, minus signs, powers and comparisons included; the lesson check warns about a → between Hebrew or Arabic words.

## Drafts

The `drafts` folder holds ideas for future lessons (Gil, 2026-12-07): outlines and facts kept for later, not yet in lesson file form. They are not checked and not loaded. When one becomes a real lesson, it moves out of `drafts` into its own lesson folder and follows the rules above.

## Course files

A course is written as a **course file** (REQ-4.10), in the `courses` folder, for example `courses/circles-demo.md`. It lists the course's teaching lessons in order, each with its practice lessons (zero or more), by the names of their lesson folders:

```
---
title: גאומטריה לכיתה ז'
description: מעגלים, משולשים ושטחים
language: he
subject: מתמטיקה
grade: 7
creator: <name>
licence: CC BY-SA 4.0
public: no
---

1. [TEACHING] circles-teaching-he-1
   - [PRACTICE] circles-practice-he-1
   - [PRACTICE] circles-practice-he-2
2. [TEACHING] triangles-teaching-he-1
3. [TEACHING] triangle-area-teaching-he-1
   - [PRACTICE] triangle-area-practice-he-1
4. [EXAM] circles-and-triangles-exam-he-1
```

The `description:` line (a short description) and `public:` line (`yes` puts the course in the course library; `no` or no line keeps it private) are optional (REQ-4.38). An exam is listed as its own numbered line, as in line 4. A practice lesson can also stand on its own numbered line, `5. [PRACTICE] circles-practice-he-2`: it then takes its turn in the course order like a teaching lesson (REQ-4.38, REQ-5.8). A summary lesson goes under its teaching lesson, like a practice lesson: `   - [SUMMARY] circles-summary-he-1` (REQ-4.36), and so do teaching materials, always last, after the summary and the practice lessons: `   - [MATERIALS] circles-materials-he-1` (REQ-4.37). Each listed lesson must exist as its own lesson folder, with `type: teaching lesson`, `type: practice lesson`, `type: exam`, `type: summary lesson` or `type: teaching materials` at the top. The teacher chooses the course order (one after another, paired or any order) when assigning the course (REQ-5.8), so it is not written in the file. An **optional line** (REQ-5.38, D-131) has `[OPTIONAL]` after its kind, for example `2. [TEACHING] [OPTIONAL] triangles-teaching-he-1`: it is open to students from the start, with everything under it, and isn't required; teachers can change this for their class when giving the course.

**Courses made in the course editor** (REQ-4.38, D-123): a system admin can also create and edit courses in Evolora. What is saved there is the master copy. Each time Claude loads, the loading program first copies every course created or changed in the editor into its course file here (a new course gets a made-up name, like `courses/course-k3f9q2.md`), and reports it, so the file can be committed. If a course was changed both in the editor and in its file since the last load, nothing is loaded, and Claude asks Gil which to keep.

## Exams

A lesson with `type: exam` follows the exam rules (REQ-4.26): one attempt per question, the same questions for every student, no `[EXTRA]` questions, no `Hint`, no `Tip` and no `### Check-again question`. A `- Solution:` line may be written; students see it only after the teacher releases the results. Levels don't apply in exams, so `[LEVEL]` tags may be left out.

## Summary lessons

A lesson with `type: summary lesson` (REQ-4.36, D-113) holds all the important material of one teaching lesson, to read and keep before the exam. It has text, formulas, pictures, tables, note boxes, quotations and solved examples; no questions, videos, audio or simulations (they can't be printed), no level and no minimum questions. Topics may divide it. It keeps to what students need for the exam: no history, stories or openings, unless the subject is history; useful tips, like a good quick approximation, stay (Gil, 2026-12-05). Students have no grade on it, only "done" when they press Finish at the bottom, and they can save it as a PDF or print it. Whenever a summary or an exam is written or changed, Claude writes a review report (`review.md` in the summary's folder): important material of the teaching lesson missing from the summary, exam questions the summary doesn't cover, and material in the summary that no exam question asks about, with suggested questions.

## Teaching materials

A lesson with `type: teaching materials` (REQ-4.37, D-118) collects the videos, simulations, recordings (audio) and link lists of one teaching lesson, so students can come back to them. It has only `[VIDEO]`, `[SIMULATION]`, `[AUDIO]` and `[LINK LIST]` blocks, each with its title: no text, pictures or questions, no `instructions for the student` in a simulation, no `intro text` in a recording, and no heading inside a link list. Topics may divide it; no level and no minimum questions. The videos and simulations stay in the teaching lesson too. A teaching lesson with none of these gets no teaching materials. Opening it marks it done; there is no grade.

## Notes and comments

- `> 🟦 Claude:` a question or suggestion from Claude for Gil
- `> 🟨 Gil:` (or the teacher's name) notes or answers from Gil or the teacher who wrote the lesson. Write them anywhere; Claude reads them all.
- `[NEW: suggested by Claude]` on a block means Claude added it and Gil hasn't approved it yet. Delete the tag to approve, or delete the block to reject.

Gil can edit the file directly in any text editor, or ask Claude to make changes.
