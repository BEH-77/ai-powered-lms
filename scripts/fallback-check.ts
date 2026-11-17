// The 3D pass's fallbacks that scene-check.ts and depth-shots.ts do not cover
// (3D pass, Step 3), in a real browser:
//
//   npx next start -p 3310
//   FALLBACK_URL=http://localhost:3310 npx tsx scripts/fallback-check.ts
//
//  - low-power devices (under 4 GB memory, under 4 threads, data saver): the
//    2D snow on the landing page and sign-in, three.js never downloaded;
//  - the 3D scene losing its WebGL context, and one of its images failing to
//    download: the 2D snow takes over, no script error;
//  - a theme switch while things move: the 3D scene keeps running; a tilting
//    card keeps tilting and its light changes colour; the 2D snow stays;
//  - touch: on a phone and on a touch screen with a mouse, a touch never tilts
//    a card or shifts the background;
//  - the "check your email" mark: an old one does nothing, a fresh one makes
//    only the first app page settle in (a reload does not), and it survives a
//    visit to a public page first;
//  - the keyboard: Tab through student home (mouse resting on a card) and the
//    assignments book: nothing focused inside a tilted card or a decorative
//    layer, no focus ring cut off by a clipping parent, Tab follows the
//    document order (no positive tabindex, nothing focusable on hidden pages).
// Reduced motion, "Falling snow" off and no WebGL are in scene-check.ts (public
// pages) and depth-shots.ts (the app). Exit code 1 if any check fails.
// Signs in as the demo student with the smoke test's session cookie.

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { PrismaClient } from "../src/generated/prisma/client";
import { ENTER_FRESH_MS, ENTER_KEY } from "../src/lib/depth";
import { sessionCookie } from "./session-cookie";

const BASE = process.env.FALLBACK_URL ?? "http://localhost:3310";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(BASE).hostname)) {
  throw new Error("FALLBACK_URL must be a local server (it carries a demo session cookie)");
}
const DESKTOP = { width: 1366, height: 768 };
const PHONE = { width: 360, height: 740 };
const GPU = [
  "--ignore-gpu-blocklist",
  "--disable-renderer-backgrounding",
  "--disable-backgrounding-occluded-windows",
  "--disable-features=CalculateNativeWinOcclusion",
  // Off screen: the real mouse resting over the window would move the page.
  "--window-position=-4000,0",
];
const MATTE = "/images/campus/campus-matte-1280.webp";

// Strings, not functions: tsx would add a helper the page does not have.
const STATE = `(() => {
  const layer = document.querySelector(".campus-backdrop__scene");
  return {
    scene: !!layer, ready: !!layer && layer.hasAttribute("data-ready"),
    canvases: document.querySelectorAll(".campus-backdrop canvas").length,
    snow2d: !!document.querySelector(".campus-backdrop__snow"),
    three: "__THREE__" in window,
    threeRequested: performance.getEntriesByType("resource").some((e) => e.name.endsWith(".js") && e.encodedBodySize > 150000),
  };
})()`;
type State = { scene: boolean; ready: boolean; canvases: number; snow2d: boolean; three: boolean; threeRequested: boolean };
const START_FRAMES = `(() => { window.__f = []; window.__s = false; let l = performance.now();
  function t(n) { window.__f.push(n - l); l = n; if (!window.__s) requestAnimationFrame(t); } requestAnimationFrame(t); })()`;
const STOP_FRAMES = `(() => { window.__s = true; const f = window.__f.slice(2);
  return Math.round(f.length / f.reduce((a, b) => a + b, 0) * 1000); })()`;
// Records whether <html data-entering> was ever set on this page (it may be gone by "load").
const WATCH_ENTERING = `window.__entering = false;
  new MutationObserver(() => { if (document.documentElement.hasAttribute("data-entering")) window.__entering = true; })
    .observe(document, { attributes: true, subtree: true, attributeFilter: ["data-entering"] });`;
const ENTERED = `window.__entering || document.documentElement.hasAttribute("data-entering")`;
const PHOTO = `getComputedStyle(document.querySelector(".campus-backdrop__photo")).transform`;
const SET_MODE = (mode: string) => `document.documentElement.dataset.mode = ${JSON.stringify(mode)}`;

const problems: string[] = [];
const rows: string[] = [];
const check = (ok: boolean, message: string) => {
  if (!ok) problems.push(message);
  return ok;
};
const yes = (ok: boolean) => (ok ? "yes" : "NO");

type Open = {
  size?: { width: number; height: number };
  cookie?: string | null;
  /** Set once in localStorage before the first page runs ("@now" / "@old" = a time stamp). */
  storage?: Record<string, string>;
  init?: string;
  mobile?: boolean;
  touch?: boolean;
  /** Console messages expected in this run (e.g. a blocked download). */
  allow?: RegExp;
};

async function signIn(ctx: BrowserContext, cookie: string) {
  const at = cookie.indexOf("=");
  await ctx.addCookies([
    { name: cookie.slice(0, at), value: cookie.slice(at + 1), domain: new URL(BASE).hostname, path: "/", httpOnly: true, sameSite: "Lax" },
  ]);
}

async function open(browser: Browser, options: Open = {}) {
  const ctx: BrowserContext = await browser.newContext({
    viewport: options.size ?? DESKTOP,
    isMobile: options.mobile ?? false,
    hasTouch: options.touch ?? false,
  });
  if (options.cookie) await signIn(ctx, options.cookie);
  if (options.storage) {
    const old = Date.now() - ENTER_FRESH_MS - 60_000;
    // Once per tab, not on every page load (init scripts run on each navigation).
    await ctx.addInitScript(`try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1");
      for (const [k, v] of Object.entries(${JSON.stringify(options.storage)}))
        localStorage.setItem(k, v === "@now" ? String(Date.now()) : v === "@old" ? String(${old}) : v); } } catch {}`);
  }
  if (options.init) await ctx.addInitScript(options.init);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !(options.allow && options.allow.test(message.text()))) errors.push(message.text());
  });
  return { ctx, page, errors };
}

const state = (page: Page) => page.evaluate(STATE) as Promise<State>;
const sceneReady = (page: Page) =>
  page.waitForSelector(".campus-backdrop__scene[data-ready]", { timeout: 20000, state: "attached" }).then(() => true, () => false);
const snowShown = (page: Page) =>
  page.waitForSelector(".campus-backdrop__snow", { timeout: 15000, state: "attached" }).then(() => true, () => false);

/** The first card on screen without a book. */
async function plainCard(page: Page) {
  const cards = page.locator("main section.glass-card");
  const count = await cards.count();
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    if ((await card.locator('[aria-roledescription="book"]').count()) > 0) continue;
    const box = await card.boundingBox();
    const height = page.viewportSize()?.height ?? 768;
    if (box && box.y >= 60 && box.y + 80 < height && box.width > 200) return box;
  }
  return null;
}

async function lowPower(browser: Browser) {
  const devices = [
    ["under 4 GB memory", `Object.defineProperty(Navigator.prototype, "deviceMemory", { get: () => 2 });`],
    ["under 4 threads", `Object.defineProperty(Navigator.prototype, "hardwareConcurrency", { get: () => 2 });`],
    ["data saver", `Object.defineProperty(Navigator.prototype, "connection", { get: () => ({ saveData: true }) });`],
  ] as const;
  for (const [name, init] of devices) {
    for (const path of name === "under 4 GB memory" ? ["/", "/sign-in"] : ["/"]) {
      const { ctx, page, errors } = await open(browser, { init });
      await page.goto(BASE + path, { waitUntil: "load" });
      const shown = await snowShown(page);
      await page.waitForTimeout(1500);
      const s = await state(page);
      const label = `${name}, ${path}`;
      check(shown && s.snow2d && !s.scene, `${label}: expected the 2D snow, found scene ${s.scene} · 2D ${s.snow2d}`);
      check(!s.three && !s.threeRequested, `${label}: three.js was downloaded`);
      check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
      rows.push(`${label.padEnd(30)} 2D snow ${yes(s.snow2d && !s.scene)} · three.js ${s.three || s.threeRequested ? "LOADED" : "not loaded"}`);
      await ctx.close();
    }
  }
}

async function sceneFailures(browser: Browser) {
  // The WebGL context is lost while the scene runs (driver reset, too many contexts).
  {
    const { ctx, page, errors } = await open(browser);
    await page.goto(BASE + "/", { waitUntil: "load" });
    const ready = await sceneReady(page);
    check(ready, "context lost: the scene never started, nothing to lose");
    await page.evaluate(`document.querySelector(".campus-backdrop__scene canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()`);
    const shown = await snowShown(page);
    const s = await state(page);
    check(shown && s.snow2d && !s.scene, `context lost: expected the 2D snow, found scene ${s.scene} · 2D ${s.snow2d}`);
    check(errors.length === 0, `context lost: console errors: ${errors.join(" | ")}`);
    rows.push(`${"WebGL context lost, /".padEnd(30)} 2D snow took over: ${yes(shown && !s.scene)} · canvases ${s.canvases}`);
    await ctx.close();
  }
  // One of the scene's images cannot be downloaded.
  {
    const { ctx, page, errors } = await open(browser, { allow: /Failed to load resource/ });
    await page.route("**" + MATTE, (route) => route.abort("failed"));
    await page.goto(BASE + "/", { waitUntil: "load" });
    const shown = await snowShown(page);
    await page.waitForTimeout(500);
    const s = await state(page);
    check(shown && s.snow2d && !s.scene, `image failed: expected the 2D snow, found scene ${s.scene} · 2D ${s.snow2d}`);
    check(errors.length === 0, `image failed: console errors: ${errors.join(" | ")}`);
    rows.push(`${"scene image fails, /".padEnd(30)} 2D snow took over: ${yes(shown && !s.scene)} · canvases ${s.canvases}`);
    await ctx.close();
  }
}

async function themeSwitch(browser: Browser, cookie: string) {
  // The 3D scene: switch light → dark → light while the cursor moves the camera.
  {
    const { ctx, page, errors } = await open(browser, { storage: { "schola-mode": "light" } });
    await page.goto(BASE + "/", { waitUntil: "load" });
    const ready = await sceneReady(page);
    await page.waitForTimeout(800);
    await page.evaluate(START_FRAMES);
    for (let i = 0; i <= 60; i++) {
      await page.mouse.move(DESKTOP.width * (0.2 + 0.6 * (i / 60)), DESKTOP.height * 0.5);
      if (i === 15 || i === 45) await page.evaluate(SET_MODE("dark"));
      if (i === 30) await page.evaluate(SET_MODE("light"));
      await page.waitForTimeout(30);
    }
    const fps = (await page.evaluate(STOP_FRAMES)) as number;
    const s = await state(page);
    check(ready && s.ready && s.canvases === 1, `theme switch, /: the scene did not keep running (ready ${s.ready}, canvases ${s.canvases})`);
    check(errors.length === 0, `theme switch, /: console errors: ${errors.join(" | ")}`);
    rows.push(`${"theme switch mid-move, /".padEnd(30)} scene kept: ${yes(s.ready && s.canvases === 1)} · ${fps} fps during the switches`);
    await ctx.close();
  }
  // The app: a card tilting under the cursor while the mode changes.
  {
    const { ctx, page, errors } = await open(browser, { cookie, storage: { "schola-mode": "light" } });
    await page.goto(BASE + "/student", { waitUntil: "load" });
    await page.waitForTimeout(1500);
    const box = await plainCard(page);
    if (check(!!box, "theme switch, /student: no plain card on screen") && box) {
      await page.mouse.move(box.x + box.width * 0.25, box.y + 30, { steps: 6 });
      await page.waitForTimeout(300);
      const glare = `(() => { const s = document.querySelector("[data-tilting] .tilt-glare > span"); return s ? getComputedStyle(s).backgroundImage : "none"; })()`;
      const before = (await page.evaluate(glare)) as string;
      await page.evaluate(SET_MODE("dark"));
      await page.mouse.move(box.x + box.width * 0.3, box.y + 40, { steps: 4 });
      await page.waitForTimeout(300);
      const after = (await page.evaluate(glare)) as string;
      const tilting = await page.locator("[data-tilting]").count();
      const snow = await page.locator(".campus-backdrop__snow").count();
      check(tilting === 1, `theme switch, /student: ${tilting} card(s) tilting after the switch`);
      check(before !== "none" && before !== after, "theme switch, /student: the card's light did not change colour");
      check(snow === 1, "theme switch, /student: the 2D snow is gone");
      check(errors.length === 0, `theme switch, /student: console errors: ${errors.join(" | ")}`);
      rows.push(`${"theme switch mid-tilt, /student".padEnd(30)} still tilting: ${yes(tilting === 1)} · light recoloured: ${yes(before !== after)} · snow: ${yes(snow === 1)}`);
    }
    await ctx.close();
  }
}

async function touch(browser: Browser, cookie: string) {
  for (const [name, options] of [
    ["phone 360, touch", { size: PHONE, mobile: true, touch: true }],
    ["desktop with touch screen", { size: DESKTOP, mobile: false, touch: true }],
  ] as const) {
    const { ctx, page, errors } = await open(browser, { cookie, ...options });
    await page.goto(BASE + "/student", { waitUntil: "load" });
    await page.waitForTimeout(1500);
    const rest = (await page.evaluate(PHOTO)) as string;
    const box = await plainCard(page);
    let tilted = 0;
    if (box) {
      // Watch for any tilt or shift during the taps, not only after them.
      await page.evaluate(`window.__tilted = 0; new MutationObserver(() => { if (document.querySelector("[data-tilting]")) window.__tilted++; })
        .observe(document.body, { attributes: true, subtree: true, attributeFilter: ["data-tilting"] });`);
      for (const [fx, fy] of [[0.2, 0.2], [0.8, 0.3], [0.5, 0.6]]) {
        await page.touchscreen.tap(box.x + box.width * fx, box.y + Math.min(box.height, 300) * fy);
        await page.waitForTimeout(250);
      }
      tilted = (await page.evaluate("window.__tilted")) as number;
    }
    const moved = (await page.evaluate(PHOTO)) as string;
    check(!!box, `${name}: no plain card on screen`);
    check(tilted === 0, `${name}: a touch tilted a card`);
    check(moved === rest, `${name}: a touch shifted the background (${rest} → ${moved})`);
    check(errors.length === 0, `${name}: console errors: ${errors.join(" | ")}`);
    rows.push(`${name.padEnd(30)} card tilted by touch: ${tilted ? "YES" : "no"} · background shifted: ${moved === rest ? "no" : "YES"}`);
    await ctx.close();
  }
}

async function entryMark(browser: Browser, cookie: string) {
  // An old mark (the sign-in link has expired): no settle, and the mark is cleared.
  {
    const { ctx, page } = await open(browser, { cookie, storage: { [ENTER_KEY]: "@old" }, init: WATCH_ENTERING });
    await page.goto(BASE + "/student", { waitUntil: "load" });
    const entered = (await page.evaluate(ENTERED)) as boolean;
    const kept = await page.evaluate(`localStorage.getItem(${JSON.stringify(ENTER_KEY)})`);
    check(!entered, "old mark: the first app page settled in");
    check(kept === null, "old mark: not cleared");
    rows.push(`${"old 'check your email' mark".padEnd(30)} settle: ${entered ? "ON" : "off"} · mark cleared: ${yes(kept === null)}`);
    await ctx.close();
  }
  // A fresh mark: the first app page settles in, a reload does not (used once).
  {
    const { ctx, page } = await open(browser, { cookie, storage: { [ENTER_KEY]: "@now" }, init: WATCH_ENTERING });
    await page.goto(BASE + "/student", { waitUntil: "load" });
    const first = (await page.evaluate(ENTERED)) as boolean;
    await page.reload({ waitUntil: "load" });
    const again = (await page.evaluate(ENTERED)) as boolean;
    check(first, "fresh mark: the first app page did not settle in");
    check(!again, "fresh mark: the reload settled in again (the mark was not used up)");
    rows.push(`${"fresh mark, then reload".padEnd(30)} first page settles: ${yes(first)} · reload settles: ${again ? "YES" : "no"}`);
    await ctx.close();
  }
  // A fresh mark survives a public page before the app (signed out there: a
  // signed-in visitor on "/" is sent home), then the email link signs in.
  {
    const { ctx, page } = await open(browser, { storage: { [ENTER_KEY]: "@now" }, init: WATCH_ENTERING });
    await page.goto(BASE + "/", { waitUntil: "load" });
    const onPublic = (await page.evaluate(ENTERED)) as boolean;
    await signIn(ctx, cookie);
    await page.goto(BASE + "/student", { waitUntil: "load" });
    const inApp = (await page.evaluate(ENTERED)) as boolean;
    check(!onPublic, "fresh mark: a public page settled in");
    check(inApp, "fresh mark: lost on the way through a public page");
    rows.push(`${"fresh mark via a public page".padEnd(30)} public page settles: ${onPublic ? "YES" : "no"} · app page settles: ${yes(inApp)}`);
    await ctx.close();
  }
}

// What can take the focus with Tab, in document order (radios left out: Tab
// visits one per group). Names only, to compare with what Tab really visits.
const TABBABLE = `(() => {
  const name = (e) => (e.getAttribute("aria-label") || e.textContent || e.getAttribute("name") || e.tagName).trim().replace(/\\s+/g, " ").slice(0, 40);
  const list = [...document.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]):not([type=radio]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), summary')]
    .filter((e) => !e.closest("[inert]") && e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && e.tabIndex >= 0);
  return { names: list.map(name), positive: document.querySelectorAll("[tabindex]:not([tabindex='0']):not([tabindex^='-'])").length };
})()`;
const FOCUSED = `(() => {
  const a = document.activeElement;
  if (!a || a === document.body) return null;
  const name = (e) => (e.getAttribute("aria-label") || e.textContent || e.getAttribute("name") || e.tagName).trim().replace(/\\s+/g, " ").slice(0, 40);
  const r = a.getBoundingClientRect();
  const ring = 3;
  let clipped = null;
  for (let p = a.parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
    const q = p.getBoundingClientRect();
    if (r.left - ring < q.left - 0.5 || r.right + ring > q.right + 0.5 || r.top - ring < q.top - 0.5 || r.bottom + ring > q.bottom + 0.5) {
      clipped = p.tagName.toLowerCase() + "." + String(p.className).split(" ").slice(0, 4).join(".");
      break;
    }
  }
  return { name: name(a), radio: a.type === "radio", clipped, tilted: !!a.closest("[data-tilting]"),
    decorative: !!a.closest('[aria-hidden="true"], .tilt-glare, .tilt-rim'), inert: !!a.closest("[inert]") };
})()`;
type Focused = { name: string; radio: boolean; clipped: string | null; tilted: boolean; decorative: boolean; inert: boolean };

async function keyboard(browser: Browser, cookie: string) {
  for (const path of ["/student", "/student/assignments"]) {
    const { ctx, page, errors } = await open(browser, { cookie });
    await page.goto(BASE + path, { waitUntil: "load" });
    await page.waitForTimeout(1500);
    const box = await plainCard(page);
    // The mouse rests on a card (it tilts) while the keyboard is used.
    if (box) await page.mouse.move(box.x + box.width * 0.3, box.y + 30, { steps: 5 });
    await page.waitForTimeout(300);
    const expected = (await page.evaluate(TABBABLE)) as { names: string[]; positive: number };
    const seen: Focused[] = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      await page.waitForTimeout(60);
      const f = (await page.evaluate(FOCUSED)) as Focused | null;
      if (!f) break;
      seen.push(f);
    }
    const label = `keyboard, ${path}`;
    const visited = seen.filter((f) => !f.radio).map((f) => f.name);
    const order = expected.names.slice(0, visited.length);
    const first = visited.findIndex((name, i) => name !== order[i]);
    const clipped = seen.filter((f) => f.clipped);
    check(expected.positive === 0, `${label}: ${expected.positive} element(s) with a positive tabindex`);
    check(first === -1, `${label}: Tab order differs at step ${first + 1}: "${visited[first]}" instead of "${order[first]}"`);
    check(!seen.some((f) => f.tilted), `${label}: a focused element sat in a tilted card`);
    check(!seen.some((f) => f.decorative || f.inert), `${label}: focus reached a decorative layer or a hidden page`);
    check(clipped.length === 0, `${label}: focus ring cut off: ${clipped.map((f) => `"${f.name}" by ${f.clipped}`).join("; ")}`);
    check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
    rows.push(
      `${label.padEnd(30)} ${seen.length} Tab stops · order ${first === -1 ? "as in the page" : "DIFFERS"} · in a tilted card ${seen.filter((f) => f.tilted).length} · rings cut off ${clipped.length}`
    );
    await ctx.close();
  }
}

async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const cookie = await sessionCookie(db, "amine.tazi@schola.test");
  await db.$disconnect();
  const browser = await chromium.launch({ headless: false, args: GPU });
  try {
    // Warm up the GPU process and shader compiler on a throwaway page.
    const warm = await browser.newContext();
    await (await warm.newPage()).goto(BASE + "/", { waitUntil: "load" });
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await warm.close();

    await lowPower(browser);
    await sceneFailures(browser);
    await themeSwitch(browser, cookie);
    await touch(browser, cookie);
    await entryMark(browser, cookie);
    await keyboard(browser, cookie);
  } finally {
    await browser.close();
  }
  console.log(rows.join("\n"));
  if (problems.length) {
    console.log(`\n${problems.length} problem(s):\n  ${problems.join("\n  ")}`);
    process.exitCode = 1;
  } else console.log("\nAll fallback checks pass.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
