import assert from "node:assert/strict";
import { test } from "node:test";
import { encode } from "next-auth/jwt";
import { chromium } from "playwright";
import { startRollbackServer } from "./rollback-server.mjs";

const credentialMessage = "Sign-in failed. Check your username and password, or try again shortly.";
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
  await field(page, "Username").fill(account.username);
  await field(page, "Password").fill(password);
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
}

async function responsive(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `Horizontal overflow of ${overflow}px at width ${width} on ${new URL(page.url()).pathname}`);
}

async function addQuestion(page, site, course, name, kind) {
  const bank = `/instructor/courses/${course}/questions`;
  await goto(page, site.origin, bank + (kind === "Short answer" ? "?kind=Short%20answer" : ""));
  await field(page, "Question prompt").fill(name);
  await field(page, "Points").fill("2");
  if (kind === "Short answer") {
    await field(page, "Model answer").fill("Binary search");
    await field(page, "Accepted alternatives").fill("Bisection");
  } else {
    await field(page, "Option A").fill("Repeatedly divide the interval");
    await field(page, "Option B").fill("Ignore the ordering");
    await field(page, "Option A is correct").check();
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
      form: { identifier: site.teacher.username, password: site.teacher.password },
      maxRedirects: 0,
    });
    assert.match(csrf.headers().location ?? "", /MissingCSRF/);
    assert.equal((await other.context().cookies()).some(({ name }) => name === sessionCookie), false);
    await signIn(other, site, site.inactive, null);
    await signIn(learner, site, site.student, null, "wrong-browser-fixture-password");
    await signIn(faculty, site, site.teacher, "/instructor");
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
    await goto(faculty, site.origin, coursePath + "/assignments");
    await field(faculty, "Title").fill("Browser quiz");
    await field(faculty, "Due date and time (UTC)").fill("2099-01-01T09:00");
    await field(faculty, "Maximum score").fill("4");
    await field(faculty, "Module").selectOption({ label: "Search methods" });
    await button(faculty, "Create draft").click();
    await heading(faculty, "Browser quiz").waitFor();
    const assignment = Number(new URL(faculty.url()).pathname.split("/").at(-1));
    for (const question of [quiz, short]) {
      await field(faculty, "Add from question bank").selectOption(String(question));
      await button(faculty, "Add question").click();
      await heading(faculty, "Browser quiz").waitFor();
      await faculty.getByRole("link", { name: question === quiz ? /narrow the search/ : /Name the algorithm/ }).waitFor();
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

    await signIn(learner, site, site.student, "/student");
    await goto(learner, site.origin, `/student/courses/${course}`);
    await responsive(learner, 320);
    await learner.getByRole("link", { name: /Search reference/ }).click();
    await heading(learner, "Search reference").waitFor();
    await notice(learner, "How to halve an ordered search interval.");
    await goto(learner, site.origin, `/student/assignments?open=${assignment}&question=${quiz}`);
    await learner.getByRole("radio", { name: /Repeatedly divide/ }).check();
    await button(learner, "Save answer").click();
    await notice(learner, "Attempt saved.");
    await button(learner, "Reveal level 1 hint").click();
    await notice(learner, "Hint revealed.");
    await learner.getByText(/Start by comparing the target/).waitFor();
    await goto(learner, site.origin, `/student/assignments?open=${assignment}&question=${short}`);
    await field(learner, "Your answer to question 2").fill("Bisection");
    await button(learner, "Save answer").click();
    await notice(learner, "Attempt saved.");
    await button(learner, "Hand in assignment").click();
    await notice(learner, "Assignment handed in.");

    await goto(faculty, site.origin, `/instructor/grading/${assignment}`);
    await field(faculty, "Final points for question 1 (out of 2)").fill("2");
    await field(faculty, "Final points for question 2 (out of 2)").fill("1.75");
    await button(faculty, "Release final grade").click();
    await notice(faculty, "Instructor grade saved and visible to the student.");
    await goto(learner, site.origin, `/student/assignments?open=${assignment}`);
    await notice(learner, "3.75/4");
    await notice(learner, "4/4");

    await goto(faculty, site.origin, coursePath + "/insights");
    await button(faculty, "Generate new snapshots").click();
    await notice(faculty, "Performance snapshots saved.");
    for (const width of widths) await responsive(faculty, width);

    const peerPage = await browser.newPage(options);
    await signIn(peerPage, site, site.peer, "/student");
    await goto(peerPage, site.origin, `/student/courses/${course}`);
    await peerPage.getByText(/This page could not be found|404/).first().waitFor();
    const { rows: [handIn] } = await site.run("SELECT submission_id FROM submission WHERE assign_id=$1", [assignment]);
    await goto(peerPage, site.origin, `/student/assignments?open=${assignment}&submission=${handIn.submission_id}`);
    await peerPage.getByText(/This page could not be found|404/).first().waitFor();
    await site.run("UPDATE login SET is_active=0 WHERE login_id=$1", [site.peer.id]);
    await goto(peerPage, site.origin, "/student/grades");
    await peerPage.waitForURL((url) => url.pathname === "/sign-in");
    await notice(peerPage, "Your session has ended. Please sign in again.");

    await signIn(other, site, site.outsider, "/instructor");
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
    await button(learner, "Open menu").click();
    await button(learner, "Log out").click();
    await learner.waitForURL((url) => url.pathname === "/sign-in");
    const expired = await encode({ token: { sub: String(site.student.id), id: String(site.student.id), role: "STUDENT" },
      secret: site.secret, salt: sessionCookie, maxAge: -120 });
    await learner.context().addCookies([{ name: sessionCookie, value: expired, url: site.origin }]);
    await goto(learner, site.origin, "/student");
    await heading(learner, "Welcome back").waitFor();
    assert.equal(new URL(learner.url()).pathname, "/sign-in");
  } finally {
    await browser?.close();
    await site.close();
  }
});
