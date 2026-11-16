// Screenshots of the main pages for design reviews (before / after).
//
//   npx next start -p 3300
//   DESIGN_URL=http://localhost:3300 DESIGN_SHOTS=<folder> npx tsx scripts/design-shots.ts
//
// Options (environment):
//   DESIGN_PAGES   comma-separated page keys (default: all, see PAGES)
//   DESIGN_THEMES  cedar,winter (default: cedar,winter)
//   DESIGN_MODES   light,dark (default: light,dark)
//   DESIGN_WIDTHS  360,768,1366,1920 (default: 1366)
//   DESIGN_FULL    1 = also a full-page screenshot per combination
//
// Signs in as the demo accounts with the same session cookie as the smoke
// test (AUTH_SECRET from the environment; never printed). Snow is left on,
// as a visitor sees it; the page is given time for its entry motion.

import "dotenv/config";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { chromium } from "playwright";
import { PrismaClient } from "../src/generated/prisma/client";
import { COOKIE, sessionCookie } from "./session-cookie";

const BASE = process.env.DESIGN_URL ?? "http://localhost:3300";
const SHOTS = process.env.DESIGN_SHOTS;
if (!SHOTS) throw new Error("Set DESIGN_SHOTS to the folder for the screenshots");
const host = new URL(BASE).hostname;
if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) {
  throw new Error("DESIGN_URL must be a local server (it carries a demo session cookie)");
}

const AMINE = "amine.tazi@schola.test";
const LEILA = "leila.benali@schola.test";
const SARA = "sara.idrissi@schola.test";

const list = (value: string | undefined, fallback: string[]) =>
  value ? value.split(",").map((v) => v.trim()).filter(Boolean) : fallback;

async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  const assignment = async (title: string) =>
    (await db.assignment.findFirstOrThrow({ where: { title }, select: { id: true } })).id;
  const [problemSet, cafeCase] = await Promise.all(["Problem Set 3", "Café case study"].map(assignment));
  // A course with five students or more, so class statistics are shown.
  const csc2302 = (await db.course.findFirstOrThrow({ where: { code: "CSC 2302" }, select: { id: true } })).id;
  const amineId = (await db.user.findUniqueOrThrow({ where: { email: AMINE }, select: { id: true } })).id;

  const PAGES: Record<string, { path: string; as: string | null }> = {
    landing: { path: "/", as: null },
    "sign-in": { path: "/sign-in", as: null },
    "student-home": { path: "/student", as: AMINE },
    "instructor-home": { path: "/instructor", as: LEILA },
    "assignment-book": { path: `/student/assignments?open=${cafeCase}`, as: AMINE },
    "grade-review": { path: `/instructor/grading/${problemSet}`, as: LEILA },
    insights: { path: "/instructor/insights", as: LEILA },
    "insights-data": { path: `/instructor/insights?course=${csc2302}`, as: LEILA },
    // Step 4 groups.
    "student-courses": { path: "/student/courses", as: AMINE },
    "student-course": { path: `/student/courses/${csc2302}`, as: AMINE },
    "instructor-courses": { path: "/instructor/courses", as: LEILA },
    "instructor-course": { path: `/instructor/courses/${csc2302}`, as: LEILA },
    materials: { path: `/instructor/courses/${csc2302}/materials`, as: LEILA },
    questions: { path: `/instructor/courses/${csc2302}/questions`, as: LEILA },
    assessments: { path: `/instructor/courses/${csc2302}/assessments`, as: LEILA },
    assessment: { path: `/instructor/courses/${csc2302}/assessments/seed-quiz-csc-2302-quiz-2`, as: LEILA },
    assistant: { path: `/instructor/courses/${csc2302}/assistant`, as: LEILA },
    "student-assignments": { path: "/student/assignments", as: AMINE },
    "instructor-assignments": { path: "/instructor/assignments", as: LEILA },
    "instructor-assignment": { path: `/instructor/assignments/${problemSet}`, as: LEILA },
    criteria: { path: `/instructor/assignments/${problemSet}/criteria`, as: LEILA },
    practice: { path: "/student/practice", as: AMINE },
    "practice-session": { path: "/student/practice/seed-practice-sara-security-dilemma-1", as: SARA },
    check: { path: "/student/check/seed-check-sara-ir-1", as: SARA },
    progress: { path: "/student/progress", as: AMINE },
    breakdown: { path: "/student/assessments/seed-quiz-csc-2302-quiz-2", as: AMINE },
    grading: { path: "/instructor/grading", as: LEILA },
    release: { path: `/instructor/grading/${problemSet}/release`, as: LEILA },
    feedback: { path: `/instructor/grading/${problemSet}/feedback`, as: LEILA },
    students: { path: `/instructor/students?course=${csc2302}&student=${amineId}`, as: LEILA },
    "student-settings": { path: "/student/settings", as: AMINE },
    "instructor-settings": { path: "/instructor/settings", as: LEILA },
  };

  const pages = list(process.env.DESIGN_PAGES, Object.keys(PAGES));
  const themes = list(process.env.DESIGN_THEMES, ["cedar", "winter"]);
  const modes = list(process.env.DESIGN_MODES, ["light", "dark"]);
  const widths = list(process.env.DESIGN_WIDTHS, ["1366"]).map(Number);
  const full = process.env.DESIGN_FULL === "1";

  const cookies = new Map<string, string>();
  for (const email of [AMINE, LEILA, SARA]) cookies.set(email, (await sessionCookie(db, email)).slice(COOKIE.length + 1));
  await db.$disconnect();

  mkdirSync(SHOTS!, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const key of pages) {
      const target = PAGES[key];
      if (!target) throw new Error(`Unknown page ${key}`);
      for (const theme of themes) {
        for (const mode of modes) {
          for (const width of widths) {
            const mobile = width < 768;
            const context = await browser.newContext({
              viewport: { width, height: width >= 1920 ? 1080 : width >= 1366 ? 768 : width >= 768 ? 1024 : 740 },
              deviceScaleFactor: 1,
              isMobile: mobile,
              hasTouch: mobile,
              colorScheme: mode === "dark" ? "dark" : "light",
            });
            if (target.as) {
              await context.addCookies([
                { name: COOKIE, value: cookies.get(target.as)!, domain: host, path: "/", httpOnly: true, sameSite: "Lax" },
              ]);
            }
            await context.addInitScript(
              ([t, m]) => {
                try {
                  localStorage.setItem("schola-theme", t);
                  localStorage.setItem("schola-mode", m);
                } catch {}
              },
              [theme, mode]
            );
            const page = await context.newPage();
            await page.goto(BASE + target.path, { waitUntil: "networkidle" });
            await page.waitForTimeout(1500);
            const name = `${key}--${theme}-${mode}--${width}`;
            await page.screenshot({ path: path.join(SHOTS!, `${name}.png`) });
            if (full) {
              // Scroll-driven reveals (.reveal) keep sections below the fold hidden
              // until scrolled to; a full-page capture does not scroll, so show them.
              await page.addStyleTag({ content: ".reveal { animation: none !important; }" });
              await page.screenshot({ path: path.join(SHOTS!, `${name}--full.png`), fullPage: true });
            }
            console.log(`saved ${name}`);
            await context.close();
          }
        }
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
