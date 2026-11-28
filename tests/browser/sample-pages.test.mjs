import assert from "node:assert/strict";
import { test } from "node:test";
import { encode } from "next-auth/jwt";
import { chromium } from "playwright";
import { startRollbackServer } from "./rollback-server.mjs";

async function pageFor(browser, site, id, role) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const salt = "authjs.session-token";
  const value = await encode({ token: { sub: String(id), id: String(id), role }, salt, secret: site.secret });
  await context.addCookies([{ name: salt, value, url: site.origin, httpOnly: true }]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  return page;
}

async function visit(page, origin, path, heading) {
  const started = performance.now();
  const response = await page.goto(origin + path, { waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200, path);
  await page.getByRole("heading", { name: heading, exact: typeof heading === "string" }).first().waitFor();
  assert.equal(await page.getByText("Page temporarily unavailable", { exact: true }).count(), 0, path);
  return performance.now() - started;
}

test("rendered routes and resource types on the existing populated dataset", { timeout: 75_000 }, async () => {
  const site = await startRollbackServer();
  let browser;
  try {
    const executablePath = process.env.SCHOLA_CHROMIUM;
    browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}) });
    const { rows: [example] } = await site.run(
      `SELECT c.teacher_id,e.student_id,c.course_id,s.assign_id,cc.title AS course_title,a.title AS assignment_title
       FROM course c JOIN course_catalog cc USING(code) JOIN enrollment e USING(course_id)
       JOIN submission s USING(enrollment_id) JOIN assignment a ON a.assign_id=s.assign_id AND a.course_id=c.course_id
       JOIN person sp ON sp.per_id=e.student_id JOIN login sl ON sl.login_id=sp.login_id
       JOIN person tp ON tp.per_id=c.teacher_id JOIN login tl ON tl.login_id=tp.login_id
       WHERE e.status='Enrolled' AND s.submitted_at IS NOT NULL AND sl.is_active=1 AND tl.is_active=1
       ORDER BY s.submission_id LIMIT 1`,
    );
    const { rows: resources } = await site.run(
      "SELECT DISTINCT ON (type) resource_id,title,type,content FROM resource WHERE course_id=$1 ORDER BY type,resource_id", [example.course_id],
    );
    const { rows: [session] } = await site.run(
      `SELECT hs.question_id,hs.session_id FROM hint_authoring_session hs JOIN question q USING(question_id)
       WHERE hs.teacher_id=$1 AND q.author_teacher_id=$1 ORDER BY hs.session_id LIMIT 1`, [example.teacher_id],
    );

    const student = await pageFor(browser, site, example.student_id, "STUDENT");
    const teacher = await pageFor(browser, site, example.teacher_id, "INSTRUCTOR");
    const publicPage = await browser.newPage({ reducedMotion: "reduce" });
    await visit(publicPage, site.origin, "/", /Schola|learning|course/i);
    await visit(publicPage, site.origin, "/sign-in", "Welcome back");
    const base = `/instructor/courses/${example.course_id}`;
    const sampleStudent = `/student/courses/${example.course_id}`;
    const studentRoutes = [
      ["/student", /^(Good|Welcome)/], ["/student/courses", "My courses"], [sampleStudent, example.course_title],
      ["/student/assignments", "Course assignments"], [`/student/assignments?open=${example.assign_id}`, example.assignment_title],
      ["/student/grades", "Grades"], ["/student/practice", "Practice"], ["/student/progress", "Learning progress"],
      [`/student/progress?course=${example.course_id}`, /Course snapshots/], ["/student/search?q=course", "Search"], ["/student/settings", "Settings"],
    ];
    const teacherRoutes = [
      ["/instructor", /^Welcome back,/], ["/instructor/courses", "My courses"], [base, example.course_title],
      [base + "/assistant", "Teaching assistants"], [base + "/materials", "Modules and resources"],
      [base + "/assignments", "Course assignments"], [base + "/questions", "Question bank"],
      [base + "/insights", "Class insights"], ["/instructor/assignments", "Assignments"],
      [`/instructor/assignments/${example.assign_id}`, example.assignment_title], ["/instructor/grading", "Grade review"],
      [`/instructor/grading/${example.assign_id}`, example.assignment_title], ["/instructor/insights", "Class insights"],
      ["/instructor/students", "Students"], ["/instructor/search?q=course", "Search"], ["/instructor/settings", "Settings"],
      [`${base}/questions/${session.question_id}`, "Question preview"],
      [`${base}/questions/${session.question_id}/hints/${session.session_id}`, "Hint authoring"],
    ];
    const timings = [];
    const errors = [];
    let visitingMissingRecord = false;
    for (const page of [publicPage, student, teacher]) {
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() !== "error") return;
        if (visitingMissingRecord && page === student && /Failed to load resource.*404/.test(message.text())) return;
        errors.push(message.text());
      });
    }
    for (const [path, heading] of studentRoutes) timings.push(await visit(student, site.origin, path, heading));
    for (const [path, heading] of teacherRoutes) timings.push(await visit(teacher, site.origin, path, heading));
    for (const resource of resources) {
      await visit(student, site.origin, `${sampleStudent}/materials/${resource.resource_id}`, resource.title);
      await visit(teacher, site.origin, `${base}/materials/${resource.resource_id}`, resource.title);
      const link = student.getByRole("link", { name: "Open resource", exact: true });
      if (/^https?:/.test(resource.content)) {
        assert.equal(await link.getAttribute("href"), new URL(resource.content).href);
        assert.equal(await link.getAttribute("rel"), "noreferrer");
      }
    }
    assert.deepEqual(resources.map((row) => row.type), ["document", "link", "pdf", "video"]);
    const { rows: questions } = await site.run(
      `SELECT aq.question_id,aq.position,mc.allows_multiple_answers,es.question_id IS NOT NULL AS essay
       FROM assignment_question aq LEFT JOIN mcq_question mc USING(question_id) LEFT JOIN essay_question es USING(question_id)
       WHERE aq.assign_id=$1 ORDER BY aq.position`, [example.assign_id],
    );
    await student.setViewportSize({ width: 375, height: 900 });
    for (const question of questions) {
      await visit(student, site.origin, `/student/assignments?open=${example.assign_id}&question=${question.question_id}`, example.assignment_title);
      const card = student.getByRole("region", { name: `Question ${question.position}`, exact: true });
      if (question.allows_multiple_answers !== null) {
        await card.getByRole(question.allows_multiple_answers === 1 ? "checkbox" : "radio").first().waitFor();
      } else {
        await card.getByRole("textbox", { name: `Your answer to question ${question.position}` }).waitFor();
      }
      if (question.essay) await card.getByText(/Minimum words/).waitFor();
    }
    await student.getByRole("link", { name: "Previous", exact: true }).click();
    await student.getByRole("heading", { name: `Question ${questions.length - 1}`, exact: true }).waitFor();
    visitingMissingRecord = true;
    for (const route of [`${sampleStudent}/materials/-2147483648`, "/student/assignments?open=-2147483648"]) {
      await student.goto(site.origin + route);
      await student.getByText(/This page could not be found|404/).first().waitFor();
    }
    visitingMissingRecord = false;
    for (const [page, path] of [
      [student, sampleStudent], [student, `/student/assignments?open=${example.assign_id}`],
      [student, `/student/progress?course=${example.course_id}`],
      [teacher, base], [teacher, `${base}/insights`], [teacher, `${base}/questions`],
      [teacher, `/instructor/grading/${example.assign_id}`],
    ]) {
      await page.goto(site.origin + path, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      if (path.includes("/student/assignments?open=")) await page.getByRole("region", { name: /^Question [0-9]+$/ }).waitFor();
      for (const width of [320, 375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const overflow = await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve(document.documentElement.scrollWidth - window.innerWidth)))));
        if (overflow > 1) {
          const overflowing = await page.evaluate(() => [...document.querySelectorAll("main *")]
            .flatMap((node) => {
              const right = node.getBoundingClientRect().right;
              return right > window.innerWidth + 1 ? [{ tag: node.tagName, className: node.getAttribute("class"), right: Math.round(right) }] : [];
            }).slice(0, 12));
          assert.fail(`${path.replace(/\d+/g, ":id")} overflows by ${overflow}px at ${width}px. Elements: ${JSON.stringify(overflowing)}`);
        }
      }
    }
    await student.setViewportSize({ width: 320, height: 900 });
    await student.goto(site.origin + `/student/assignments?open=${example.assign_id}`);
    await student.locator("summary").filter({ hasText: "Contents" }).press("Enter");
    await student.getByRole("navigation", { name: "Assignment questions" }).getByRole("link", { name: /Question 1/ }).waitFor();
    assert.ok(await student.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "Question contents must fit at 320px");
    assert.deepEqual(errors, [], "App pages should not throw in Chromium");
    for (const page of [publicPage, student, teacher]) assert.equal(await page.locator("canvas").count(), 0);
    timings.sort((a, b) => a - b);
    console.log(`Sample browser navigations: ${timings.length} measured, p95 ${Math.round(timings[Math.ceil(timings.length * 0.95) - 1])} ms to heading`);
  } finally {
    await browser?.close();
    await site.close();
  }
});
