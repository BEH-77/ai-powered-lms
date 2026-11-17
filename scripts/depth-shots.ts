// Before / after material for the 3D pass, Step 2 (depth inside the app and
// the way into it), and the frame rate of each effect.
//
//   npx next start -p 3310
//   DEPTH_URL=http://localhost:3310 DEPTH_SHOTS=<folder> DEPTH_LABEL=before npx tsx scripts/depth-shots.ts
//
// Runs in a headed Chromium with the GPU on (3D transforms, View Transitions),
// its window placed off screen so the real mouse cannot move the page.
// DEPTH_DEBUG=1 also prints the last pointer moves and tilt changes.
// Screenshots (1366 × 768, Cedar Hall light unless named):
//   camera-landing / camera-sign-in / camera-check-email   the 3D camera on the way in
//   enter-start / enter-mid      first app page after "check your email" (paused)
//   parallax-left / parallax-right  student home, cursor at either edge
//   tilt-card / tilt-card-dark   student home, cursor over a card's corner
//   transition-mid               student home → My courses, paused halfway
//   book-rest, book-turn-25/50/75  the assignments book, dragged by its corner
// Prints the frame rate while the cursor moves over cards, while a page turns
// and while the cursor sweeps the background. With DEPTH_LABEL=after… it also
// checks the fallbacks (reduced motion, "Falling snow" off: no settle, no
// parallax, no tilt; reduced motion: the book flat) and exits 1 on a problem.
// Signs in as the demo student with the smoke test's session cookie
// (AUTH_SECRET is never printed).

import "dotenv/config";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { chromium, type BrowserContext, type Page } from "playwright";
import { PrismaClient } from "../src/generated/prisma/client";
import { sessionCookie } from "./session-cookie";

const BASE = process.env.DEPTH_URL ?? "http://localhost:3310";
const SHOTS = process.env.DEPTH_SHOTS;
const LABEL = process.env.DEPTH_LABEL ?? "after";
if (!SHOTS) throw new Error("Set DEPTH_SHOTS to the folder for the screenshots");
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(BASE).hostname)) {
  throw new Error("DEPTH_URL must be a local server (it carries a demo session cookie)");
}
const AMINE = "amine.tazi@schola.test";
// DEPTH_SIZE=1920x1080 for another window size (default 1366 × 768).
const [width, height] = (process.env.DEPTH_SIZE ?? "1366x768").split("x").map(Number);
const SIZE = { width, height };
const GPU = [
  "--ignore-gpu-blocklist",
  "--disable-renderer-backgrounding",
  "--disable-backgrounding-occluded-windows",
  "--disable-features=CalculateNativeWinOcclusion",
  // Off screen: the real mouse pointer resting over a visible window sends
  // its own pointer moves, and the page follows them (cards tilt, the camera turns).
  "--window-position=-4000,0",
];

// Strings, not functions: tsx would add a helper the page does not have.
const START_FRAMES = `(() => { window.__f = []; window.__s = false; let l = performance.now();
  function t(n) { window.__f.push(n - l); l = n; if (!window.__s) requestAnimationFrame(t); } requestAnimationFrame(t); })()`;
const STOP_FRAMES = `(() => { window.__s = true; const f = window.__f.slice(2); const s = [...f].sort((a, b) => a - b);
  return { fps: Math.round(f.length / f.reduce((a, b) => a + b, 0) * 1000), p95: Math.round(s[Math.floor(s.length * 0.95)] || 0), long: f.filter((x) => x > 34).length }; })()`;
// The next View Transition pauses a little before halfway (both pages on screen).
const PAUSE_NEXT_TRANSITION = `(() => {
  window.__vt = "";
  const original = document.startViewTransition;
  if (!original) { window.__vt = "unsupported"; return; }
  document.startViewTransition = function (...args) {
    document.startViewTransition = original;
    const transition = original.apply(document, args);
    transition.ready.then(() => {
      const list = document.getAnimations().filter((a) => String(a.effect?.pseudoElement ?? "").startsWith("::view-transition"));
      const end = Math.max(0, ...list.map((a) => { const t = a.effect.getComputedTiming(); return (t.delay || 0) + Number(t.duration || 0); }));
      for (const a of list) { a.pause(); a.currentTime = end * 0.45; }
      window.__vt = list.length ? list.map((a) => a.effect.pseudoElement).join(", ") : "none";
    }, () => { window.__vt = "skipped"; });
    return transition;
  };
})()`;
const RESUME_ALL = `document.getAnimations().forEach((a) => a.play())`;
// The background photo's own CSS animations (the entry settle), paused at a fraction.
const PHOTO_AT = (fraction: number) => `(() => {
  const list = document.querySelector(".campus-backdrop__photo")?.getAnimations() ?? [];
  for (const a of list) { a.pause(); a.currentTime = Number(a.effect.getComputedTiming().duration) * ${fraction}; }
  return list.length;
})()`;

type Frames = { fps: number; p95: number; long: number };
const rows: string[] = [];

async function frames(page: Page, during: () => Promise<void>): Promise<Frames> {
  await page.evaluate(START_FRAMES);
  await during();
  return (await page.evaluate(STOP_FRAMES)) as Frames;
}
const show = (f: Frames) => `${f.fps} fps (p95 ${f.p95} ms, ${f.long} long)`;

async function shot(page: Page, name: string) {
  mkdirSync(SHOTS!, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS!, `${LABEL}-${name}.png`) });
}

async function context(browser: Awaited<ReturnType<typeof chromium.launch>>, cookie: string | null, storage: Record<string, string> = {}) {
  const ctx: BrowserContext = await browser.newContext({ viewport: SIZE });
  if (cookie) {
    const at = cookie.indexOf("=");
    await ctx.addCookies([
      { name: cookie.slice(0, at), value: cookie.slice(at + 1), domain: new URL(BASE).hostname, path: "/", httpOnly: true, sameSite: "Lax" },
    ]);
  }
  await ctx.addInitScript(
    `try { for (const [k, v] of Object.entries(${JSON.stringify(storage)})) localStorage.setItem(k, v === "@now" ? String(Date.now()) : v); } catch {}`
  );
  return ctx;
}

/** The first card on screen that is not the one holding a book. */
async function plainCard(page: Page) {
  const cards = page.locator("main section.glass-card");
  const count = await cards.count();
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    if ((await card.locator('[aria-roledescription="book"]').count()) > 0) continue;
    const box = await card.boundingBox();
    if (box && box.y >= 60 && box.y + 80 < SIZE.height && box.width > 200) return box;
  }
  return null;
}

async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const cookie = await sessionCookie(db, AMINE);
  await db.$disconnect();
  const browser = await chromium.launch({ headless: false, args: GPU });
  try {
    // The way in: landing → sign-in → check your email (the 3D camera), then the first app page.
    {
      const ctx = await context(browser, null);
      const page = await ctx.newPage();
      for (const [name, url] of [
        ["camera-landing", "/"],
        ["camera-sign-in", "/sign-in"],
        ["camera-check-email", "/sign-in/check-email"],
      ] as const) {
        if (name === "camera-landing") await page.goto(BASE + url, { waitUntil: "load" });
        else if (name === "camera-sign-in") await page.getByRole("link", { name: /sign in/i }).first().click();
        else await page.goto(BASE + url, { waitUntil: "load" });
        await page.waitForURL("**" + url);
        await page.waitForSelector(".campus-backdrop__scene[data-ready]", { timeout: 20000, state: "attached" }).catch(() => null);
        await page.mouse.move(SIZE.width / 2, SIZE.height / 2);
        await page.waitForTimeout(3000);
        await shot(page, name);
      }
      await ctx.close();
    }
    {
      const ctx = await context(browser, cookie, { "schola-enter-at": "@now" });
      // Whether the page was marked before its first paint (the settle lasts about a
      // second, so it is usually over by "load"; it is replayed below to be captured).
      await ctx.addInitScript(`window.__entering = false;
        new MutationObserver(() => { if (document.documentElement.hasAttribute("data-entering")) window.__entering = true; })
          .observe(document, { attributes: true, subtree: true, attributeFilter: ["data-entering"] });`);
      const page = await ctx.newPage();
      await page.goto(BASE + "/student", { waitUntil: "load" });
      const marked = await page.evaluate("window.__entering || document.documentElement.hasAttribute('data-entering')");
      await page.evaluate(`document.documentElement.removeAttribute("data-entering")`);
      await page.waitForTimeout(100);
      await page.evaluate(`document.documentElement.setAttribute("data-entering", "")`);
      const settling = (await page.evaluate(PHOTO_AT(0))) as number;
      await shot(page, "enter-start");
      await page.evaluate(PHOTO_AT(0.5));
      await shot(page, "enter-mid");
      await page.evaluate(RESUME_ALL);
      rows.push(`first app page marked to settle in: ${marked ? "yes" : "no"} · settle animations on the photo: ${settling}`);
      await ctx.close();
    }

    // Student home: parallax, tilt, a page transition.
    for (const mode of ["light", "dark"] as const) {
      const ctx = await context(browser, cookie, { "schola-mode": mode });
      if (process.env.DEPTH_DEBUG) {
        await ctx.addInitScript(`window.__log = [];
          const name = (el) => el?.closest?.("[data-tilt]")?.querySelector("h2")?.textContent ?? (el?.tagName ?? "?");
          addEventListener("pointermove", (e) => { const l = window.__log; const n = "move " + Math.round(e.clientX) + "," + Math.round(e.clientY) + " → " + name(e.target);
            if (l[l.length - 1] !== n) l.push(n); }, true);
          new MutationObserver((list) => { for (const m of list) window.__log.push((m.target.hasAttribute("data-tilting") ? "TILT " : "untilt ") + name(m.target)); })
            .observe(document, { attributes: true, subtree: true, attributeFilter: ["data-tilting"] });`);
      }
      const page = await ctx.newPage();
      await page.goto(BASE + "/student", { waitUntil: "load" });
      await page.waitForTimeout(1500);
      if (mode === "light") {
        await page.mouse.move(8, SIZE.height / 2, { steps: 8 });
        await page.waitForTimeout(1500);
        await shot(page, "parallax-left");
        const sweep = await frames(page, async () => {
          for (let i = 0; i <= 40; i++) {
            await page.mouse.move(8 + ((SIZE.width - 16) * i) / 40, SIZE.height * 0.08);
            await page.waitForTimeout(40);
          }
        });
        await page.waitForTimeout(1500);
        await shot(page, "parallax-right");
        rows.push(`background sweep (cursor over the top bar): ${show(sweep)}`);
      }
      const box = await plainCard(page);
      if (box) {
        const hover = await frames(page, async () => {
          for (let i = 0; i <= 50; i++) {
            const a = (i / 50) * Math.PI * 2;
            await page.mouse.move(box.x + box.width * (0.5 + 0.4 * Math.cos(a)), box.y + Math.min(box.height, 300) * (0.5 + 0.4 * Math.sin(a)));
            await page.waitForTimeout(40);
          }
        });
        await page.mouse.move(box.x + box.width * 0.15, box.y + Math.min(box.height, 300) * 0.2, { steps: 6 });
        await page.waitForTimeout(500);
        await shot(page, mode === "light" ? "tilt-card" : "tilt-card-dark");
        const state = await page.evaluate(`(() => {
          const card = document.querySelector("[data-tilting]");
          if (!card) return "no card tilting";
          const css = getComputedStyle(card);
          const light = (sel) => { const el = card.querySelector(sel); return el ? getComputedStyle(el).opacity : "–"; };
          const r = card.getBoundingClientRect();
          return "\\"" + (card.querySelector("h2")?.textContent ?? "?") + "\\" box " + [r.left, r.top, r.width, r.height].map(Math.round).join(",") +
            " · " + (card.style.transform.match(/rotate[XY]\\([^)]*\\)/g) ?? []).join(" ") +
            " · light at " + (card.querySelector(".tilt-glare > span")?.style.transform ?? "–") +
            " · transform " + (css.transform === "none" ? "none" : "set") + " · glare " + light(".tilt-glare") + " · rim " + light(".tilt-rim");
        })()`);
        const point = [box.x + box.width * 0.15, box.y + Math.min(box.height, 300) * 0.2].map(Math.round);
        const hit = await page.evaluate(`(() => {
          const el = document.elementFromPoint(${point[0]}, ${point[1]});
          const all = [...document.querySelectorAll("[data-tilting]")].map((c) => c.querySelector("h2")?.textContent);
          return "under the point: " + (el ? el.tagName + "." + String(el.className).slice(0, 40) : "nothing") +
            " in card " + (el?.closest("[data-tilt]")?.querySelector("h2")?.textContent ?? "none") + " · tilting: " + JSON.stringify(all);
        })()`);
        rows.push(`${mode}: cursor at ${point.join(",")}; ${hit}; first tilting card: ${state}`);
        if (process.env.DEPTH_DEBUG) rows.push(((await page.evaluate("window.__log")) as string[]).slice(-14).join("\n    "));
        if (mode === "light") rows.push(`cursor circling a card: ${show(hover)}`);
      } else rows.push(`${mode}: no plain card on screen`);
      if (mode === "light") {
        await page.mouse.move(SIZE.width - 20, SIZE.height - 20);
        // Narrow windows keep the navigation in the menu.
        const menu = page.getByRole("button", { name: "Open menu" });
        if (await menu.isVisible()) {
          await menu.click();
          await page.waitForTimeout(400);
        }
        await page.evaluate(PAUSE_NEXT_TRANSITION);
        await page.getByRole("link", { name: "My Courses" }).click();
        await page.waitForFunction("window.__vt !== ''", null, { timeout: 8000 }).catch(() => null);
        await page.waitForTimeout(150);
        rows.push(`page transition, paused: ${await page.evaluate("window.__vt")}`);
        await shot(page, "transition-mid");
        await page.evaluate(RESUME_ALL);
      }
      await ctx.close();
    }

    // The assignments book: at rest, then dragged by its corner.
    {
      const ctx = await context(browser, cookie);
      const page = await ctx.newPage();
      await page.goto(BASE + "/student/assignments", { waitUntil: "load" });
      const book = page.locator('[aria-roledescription="book"]').first();
      await book.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(1200);
      await page.mouse.move(SIZE.width - 10, 10);
      await shot(page, "book-rest");
      const frameBox = await book.locator(":scope > div").nth(0).boundingBox();
      const edge = await book.locator('[data-dir="1"]').boundingBox();
      if (frameBox && edge) {
        const x0 = edge.x + edge.width / 2;
        const y0 = edge.y + edge.height * 0.72;
        await page.mouse.move(x0, y0);
        await page.mouse.down();
        for (const p of [0.25, 0.5, 0.75]) {
          await page.mouse.move(x0 - frameBox.width * p, y0 - 10 * p, { steps: 8 });
          await page.waitForTimeout(250);
          await shot(page, `book-turn-${p * 100}`);
        }
        await page.mouse.up();
        await page.waitForTimeout(900);
        // Whole turns by the buttons, measured one by one (Next, or back from the last spread).
        const next = page.getByRole("button", { name: "Next" });
        const turns: string[] = [];
        for (let i = 0; i < 4; i++) {
          const button = (await next.isEnabled()) ? next : page.getByRole("button", { name: "Previous" });
          const turning = await frames(page, async () => {
            await button.click();
            await page.waitForTimeout(900);
          });
          turns.push(show(turning));
        }
        rows.push(`page turns (buttons): ${turns.join(" | ")}`);
      } else rows.push("book: no spread on screen");
      await ctx.close();
    }
    // Fallbacks (after only): with reduced motion or "Falling snow" off, nothing
    // tilts or shifts, the book lies flat (reduced motion) and the first app
    // page does not settle in.
    if (LABEL.startsWith("after")) {
      for (const [name, options] of [
        ["reduced motion", { reduced: true, storage: { "schola-enter-at": "@now" } }],
        ["snow off", { reduced: false, storage: { "schola-enter-at": "@now", "schola-snow-off": "1" } }],
      ] as const) {
        const ctx = await context(browser, cookie, options.storage);
        const page = await ctx.newPage();
        if (options.reduced) await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto(BASE + "/student", { waitUntil: "load" });
        const entering = await page.evaluate(`document.documentElement.hasAttribute("data-entering")`);
        await page.waitForTimeout(1200);
        const photo = page.locator(".campus-backdrop__photo");
        await page.mouse.move(8, SIZE.height / 2, { steps: 4 });
        await page.waitForTimeout(800);
        const left = await photo.evaluate((el) => getComputedStyle(el).transform);
        await page.mouse.move(SIZE.width - 8, SIZE.height / 2, { steps: 6 });
        await page.waitForTimeout(800);
        const right = await photo.evaluate((el) => getComputedStyle(el).transform);
        const box = await plainCard(page);
        if (box) await page.mouse.move(box.x + box.width * 0.2, box.y + 40, { steps: 4 });
        await page.waitForTimeout(400);
        const tilting = await page.locator("[data-tilting]").count();
        await page.goto(BASE + "/student/assignments", { waitUntil: "load" });
        await page.waitForTimeout(800);
        // Narrow windows show one page at a time: no spread, nothing angled.
        const spreads = page.locator(".book-pose");
        const pose = (await spreads.count()) ? await spreads.first().evaluate((el) => getComputedStyle(el).transform) : "one page";
        const flat = pose === "none" || pose === "one page";
        const ok = !entering && left === right && tilting === 0 && (!options.reduced || flat);
        if (!ok) process.exitCode = 1;
        rows.push(
          `${name}: entry settle ${entering ? "ON" : "off"} · background ${left === right ? "still" : "MOVES"} · cards tilting ${tilting} · book ${pose === "one page" ? "one page" : flat ? "flat" : "angled"} → ${ok ? "ok" : "PROBLEM"}`
        );
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }
  console.log(`${LABEL}:\n  ` + rows.join("\n  "));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
