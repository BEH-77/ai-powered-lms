import assert from "node:assert/strict";
import { test } from "node:test";
import { encode } from "next-auth/jwt";
import { chromium } from "playwright";
import { startRollbackServer } from "./rollback-server.mjs";

const credentialMessage = "Sign-in failed. Check your AUI email and password, or try again shortly.";
const sessionCookie = "authjs.session-token";
const widths = [320, 375, 768, 1024, 1440];

async function goto(page, origin, path) {
  const response = await page.goto(origin + path, { waitUntil: "domcontentloaded" });
  assert.ok(response && response.status() < 500, path);
}

function heading(page, name) {
  return page.getByRole("heading", { name, exact: typeof name === "string" }).first();
}

function button(page, name) {
  return page.getByRole("button", { name, exact: true });
}

function field(page, name) {
  return page.getByLabel(name, { exact: true });
}

async function notice(page, message) {
  await page.getByText(message, { exact: true }).first().waitFor();
}

async function signIn(page, site, account, target, password = account.password) {
  await goto(page, site.origin, "/sign-in");
  await field(page, "AUI Email").fill(`${account.username}@aui.ma`);
  await field(page, "Password").fill(password);
  const started = performance.now();
  await button(page, "Sign in").click();
  if (target) {
    try {
      await page.waitForURL((url) => url.pathname === target);
    } catch (error) {
      const cookies = (await page.context().cookies()).map(({ name, secure }) => ({ name, secure }));
      throw new Error(`Expected the role dashboard at ${target}, reached ${new URL(page.url()).pathname}. Cookie metadata: ${JSON.stringify(cookies)}`, { cause: error });
    }
    await heading(page, target === "/student" ? /^(Good|Welcome)/ : /^Welcome back,/).waitFor();
  } else {
    try {
      await notice(page, credentialMessage);
    } catch (error) {
      const feedback = await page.getByRole("alert").allTextContents();
      throw new Error(`Sign-in feedback missing on ${new URL(page.url()).pathname}. Alerts: ${JSON.stringify(feedback)}`, { cause: error });
    }
  }
  return Math.round(performance.now() - started);
}

async function responsive(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `Horizontal overflow of ${overflow}px at width ${width} on ${new URL(page.url()).pathname}`);
}

async function addQuestion(page, site, course, name, kind, multiple = false) {
  const bank = `/instructor/courses/${course}/questions`;
  await goto(page, site.origin, `${bank}?kind=${encodeURIComponent(kind)}`);
  await field(page, "Question prompt").fill(name);
  await field(page, "Points").fill("2");
  if (kind === "Short answer") {
    await field(page, "Model answer").fill("Binary search");
    await field(page, "Accepted alternatives").fill("Bisection");
  } else if (kind === "Essay") {
    await field(page, "Minimum words").fill("4");
    await field(page, "Maximum words").fill("20");
    await field(page, "Grading rubric").fill("Explain why ordering matters.");
  } else {
    await field(page, "Option A").fill("Repeatedly divide the interval");
    await field(page, "Option B").fill("Ignore the ordering");
    await field(page, "Option A is correct").check();
    if (multiple) {
      await field(page, "Allow multiple selections").check();
      await field(page, "Option C").fill("Compare the target with the middle");
      await field(page, "Option C is correct").check();
    }
  }
  await button(page, "Add question").click();
  await heading(page, "Question preview").waitFor();
  return Number(new URL(page.url()).pathname.split("/").at(-1));
}

test("browser verifies real credentials, protected routes and rollback-only teaching and learning forms", { timeout: 120_000 }, async () => {
  const site = await startRollbackServer();
  let browser;
  try {
    const executablePath = process.env.SCHOLA_CHROMIUM;
    browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}) });
    const options = { viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" };
    const faculty = await browser.newPage(options);
    const learner = await browser.newPage(options);
    const other = await browser.newPage(options);
    [faculty, learner, other].forEach((page) => page.setDefaultTimeout(7500));
    await goto(other, site.origin, "/instructor");
    await heading(other, "Welcome back").waitFor();
    for (const width of widths) await responsive(other, width);
    await other.keyboard.press("Tab");
    assert.equal(await other.evaluate(() => document.activeElement?.matches(":focus-visible")), true);

    const csrf = await other.request.post(site.origin + "/api/auth/callback/credentials", {
      headers: { Origin: "https://untrusted.example.test" },
      form: { identifier: `${site.teacher.username}@aui.ma`, password: site.teacher.password },
      maxRedirects: 0,
    });
    assert.match(csrf.headers().location ?? "", /MissingCSRF/);
    assert.equal((await other.context().cookies()).some(({ name }) => name === sessionCookie), false);
    await goto(other, site.origin, "/sign-in");
    await field(other, "AUI Email").fill(`${site.student.username}@lms.ma`);
    await field(other, "Password").fill(site.student.password);
    await button(other, "Sign in").click();
    await notice(other, "Enter your AUI email address ending in @aui.ma.");
    await signIn(other, site, site.inactive, null);
    await signIn(learner, site, site.student, null, "wrong-browser-fixture-password");
    const firstTeacherLogin = await signIn(faculty, site, site.teacher, "/instructor");
    await goto(faculty, site.origin, "/instructor/courses");
    await faculty.getByText("Details for a new catalog code", { exact: true }).click();
    await field(faculty, "Course code").fill(site.code);
    await field(faculty, "Catalog title").fill("Browser fixture course");
    await field(faculty, "Semester").fill("Fall");
    await button(faculty, "Create offering").click();
    await heading(faculty, "Browser fixture course").waitFor();
    const course = Number(new URL(faculty.url()).pathname.split("/").at(-1));
    const coursePath = `/instructor/courses/${course}`;
    await faculty.getByText("Enroll a student", { exact: true }).click();
    await field(faculty, "Student number").fill(site.student.studentNumber);
    await field(faculty, "Seat number").fill("1");
    await button(faculty, "Enroll student").click();
    await notice(faculty, "Enrollment saved.");

    await goto(faculty, site.origin, coursePath + "/assistant");
    await field(faculty, "Student number").fill(site.peer.studentNumber);
    await field(faculty, "Start date").fill("2026-01-10");
    await field(faculty, "End date").fill("2026-01-09");
    await button(faculty, "Appoint assistant").click();
    await notice(faculty, "End date must be on or after the start date.");
    await field(faculty, "Student number").fill(site.peer.studentNumber);
    await field(faculty, "Start date").fill("2026-01-10");
    await field(faculty, "End date").fill("2026-06-01");
    await button(faculty, "Appoint assistant").click();
    await notice(faculty, "Teaching assistant saved.");
    const { rows: [appointment] } = await site.run(
      "SELECT job_type FROM course_assistant WHERE course_id=$1 AND student_id=$2", [course, site.peer.id],
    );
    assert.ok(appointment.job_type);

    await goto(faculty, site.origin, coursePath + "/materials");
    await field(faculty, "Module title").fill("Search methods");
    await button(faculty, "Add module").click();
    await notice(faculty, "Module saved.");
    await field(faculty, "Resource title").fill("Search reference");
    await field(faculty, "Resource type").selectOption("document");
    await field(faculty, "Resource URL or document text").fill("How to halve an ordered search interval.");
    await field(faculty, "Module").selectOption({ label: "Search methods" });
    await button(faculty, "Add resource").click();
    await notice(faculty, "Resource saved.");

    const quiz = await addQuestion(faculty, site, course, "How should you narrow the search?", "MCQ");
    const short = await addQuestion(faculty, site, course, "Name the algorithm.", "Short answer");
    const multi = await addQuestion(faculty, site, course, "Which steps apply?", "MCQ", true);
    const essay = await addQuestion(faculty, site, course, "Explain the importance of ordering.", "Essay");
    await goto(faculty, site.origin, coursePath + "/assignments");
    await field(faculty, "Title").fill("Browser quiz");
    await field(faculty, "Due date and time (UTC)").fill("2099-01-01T09:00");
    await field(faculty, "Maximum score").fill("8");
    await field(faculty, "Module").selectOption({ label: "Search methods" });
    await button(faculty, "Create draft").click();
    await heading(faculty, "Browser quiz").waitFor();
    const assignment = Number(new URL(faculty.url()).pathname.split("/").at(-1));
    for (const [question, prompt] of [[quiz, /narrow the search/], [short, /Name the algorithm/],
      [multi, /Which steps apply/], [essay, /importance of ordering/]]) {
      await field(faculty, "Add from question bank").selectOption(String(question));
      await button(faculty, "Add question").click();
      await heading(faculty, "Browser quiz").waitFor();
      await faculty.getByRole("link", { name: prompt }).waitFor();
    }
    await field(faculty, "Status").selectOption("Published");
    await button(faculty, "Save assignment").click();
    await notice(faculty, "Assignment saved.");
    await faculty.getByRole("link", { name: /narrow the search/ }).click();
    await button(faculty, "Start authoring session").click();
    await heading(faculty, "Hint authoring").waitFor();
    await field(faculty, "Your teaching guidance").fill("Think about where the target could still be.");
    await button(faculty, "Send guidance").click();
    await button(faculty, "Generate draft").click();
    await field(faculty, "Hint to publish").fill("Start by comparing the target with the middle item.");
    await button(faculty, "Approve hint").click();
    await notice(faculty, "Hint approved.");
    const { rows: [output] } = await site.run(
      `SELECT h.hint_id,h.hint_level,
        (SELECT count(*)::int FROM hint_authoring_log WHERE session_id=hs.session_id) AS turns
       FROM hint_authoring_session hs JOIN hint_session_output hso USING(session_id) JOIN hint h USING(hint_id)
       WHERE hs.question_id=$1 AND hs.teacher_id=$2`, [quiz, site.teacher.id],
    );
    assert.deepEqual([output.hint_level, output.turns], [1, 4]);
    await goto(faculty, site.origin, coursePath + `/questions/${quiz}`);
    await faculty.locator("summary").filter({ hasText: "Level 1" }).click();
    await field(faculty, "Hint rating (1–5)").fill("5");
    await field(faculty, "Quality comments").fill("Provides the next step.");
    await button(faculty, "Save feedback").click();
    await notice(faculty, "Hint feedback saved.");
    const { rows: [rating] } = await site.run("SELECT rating FROM hint_feedback WHERE hint_id=$1 AND teacher_id=$2", [output.hint_id, site.teacher.id]);
    assert.equal(rating.rating, 5);

    const firstStudentLogin = await signIn(learner, site, site.student, "/student");
    await goto(learner, site.origin, `/student/courses/${course}`);
    await responsive(learner, 320);
    await learner.getByRole("link", { name: /Search reference/ }).click();
    await heading(learner, "Search reference").waitFor();
    await notice(learner, "How to halve an ordered search interval.");
    await learner.getByRole("link", { name: "Search Schola", exact: true }).click();
    await field(learner, "Search terms").fill("Search reference");
    await button(learner, "Search").click();
    await learner.getByRole("link", { name: /Search reference/ }).waitFor();
    await goto(learner, site.origin, `/student/assignments?open=${assignment}&question=${quiz}`);
    await learner.getByRole("link", { name: "Search reference", exact: true }).waitFor();
    const choice = learner.getByRole("radio", { name: /Repeatedly divide/ });
    await choice.check();
    const dirtyWarning = learner.waitForEvent("dialog").then(async (dialog) => {
      assert.match(dialog.message(), /without saving your answer/);
      await dialog.dismiss();
    });
    await learner.getByRole("link", { name: "Next", exact: true }).click();
    await dirtyWarning;
    assert.equal(await choice.isChecked(), true);
    await button(learner, "Save answer").click();
    await notice(learner, "Attempt saved.");
    await button(learner, "Reveal level 1 hint").click();
    await notice(learner, "Hint revealed.");
    const { rows: [usage] } = await site.run(
      `SELECT count(*)::int AS matched FROM hint_request hr JOIN hint_request_attempt hra USING(request_id)
       JOIN attempt t ON t.attempt_id=hra.attempt_id AND t.submission_id=hr.submission_id
       JOIN attempt_selected_option aso ON aso.attempt_id=t.attempt_id WHERE hr.hint_id=$1 AND t.question_id=$2`,
      [output.hint_id, quiz],
    );
    assert.equal(usage.matched, 1);
    await learner.getByText(/Start by comparing the target/).waitFor();
    await goto(learner, site.origin, `/student/assignments?open=${assignment}&question=${short}`);
    await field(learner, "Your answer to question 2").fill("Bisection");
    await button(learner, "Save answer").click();
    await notice(learner, "Attempt saved.");
    await learner.getByRole("link", { name: "Next", exact: true }).click();
    await learner.getByRole("checkbox", { name: /Repeatedly divide/ }).check();
    await learner.getByRole("checkbox", { name: /Compare the target/ }).check();
    await button(learner, "Save answer").click();
    await notice(learner, "Attempt saved.");
    const { rows: [selection] } = await site.run(
      `SELECT t.is_correct, count(aso.option_id)::int AS options FROM attempt t
       JOIN attempt_selected_option aso ON aso.attempt_id=t.attempt_id WHERE t.question_id=$1 GROUP BY t.is_correct`, [multi],
    );
    assert.deepEqual([selection.is_correct, selection.options], [1, 2]);
    await learner.getByRole("link", { name: "Next", exact: true }).click();
    await field(learner, "Your answer to question 4").fill("Too short");
    await button(learner, "Save answer").click();
    await notice(learner, "Your answer is outside the essay’s word limits.");
    await field(learner, "Your answer to question 4").fill("Ordering lets you discard half the range.");
    await button(learner, "Save answer").click();
    await notice(learner, "Attempt saved.");
    const { rows: [written] } = await site.run("SELECT ai_score, answer_text FROM attempt WHERE question_id=$1", [essay]);
    assert.deepEqual(written, { ai_score: null, answer_text: "Ordering lets you discard half the range." });
    await button(learner, "Hand in assignment").click();
    await notice(learner, "Assignment handed in.");

    await goto(faculty, site.origin, `/instructor/grading/${assignment}`);
    await field(faculty, "Final points for question 1 (out of 2)").fill("2");
    await field(faculty, "Final points for question 2 (out of 2)").fill("1.75");
    await field(faculty, "Final points for question 3 (out of 2)").fill("2");
    await field(faculty, "Final points for question 4 (out of 2)").fill("1.5");
    await button(faculty, "Release final grade").click();
    await notice(faculty, "Instructor grade saved and visible to the student.");
    await goto(learner, site.origin, `/student/assignments?open=${assignment}`);
    await notice(learner, "7.25/8");
    await learner.getByRole("radio", { name: /Ignore the ordering/ }).check();
    await button(learner, "Save retry").click();
    await notice(learner, "Attempt saved.");
    await notice(learner, "7.25/8");
    const { rows: [retry] } = await site.run(
      `SELECT t.attempt_number,t.is_correct,s.final_score FROM attempt t JOIN submission s USING(submission_id)
       WHERE s.assign_id=$1 AND t.question_id=$2 ORDER BY t.attempt_number DESC LIMIT 1`, [assignment, quiz],
    );
    assert.deepEqual([retry.attempt_number, retry.is_correct, retry.final_score], [2, 0, "7.25"]);

    await goto(faculty, site.origin, coursePath + "/insights");
    await button(faculty, "Generate new snapshots").click();
    await notice(faculty, "Performance snapshots saved.");
    const { rows: [snapshot] } = await site.run(
      `SELECT (SELECT count(*)::int FROM course_statistics WHERE course_id=$1) AS course,
        (SELECT count(*)::int FROM assignment_statistics WHERE assign_id=$2) AS assignment,
        (SELECT count(*)::int FROM module_statistics ms JOIN module m USING(module_id) WHERE m.course_id=$1) AS module,
        (SELECT count(*)::int FROM question_statistics WHERE question_id=$3) AS question`, [course, assignment, quiz],
    );
    assert.deepEqual(Object.values(snapshot), [1, 1, 1, 1]);
    for (const width of widths) await responsive(faculty, width);

    const peerPage = await browser.newPage(options);
    const returningStudentLogin = await signIn(peerPage, site, site.peer, "/student");
    await goto(peerPage, site.origin, `/student/courses/${course}`);
    await peerPage.getByText(/This page could not be found|404/).first().waitFor();
    const { rows: [handIn] } = await site.run("SELECT submission_id FROM submission WHERE assign_id=$1", [assignment]);
    await goto(peerPage, site.origin, `/student/assignments?open=${assignment}&submission=${handIn.submission_id}`);
    await peerPage.getByText(/This page could not be found|404/).first().waitFor();
    await site.run("UPDATE login SET is_active=0 WHERE login_id=$1", [site.peer.id]);
    await goto(peerPage, site.origin, "/student/grades");
    await peerPage.waitForURL((url) => url.pathname === "/sign-in");
    await notice(peerPage, "Your session has ended. Please sign in again.");

    const returningTeacherLogin = await signIn(other, site, site.outsider, "/instructor");
    await goto(other, site.origin, coursePath);
    await other.getByText(/This page could not be found|404/).first().waitFor();
    await goto(learner, site.origin, "/instructor");
    await learner.waitForURL((url) => url.pathname === "/student");
    site.setOffline(true);
    await goto(learner, site.origin, "/student/settings");
    await heading(learner, "Page temporarily unavailable").waitFor();
    assert.equal(await learner.getByText("QA database unavailable", { exact: true }).count(), 0);
    site.setOffline(false);
    await button(learner, "Try again").click();
    await heading(learner, "Settings").waitFor();
    await learner.getByRole("button", { name: /^Appearance:/ }).click();
    const appearance = learner.getByRole("group", { name: "Appearance", exact: true });
    await appearance.waitFor();
    const menu = await appearance.boundingBox();
    assert.ok(menu.x >= 0 && menu.x + menu.width <= 320, "Appearance controls stay in the narrow viewport");
    const winter = appearance.getByRole("radio", { name: "Winter Quad" });
    await winter.focus();
    await winter.press("Space");
    await learner.waitForFunction(() => document.documentElement.dataset.theme === "winter");
    await learner.keyboard.press("Escape");
    await learner.reload();
    await learner.waitForFunction(() => document.documentElement.dataset.theme === "winter");
    await button(learner, "Open menu").click();
    await learner.getByRole("dialog", { name: "Workspace menu" }).waitFor();
    await learner.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Close menu");
    await learner.keyboard.press("Shift+Tab");
    assert.equal(await learner.evaluate(() => document.activeElement?.textContent.trim()), "Log out");
    await learner.keyboard.press("Tab");
    assert.equal(await learner.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Close menu");
    await learner.keyboard.press("Escape");
    await learner.waitForFunction(() => document.activeElement?.getAttribute("aria-expanded") === "false"
      && document.activeElement?.getAttribute("aria-label") === "Open menu");
    await button(learner, "Open menu").click();
    await button(learner, "Log out").click();
    await learner.waitForURL((url) => url.pathname === "/sign-in");
    const expired = await encode({ token: { sub: String(site.student.id), id: String(site.student.id), role: "STUDENT" },
      secret: site.secret, salt: sessionCookie, maxAge: -120 });
    await learner.context().addCookies([{ name: sessionCookie, value: expired, url: site.origin }]);
    await goto(learner, site.origin, "/student");
    await heading(learner, "Welcome back").waitFor();
    assert.equal(new URL(learner.url()).pathname, "/sign-in");
    console.log(`Credentials submit to dashboard (ms): students ${firstStudentLogin}, ${returningStudentLogin}; instructors ${firstTeacherLogin}, ${returningTeacherLogin}`);
  } finally {
    await browser?.close();
    await site.close();
  }
});
