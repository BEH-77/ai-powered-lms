// The page background stays still while the panels scroll (real browser).
//
//   npx next start -p 3310
//   BACKDROP_URL=http://localhost:3310 BACKDROP_SHOTS=<folder> npx tsx scripts/backdrop-check.ts
//
// For each page × width (1920, 1366, 360): scrolls from the top to the bottom
// and back, measures the frame rate while scrolling, and at the top, middle
// and bottom checks that the background layer covers the window at the same
// place and size (it never scrolls, ends, resizes or repeats), that there is
// exactly one background photo, and saves a screenshot. Also records which
// photo file the browser picked and whether three.js was loaded.

import "dotenv/config";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { chromium, type Page } from "playwright";
import { PrismaClient } from "../src/generated/prisma/client";
import { COOKIE, sessionCookie } from "./session-cookie";

const BASE = process.env.BACKDROP_URL ?? "http://localhost:3310";
const SHOTS = process.env.BACKDROP_SHOTS;
const host = new URL(BASE).hostname;
if (!["localhost", "127.0.0.1", "[::1]"].includes(host) && !BASE.startsWith("https:")) {
  throw new Error("BACKDROP_URL must be a local server or https (it carries a demo session cookie)");
}

const PAGES = [
  { path: "/", as: null },
  { path: "/sign-in", as: null },
  { path: "/student", as: "amine.tazi@schola.test" },
  { path: "/student/progress", as: "amine.tazi@schola.test" },
  { path: "/instructor/insights", as: "leila.benali@schola.test" },
];
const WIDTHS = [
  { name: "1920", width: 1920, height: 1080, mobile: false },
  { name: "1366", width: 1366, height: 768, mobile: false },
  { name: "360", width: 360, height: 740, mobile: true },
];

// A string, not a function: tsx would add a helper the page does not have.
const START_FRAMES = `(() => { window.__f = []; window.__s = false; let l = performance.now();
  function t(n) { window.__f.push(n - l); l = n; if (!window.__s) requestAnimationFrame(t); } requestAnimationFrame(t); })()`;
const STOP_FRAMES = `(() => { window.__s = true; const f = window.__f.slice(2); const s = [...f].sort((a, b) => a - b);
  return { fps: Math.round(f.length / f.reduce((a, b) => a + b, 0) * 1000), p95: Math.round(s[Math.floor(s.length * 0.95)] || 0), long: f.filter((x) => x > 34).length }; })()`;

/** Where the background is, how many background photos exist, and which file shows. */
const STATE = `(() => {
  const layer = document.querySelector(".campus-backdrop");
  const r = layer ? layer.getBoundingClientRect() : null;
  const photos = document.querySelectorAll(".campus-backdrop img");
  const img = photos[0];
  const before = getComputedStyle(document.body, "::before").backgroundImage;
  return {
    top: r ? Math.round(r.top) : null, height: r ? Math.round(r.height) : null, width: r ? Math.round(r.width) : null,
    // The visible area (clientWidth/Height: without the scroll bar).
    covers: r ? r.top <= 0 && r.left <= 0 && r.bottom >= document.documentElement.clientHeight - 1 && r.right >= document.documentElement.clientWidth - 1 : false, // 1 px: sub-pixel scroll bar widths
    position: layer ? getComputedStyle(layer).position : null,
    photos: photos.length, bodyBefore: before && before !== "none" ? before : null,
    file: img ? (img.currentSrc || img.src).split("/").pop() : null,
    snow: !!document.querySelector(".campus-backdrop canvas"), three: "__THREE__" in window,
    live: document.documentElement.hasAttribute("data-backdrop-live"),
    scrollY: Math.round(scrollY), max: Math.round(document.documentElement.scrollHeight - innerHeight),
  };
})()`;

type State = {
  top: number | null; height: number | null; width: number | null; covers: boolean; position: string | null;
  photos: number; bodyBefore: string | null; file: string | null; snow: boolean; three: boolean; live: boolean;
  scrollY: number; max: number;
};

async function scrollTo(page: Page, mobile: boolean, target: number) {
  for (let i = 0; i < 400; i++) {
    const y = (await page.evaluate("Math.round(scrollY)")) as number;
    if (Math.abs(y - target) < 4) break;
    const step = Math.sign(target - y) * Math.min(120, Math.abs(target - y));
    if (mobile) await page.evaluate((d) => window.scrollBy(0, d), step);
    else await page.mouse.wheel(0, step);
    await page.waitForTimeout(32);
  }
}

async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const browser = await chromium.launch({
    headless: false,
    args: ["--ignore-gpu-blocklist", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--disable-features=CalculateNativeWinOcclusion"],
  });
  const problems: string[] = [];
  try {
    const warm = await browser.newContext();
    await (await warm.newPage()).goto(BASE + "/", { waitUntil: "load" });
    await new Promise((r) => setTimeout(r, 3000));
    await warm.close();

    console.log("page                  width  down fps (p95, long)  up fps (p95, long)  photo file           snow  3D   still");
    for (const target of PAGES) {
      const cookie = target.as ? await sessionCookie(db, target.as) : null;
      for (const size of WIDTHS) {
        const context = await browser.newContext({
          viewport: { width: size.width, height: size.height },
          deviceScaleFactor: size.mobile ? 3 : 1,
          isMobile: size.mobile,
          hasTouch: size.mobile,
        });
        if (cookie) await context.addCookies([{ name: COOKIE, value: cookie.slice(COOKIE.length + 1), url: BASE }]);
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
        await page.goto(BASE + target.path, { waitUntil: "load" });
        await page.waitForTimeout(3500);

        const states: State[] = [];
        const shot = async (where: string) => {
          states.push((await page.evaluate(STATE)) as State);
          if (SHOTS) {
            mkdirSync(SHOTS, { recursive: true });
            const name = `${target.path === "/" ? "landing" : target.path.slice(1).replace(/\//g, "_")}-${size.name}-${where}.png`;
            await page.screenshot({ path: path.join(SHOTS, name) });
          }
        };
        // Pass 1: position checks and screenshots (a screenshot stalls frames,
        // so frame rates are measured in separate passes).
        await shot("top");
        const max = states[0].max;
        await scrollTo(page, size.mobile, Math.round(max / 2));
        await shot("middle");
        await scrollTo(page, size.mobile, max);
        await shot("bottom");
        await scrollTo(page, size.mobile, 0);
        await page.waitForTimeout(500);
        // Pass 2 and 3: frame rate scrolling down to the bottom, then back up.
        // A page that does not scroll: frame rate over two idle seconds.
        type Frames = { fps: number; p95: number; long: number };
        let down: Frames;
        let up: Frames;
        if (max < 40) {
          await page.evaluate(START_FRAMES);
          await page.waitForTimeout(2000);
          down = up = (await page.evaluate(STOP_FRAMES)) as Frames;
        } else {
          await page.evaluate(START_FRAMES);
          await scrollTo(page, size.mobile, max);
          down = (await page.evaluate(STOP_FRAMES)) as Frames;
          await page.evaluate(START_FRAMES);
          await scrollTo(page, size.mobile, 0);
          up = (await page.evaluate(STOP_FRAMES)) as Frames;
        }

        const first = states[0];
        const still = states.every(
          (s) => s.position === "fixed" && s.covers && s.top === first.top && s.height === first.height && s.width === first.width
        );
        const label = `${target.path} @ ${size.name}`;
        if (!still) problems.push(`${label}: the background moved or did not cover the window ${JSON.stringify(states)}`);
        if (states.some((s) => s.photos !== 1)) problems.push(`${label}: ${first.photos} background photos`);
        if (first.bodyBefore) problems.push(`${label}: a second background on body::before`);
        const isApp = target.as !== null;
        if (isApp && states.some((s) => s.three)) problems.push(`${label}: three.js loaded inside the app`);
        if (errors.length) problems.push(`${label}: console errors: ${errors.join(" | ").slice(0, 300)}`);
        console.log(
          target.path.padEnd(22) +
            size.name.padEnd(7) +
            `${down.fps} (${down.p95} ms, ${down.long})`.padEnd(22) +
            `${up.fps} (${up.p95} ms, ${up.long})`.padEnd(20) +
            String(first.file).padEnd(21) +
            (first.snow ? "yes   " : "no    ") +
            (states.some((s) => s.three) ? "yes  " : "no   ") +
            (still ? `yes (page ${max + size.height} px${max < 40 ? ", no scroll: idle fps" : ""})` : "NO")
        );
        await context.close();
      }
    }
  } finally {
    await browser.close();
    await db.$disconnect();
  }
  console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join("\n- ")}` : "\nBackground still on every page and width.");
  process.exitCode = problems.length ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
