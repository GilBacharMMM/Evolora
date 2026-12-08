// The four main flows, each run in Hebrew, Arabic and English (system-design 8.1).
// Lesson content stays in its own language (Hebrew) whatever the interface language is.

import { expect, goTo, openSite, signInAs, tr, trStart } from './helpers.mjs'

const TEACHING = 'archimedes-density-teaching-he-1'
const PRACTICE = 'archimedes-density-practice-he-1'
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function question(page, lang, n) {
  return page.locator('section.block-question', { has: page.locator('.block-label', { hasText: new RegExp(`^${esc(tr(lang, 'q.questionNumber', { number: n }))}$`) }) })
}

async function choose(q, text) {
  await q.locator('label.choice').filter({ hasText: new RegExp(`^\\s*${esc(text)}\\s*$`) }).click()
  await q.locator('form.answer-form button.check-button').first().click()
}

async function waitForFeedback(q, kind, count = 1) {
  await q.locator(`.feedback.${kind}`).nth(count - 1).waitFor({ timeout: 20000 })
}

// 1. A student goes through the Archimedes teaching lesson, then a number question in its practice lesson.
export async function studentLesson({ page, lang, screens, step }) {
  const F = 'lesson'
  await step('Test Student 1 signs in and sees their home page', async () => {
    await openSite(page)
    await screens.check(page, F, 'sign-in')
    await signInAs(page, lang, 'Test Student 1')
    await page.getByText(tr(lang, 'home.hello', { name: 'Test Student 1' })).waitFor()
    await screens.check(page, F, 'student-home')
  })
  await step('opens the Archimedes teaching lesson', async () => {
    // The home page lists what to do next; the Archimedes lesson may be further along the course
    // (the particle model lesson comes first), so it opens from its address if it isn't listed.
    const item = page.locator('li', { hasText: 'ארכימדס' }).getByRole('button').first()
    if (await item.count()) await item.click()
    else await openSite(page, `/lesson/${TEACHING}`)
    await page.locator('article.lesson').waitFor()
    expect(page.url().endsWith(`/lesson/${TEACHING}`), `The address is ${page.url()}`)
    await question(page, lang, 1).waitFor()
    await screens.check(page, F, 'lesson-start')
  })
  await step('question 1: right on the first try', async () => {
    const q = question(page, lang, 1)
    await choose(q, 'כי אפשר להכין כתר במשקל קילוגרם אחד גם מתערובת של זהב ומתכת זולה יותר')
    await waitForFeedback(q, 'correct')
    expect((await q.locator('.feedback.correct .feedback-title').innerText()).includes(tr(lang, 'q.correct')), 'No "Correct!" message')
  })
  await step('question 2: wrong, a hint, then right', async () => {
    const q = question(page, lang, 2)
    await q.scrollIntoViewIfNeeded()
    await choose(q, '0.5 גרם לסמ"ק')
    await waitForFeedback(q, 'hint')
    expect((await q.locator('.feedback.hint').innerText()).includes(tr(lang, 'q.tryAgain')), 'No "Not quite" hint')
    await screens.check(page, F, 'wrong-then-hint')
    await choose(q, '2 גרם לסמ"ק')
    await waitForFeedback(q, 'correct')
    expect((await q.locator('.feedback.correct .feedback-title').innerText()).includes(tr(lang, 'q.correctSecond')), 'No "Correct, on the second try" message')
  })
  await step('question 3: wrong twice, the solution, then a check-again question answered right', async () => {
    const q = question(page, lang, 3)
    await q.scrollIntoViewIfNeeded()
    await choose(q, 'זהב')
    await waitForFeedback(q, 'hint')
    await choose(q, 'נחושת')
    await waitForFeedback(q, 'solution')
    const again = page.locator('section.check-again').first()
    await again.waitFor()
    expect((await again.innerText()).includes(tr(lang, 'q.checkAgain')), 'No "Check again" label')
    await again.scrollIntoViewIfNeeded()
    await screens.check(page, F, 'check-again')
    await again.locator('label.choice').filter({ hasText: /^\s*עופרת\s*$/ }).click()
    await again.locator('button.check-button').click()
    await again.locator('.feedback.correct').waitFor({ timeout: 20000 })
  })
  await step('after a reload, the lesson opens where the student stopped', async () => {
    await page.reload()
    await page.locator('article.lesson').waitFor()
    await question(page, lang, 4).waitFor({ timeout: 20000 })
    await page.waitForTimeout(1500)
    const answered = await page.locator('section.block-question.answered').count()
    expect(answered >= 3, `Only ${answered} questions show as answered after the reload`)
    expect((await page.locator('section.check-again .feedback.correct').count()) === 1, 'The check-again answer is gone after the reload')
    const y = await page.evaluate(() => window.scrollY)
    await screens.check(page, F, 'after-reload')
    expect(y > 300, `The page opened at the top (scrolled ${y} pixels), not at the last question the student reached (REQ-6.2)`, { goOn: true })
    await question(page, lang, 4).scrollIntoViewIfNeeded()
  })
  // The lesson has one fill-in-the-blanks question, with a word to choose in each blank (Gil); typed
  // blanks and words placed are tried in the blanks test's own test-only lesson (tools/test-blanks.mjs).
  await step('question 4: fill in the blanks (a word chosen in each blank)', async () => {
    const words = ['זהב', 'משקל', 'צפיפות', 'נפח']
    const q4 = question(page, lang, 4)
    await q4.scrollIntoViewIfNeeded()
    const selects = q4.locator('select.blank-choice')
    for (let i = 0; i < 4; i++) await selects.nth(i).selectOption({ label: words[i] })
    await screens.check(page, F, 'blanks-chosen')
    await q4.locator('button.check-button').click()
    await waitForFeedback(q4, 'correct')
  })
  await step('questions 5 and 6: right', async () => {
    const q5 = question(page, lang, 5)
    await q5.scrollIntoViewIfNeeded()
    await choose(q5, 'נפח הגוף שלו שהיה בתוך המים')
    await waitForFeedback(q5, 'correct')
    const q6 = question(page, lang, 6)
    await q6.scrollIntoViewIfNeeded()
    await choose(q6, 'הכתר מזויף: מעורבת בו מתכת שצפיפותה קטנה מזו של זהב')
    await waitForFeedback(q6, 'correct')
  })
  await step('question 7: an open answer is sent and saved for the teacher', async () => {
    const q9 = question(page, lang, 7)
    await q9.scrollIntoViewIfNeeded()
    await q9.locator('textarea').fill('המסה 3 ק"ג, הנפח 1.5 ליטר, ולכן הצפיפות 2 ק"ג לליטר.')
    await q9.locator('form.open-answer button.check-button').click()
    await q9.locator('.feedback.saved').waitFor({ timeout: 20000 })
    expect((await q9.locator('.feedback.saved').innerText()).includes(tr(lang, 'q.savedForTeacher')), 'No "Your answer is saved" message')
    await screens.check(page, F, 'open-answer-saved')
  })
  await step('the lesson is finished, and the practice lesson opens', async () => {
    await goTo(page, '/')
    await page.getByText(tr(lang, 'home.hello', { name: 'Test Student 1' })).waitFor()
    // Finishing is saved by the checking service; the practice lesson appears in "To do" when it opens.
    const practice = page.locator('li', { hasText: 'תרגול: צפיפות ומדידת נפח' })
    for (let i = 0; i < 6 && !(await practice.count()); i++) {
      await page.waitForTimeout(5000)
      await page.reload()
      await page.getByText(tr(lang, 'home.hello', { name: 'Test Student 1' })).waitFor()
    }
    await practice.first().waitFor({ timeout: 5000 })
    await screens.check(page, F, 'home-after-lesson')
    await practice.first().getByRole('button').first().click()
    // Seen once: the home page offers the lesson, but the lesson page says it isn't open. Reload once
    // and go on, but report it.
    const notOpen = page.getByText(tr(lang, 'lesson.notAllowed'))
    await question(page, lang, 1).or(notOpen).first().waitFor({ timeout: 20000 })
    const wasNotOpen = await notOpen.isVisible()
    if (wasNotOpen) {
      await screens.check(page, F, 'said-not-open')
      await page.reload()
      await question(page, lang, 1).waitFor({ timeout: 20000 })
    }
    expect(page.url().endsWith(`/lesson/${PRACTICE}`), `The address is ${page.url()}`)
    expect(!wasNotOpen, `The home page offered the practice lesson, but the lesson page said "This lesson isn't open to you" until it was reloaded`, { goOn: true })
  })
  await step('practice question 1: a number answer, first with letters, then wrong, then right', async () => {
    const q = question(page, lang, 1)
    const input = q.locator('label.number-answer input')
    await input.fill('שתיים')
    await q.locator('button.check-button').click()
    await q.locator('.answer-problem').waitFor()
    expect((await q.locator('.answer-problem').innerText()).includes(trStart(lang, 'q.problem.notNumber').slice(0, 20)), 'No "Please type a number" message')
    await screens.check(page, F, 'number-not-a-number')
    await input.fill('0.37')
    await q.locator('button.check-button').click()
    await waitForFeedback(q, 'hint')
    await input.fill('2.7')
    await q.locator('button.check-button').click()
    await waitForFeedback(q, 'correct')
    await screens.check(page, F, 'number-right')
  })
}

// 2. The terms of use appear for Test Student 7 before anything else (REQ-10.8).
export async function termsFirst({ page, lang, screens, step }) {
  const F = 'terms'
  await step('Test Student 7 signs in and sees the terms of use before anything else', async () => {
    await openSite(page)
    await signInAs(page, lang, 'Test Student 7')
    const gate = page.locator('#terms-gate-title')
    await gate.waitFor({ timeout: 20000 })
    expect((await page.locator('main').innerText()).includes(tr(lang, 'terms.beforeYouStart')), 'The terms summary is missing')
    expect((await page.getByText(tr(lang, 'home.joinTitle')).count()) === 0, 'The home page shows behind the terms')
    await screens.check(page, F, 'terms-gate')
  })
  await step('the full terms open from the link', async () => {
    // The link opens the full terms in a new tab.
    const [full] = await Promise.all([page.context().waitForEvent('page'), page.getByText(tr(lang, 'terms.readAll')).first().click()])
    screens.watch(full)
    await full.locator('.terms-text').waitFor()
    await screens.check(full, F, 'terms-full')
    await full.close()
  })
  await step('after "I agree", the home page appears', async () => {
    await page.getByRole('button', { name: tr(lang, 'terms.agree') }).click()
    await page.getByText(tr(lang, 'home.joinTitle')).first().waitFor({ timeout: 20000 })
    await screens.check(page, F, 'home-after-agreeing')
  })
}

// 3. A student joins the test class with its code; a mistyped code says "check the code" (REQ-5.2).
export async function joinClass({ page, lang, screens, step, classCode }) {
  const F = 'join'
  const codeBox = page.getByLabel(tr(lang, 'home.classCode'))
  await step('a mistyped class code shows "check the code"', async () => {
    // Change one character: the code's last character checks the others, so this is a typing mistake.
    const wrongChar = classCode[2] === 'A' ? 'B' : 'A'
    const mistyped = classCode.slice(0, 2) + wrongChar + classCode.slice(3)
    await codeBox.fill(mistyped)
    await page.getByRole('button', { name: tr(lang, 'home.join'), exact: true }).click()
    const msg = page.getByText(tr(lang, 'home.joinResult.checkCode'))
    await msg.waitFor({ timeout: 20000 })
    await screens.check(page, F, 'check-the-code')
  })
  await step('the right code joins Test Class 7A', async () => {
    await codeBox.fill(classCode.toLowerCase())
    await page.getByRole('button', { name: tr(lang, 'home.join'), exact: true }).click()
    // "You joined" shows until the class appears under "My classes".
    const joined = page.getByText(tr(lang, 'home.joinResult.joined', { className: 'Test Class 7A' }))
    const myClasses = page.getByText(tr(lang, 'home.myClasses'))
    await joined.or(myClasses).first().waitFor({ timeout: 20000 })
    await myClasses.waitFor({ timeout: 20000 })
    await page.getByText('Test Class 7A').first().waitFor()
    await screens.check(page, F, 'joined')
  })
}

// 4. A teacher sees Test Student 5's finished work, grades an open answer with a comment, and the
//    grade table shows it (REQ-5.10, 5.12, 5.11).
export async function teacherGrades({ page, lang, screens, step }) {
  const F = 'teacher'
  const comment = `ניסיון בדיקה אוטומטית (${lang})`
  await step('Test Teacher 1 signs in and sees their home page', async () => {
    await openSite(page)
    await signInAs(page, lang, 'Test Teacher 1')
    await page.getByText('Test Class 7A').first().waitFor({ timeout: 20000 })
    await screens.check(page, F, 'teacher-home')
  })
  await step('opens the class dashboard and sees Test Student 5\'s finished work', async () => {
    await page.getByText('Test Class 7A').first().click()
    await page.waitForURL(/\/teacher\/class\/test-class$/)
    const row = page.locator('tr', { hasText: 'Test Student 5' })
    await row.waitFor({ timeout: 20000 })
    const text = await row.innerText()
    expect(/\d+\/\d+/.test(text), `Test Student 5's row doesn't show the finished Archimedes lesson: "${text.replace(/\s+/g, ' ')}"`)
    await screens.check(page, F, 'class-dashboard')
  })
  await step('opens the grading page and grades the open answer with a comment', async () => {
    await goTo(page, `/teacher/class/test-class/lesson/${TEACHING}/grade`)
    await page.getByText(tr(lang, 'follow.instructions')).first().waitFor({ timeout: 20000 })
    // Other students' answers may come first: move on to Test Student 5.
    const next = page.getByRole('button', { name: new RegExp(esc(tr(lang, 'follow.nextStudent'))) })
    for (let i = 0; i < 10 && !(await page.getByText('Test Student 5', { exact: true }).isVisible()); i++) {
      await next.click()
      await page.waitForTimeout(500)
    }
    await page.getByText('Test Student 5', { exact: true }).waitFor()
    await screens.check(page, F, 'grading-page')
    await page.getByRole('button', { name: tr(lang, 'follow.half'), exact: true }).click()
    await page.getByLabel(tr(lang, 'follow.comment')).fill(comment)
    await page.getByRole('button', { name: new RegExp(`^(${esc(tr(lang, 'follow.save'))}|${esc(tr(lang, 'follow.saveChange'))})$`) }).click()
    await page.getByText(tr(lang, 'follow.saved')).first().waitFor({ timeout: 20000 })
    await screens.check(page, F, 'grade-saved')
  })
  await step('the grade table shows the grade', async () => {
    await goTo(page, '/teacher/class/test-class/grades')
    const row = page.locator('tr', { hasText: 'Test Student 5' })
    await row.waitFor({ timeout: 20000 })
    const text = (await row.innerText()).replace(/\s+/g, ' ')
    expect(/\d+%/.test(text), `Test Student 5's row in the grade table shows no grade: "${text}"`)
    await screens.check(page, F, 'grade-table')
  })
}

// 5. The pages anyone can open, signed in or not: the terms of use (REQ-10.8) and the
// accessibility statement (REQ-12.10), reached from the links at the bottom of the page.
export async function publicPages({ page, lang, screens, step }) {
  const F = 'public'
  await step('the "Terms of use" link at the bottom opens the terms', async () => {
    await openSite(page)
    await page.locator('.site-footer a[href="/terms"]').click()
    await page.locator('.terms-text').waitFor()
    await screens.check(page, F, 'terms')
  })
  await step('the "Accessibility" link at the bottom opens the accessibility statement', async () => {
    await page.locator('.site-footer a[href="/accessibility"]').click()
    await page.locator('.terms-text h2').first().waitFor()
    expect((await page.locator('.site-footer a[href="/accessibility"]').innerText()) === tr(lang, 'accessibility.link'), 'The link is not in the page language')
    await screens.check(page, F, 'accessibility')
  })
}

// 6. The system admin makes a course in the course editor (REQ-4.38, D-123): a new course, the
// search, a teaching lesson added with its related lessons, removing and adding back, moving with
// the arrows and by dragging, saving. The course's lessons are on the left in English and on the
// right in Hebrew and Arabic.
export async function courseEditor({ page, lang, screens, step }) {
  const F = 'courses'
  const title = `Screen test course (${lang})`
  const lines = page.locator('li.course-line')
  const firstTitle = async () => (await lines.first().locator('.course-line-title').first().innerText()).trim()
  await step('Test Admin opens the courses from the home page', async () => {
    await openSite(page)
    await signInAs(page, lang, 'Test Admin')
    await page.getByRole('button', { name: tr(lang, 'courseEditor.title'), exact: true }).click()
    await page.waitForURL(/\/admin\/courses$/)
    await page.getByRole('heading', { name: tr(lang, 'courseEditor.allCourses') }).waitFor()
    await page.locator('table.data-table tbody tr').first().waitFor({ timeout: 20000 })
    await screens.check(page, F, 'course-list')
  })
  await step('makes a new course with a title and a short description', async () => {
    await page.getByLabel(tr(lang, 'courseEditor.courseTitle')).fill(title)
    await page.getByLabel(tr(lang, 'courseEditor.description')).fill('A course made by the screen test')
    await page.getByRole('button', { name: tr(lang, 'courseEditor.create') }).click()
    await page.waitForURL(/\/admin\/courses\/course-[0-9a-z]+$/, { timeout: 20000 })
    await page.getByText(tr(lang, 'courseEditor.empty')).waitFor({ timeout: 20000 })
    const course = await page.locator('section.course-lines').boundingBox()
    const library = await page.locator('section.course-library').boundingBox()
    const leftFirst = course.x < library.x
    expect(lang === 'en' ? leftFirst : !leftFirst, `The course's lessons are on the ${leftFirst ? 'left' : 'right'} in ${lang}`)
  })
  await step('searches the lessons and adds the circles teaching lesson with its related lessons', async () => {
    await page.getByPlaceholder(tr(lang, 'courseEditor.searchPlaceholder')).fill('מעגל')
    const shown = page.locator('li.library-lesson')
    await shown.first().waitFor()
    const texts = await shown.allInnerTexts()
    expect(texts.length >= 4 && texts.every((t) => t.includes('מעגל')), `The search shows: ${texts.map((t) => t.split('\n')[0]).join(' | ')}`)
    await page.getByRole('button', { name: tr(lang, 'courseEditor.addLesson', { title: 'המעגל והמספר פאי' }) }).click()
    await lines.nth(1).waitFor()
    expect((await lines.count()) === 2, `${await lines.count()} lines in the course, not 2 (the teaching lesson and its exam)`)
    expect((await lines.first().locator('.course-under li').count()) === 3, 'Not 3 lessons under the teaching lesson')
    await screens.check(page, F, 'course-editor')
  })
  await step('removes the practice lesson and adds it back', async () => {
    await page.getByRole('button', { name: tr(lang, 'courseEditor.remove', { title: 'תרגול: המעגל והמספר פאי' }) }).click()
    const back = page.getByRole('button', { name: tr(lang, 'courseEditor.addBack') })
    await back.waitFor()
    expect((await lines.first().locator('.course-under li').count()) === 3, 'The removed lesson is not offered back')
    await back.click()
    await back.waitFor({ state: 'detached' })
  })
  await step('moves the exam up with its arrow, and back down by dragging', async () => {
    await page.getByRole('button', { name: tr(lang, 'courseEditor.moveUp', { title: 'מבחן: המעגל והמספר פאי' }) }).click()
    expect((await firstTitle()) === 'מבחן: המעגל והמספר פאי', 'The up arrow did not move the exam to the top')
    await lines.nth(1).dragTo(lines.nth(0))
    expect((await firstTitle()) === 'המעגל והמספר פאי', 'Dragging did not move the teaching lesson back to the top')
  })
  await step('saves, and the course is the same after opening it again', async () => {
    await page.getByRole('button', { name: tr(lang, 'courseEditor.save'), exact: true }).click()
    await page.getByText(tr(lang, 'courseEditor.saved')).waitFor({ timeout: 20000 })
    await page.reload()
    await lines.nth(1).waitFor({ timeout: 20000 })
    expect((await firstTitle()) === 'המעגל והמספר פאי' && (await lines.count()) === 2, 'The saved course is not as it was saved')
    await screens.check(page, F, 'course-saved')
  })
}
