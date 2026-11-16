// Short screen recordings of the motion (design reviews), real browser.
//
//   npx next start -p 3300
//   DESIGN_URL=http://localhost:3300 DESIGN_VIDEOS=<folder> npx tsx scripts/design-motion.ts
//
// Records (WebM, 1366 × 768, Cedar Hall light, snow off so the motion of the
// interface is what you see):
//   1-page-change      instructor home → Class insights → Students (View Transitions)
//   2-scroll-reveal    Class insights scrolled down and back (scroll-driven reveals)
//   3-hover-press      hovering ledger rows and pressing a button on the instructor home
//   4-book-turn        the assignment book: next, next, previous (curl, shadow, ease)
//   5-reduced-motion   the page change again with prefers-reduced-motion: reduce
//   6-snow-light       the landing page, snow on, light mode, the mouse moving (depth parallax)
//   7-snow-dark        the student home, snow on, dark mode
// Signs in with the smoke test's session cookie (AUTH_SECRET from the environment, never printed).

import "dotenv/config";
import { mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { chromium, type Browser, type Page } from "playwright";
import { PrismaClient } from "../src/generated/prisma/client";
import { COOKIE, sessionCookie } from "./session-cookie";

const BASE = process.env.DESIGN_URL ?? "http://localhost:3300";
const OUT = process.env.DESIGN_VIDEOS;
if (!OUT) throw new Error("Set DESIGN_VIDEOS to the folder for the recordings");
const host = new URL(BASE).hostname;
if (!["localhost", "127.0.0.1", "[::1]"].includes(host)) {
  throw new Error("DESIGN_URL must be a local server (it carries a demo session cookie)");
}

const SIZE = { width: 1366, height: 768 };

async function record(
  browser: Browser,
  name: string,
  cookie: string,
  reduced: boolean,
  run: (page: Page) => Promise<void>,
  look: { mode: "light" | "dark"; snow: boolean } = { mode: "light", snow: false }
) {
  const context = await browser.newContext({
    viewport: SIZE,
    recordVideo: { dir: OUT!, size: SIZE },
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  await context.addCookies([{ name: COOKIE, value: cookie, domain: host, path: "/", httpOnly: true, sameSite: "Lax" }]);
  await context.addInitScript(({ mode, snow }) => {
    try {
      localStorage.setItem("schola-theme", "cedar");
      localStorage.setItem("schola-mode", mode);
      if (snow) localStorage.removeItem("schola-snow-off");
      else localStorage.setItem("schola-snow-off", "1");
    } catch {}
  }, look);
  const page = await context.newPage();
  await run(page);
  await page.waitForTimeout(600);
  const video = page.video();
  await context.close();
  if (video) renameSync(await video.path(), path.join(OUT!, `${name}.webm`));
  console.log(`recorded ${name}`);
}

async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  const leila = (await sessionCookie(db, "leila.benali@schola.test")).slice(COOKIE.length + 1);
  const amine = (await sessionCookie(db, "amine.tazi@schola.test")).slice(COOKIE.length + 1);
  const csc2302 = (await db.course.findFirstOrThrow({ where: { code: "CSC 2302" }, select: { id: true } })).id;
  const cafe = (await db.assignment.findFirstOrThrow({ where: { title: "Café case study" }, select: { id: true } })).id;
  await db.$disconnect();

  mkdirSync(OUT!, { recursive: true });
  const browser = await chromium.launch();
  const nav = (page: Page, label: string) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: label });
  try {
    const pageChange = async (page: Page) => {
      await page.goto(`${BASE}/instructor`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1200);
      await nav(page, "Class insights").click();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1200);
      await nav(page, "Students").click();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1200);
      await nav(page, "Dashboard").click();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1000);
    };
    await record(browser, "1-page-change", leila, false, pageChange);

    await record(browser, "2-scroll-reveal", leila, false, async (page) => {
      await page.goto(`${BASE}/instructor/insights?course=${csc2302}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      for (let i = 0; i < 24; i++) {
        await page.mouse.wheel(0, 90);
        await page.waitForTimeout(60);
      }
      await page.waitForTimeout(600);
      for (let i = 0; i < 24; i++) {
        await page.mouse.wheel(0, -90);
        await page.waitForTimeout(60);
      }
    });

    await record(browser, "3-hover-press", leila, false, async (page) => {
      await page.goto(`${BASE}/instructor`, { waitUntil: "networkidle" });
      await page.waitForTimeout(900);
      const rows = page.locator("main a[href^='/instructor/insights?course=']");
      for (let i = 0; i < Math.min(4, await rows.count()); i++) {
        await rows.nth(i).hover();
        await page.waitForTimeout(450);
      }
      const button = page.getByRole("link", { name: "Review now" });
      await button.hover();
      await page.waitForTimeout(400);
      const box = await button.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(350);
        await page.mouse.move(box.x - 40, box.y - 40); // release away from it: no navigation
        await page.mouse.up();
      }
      await page.waitForTimeout(500);
    });

    await record(browser, "4-book-turn", amine, false, async (page) => {
      await page.goto(`${BASE}/student/assignments?open=${cafe}`, { waitUntil: "networkidle" });
      const book = page.getByRole("region", { name: "Café case study" });
      await book.scrollIntoViewIfNeeded();
      await page.waitForTimeout(900);
      const next = book.getByRole("button", { name: /^Next/ });
      const previous = book.getByRole("button", { name: /^Previous/ });
      await next.click();
      await page.waitForTimeout(1300);
      await next.click().catch(() => undefined);
      await page.waitForTimeout(1300);
      await previous.click();
      await page.waitForTimeout(1300);
    });

    await record(browser, "5-reduced-motion", leila, true, pageChange);

    await record(
      browser,
      "6-snow-light",
      leila,
      false,
      async (page) => {
        await page.context().clearCookies(); // the landing page is for visitors
        await page.goto(BASE, { waitUntil: "networkidle" });
        await page.waitForTimeout(2500);
        for (let i = 0; i <= 40; i++) {
          await page.mouse.move(200 + i * 24, 200 + Math.sin(i / 6) * 160);
          await page.waitForTimeout(70);
        }
        await page.waitForTimeout(2500);
      },
      { mode: "light", snow: true }
    );

    await record(
      browser,
      "7-snow-dark",
      amine,
      false,
      async (page) => {
        await page.goto(`${BASE}/student`, { waitUntil: "networkidle" });
        await page.waitForTimeout(6000);
      },
      { mode: "dark", snow: true }
    );
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
