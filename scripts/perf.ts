// Live performance check in a real browser (Playwright, Chromium with the GPU).
// Against a running production server:
//
//   npx next start -p 3310
//   PERF_URL=http://localhost:3310 npm run perf            all pages, all profiles
//   PERF_URL=… npm run perf -- / /sign-in                  only these paths
//   PERF_PROFILES=desktop,mobile npm run perf              only these profiles
//   PERF_SHOTS=<folder> npm run perf                       also save screenshots
//
// For every page × profile it records: Largest Contentful Paint, layout shift,
// Interaction to Next Paint (from real clicks, key presses and typing), frame
// rate and long frames while scrolling, JS heap, script bytes, console errors,
// and whether three.js was loaded (it must be only on "/" and "/sign-in").
// Signed-in pages use the demo accounts, signed in like `npm run smoke` does.
//
// Profiles: desktop 1280×800 · mobile 360×740 touch · reduced (reduced
// motion) · slow (desktop with the CPU slowed down 4×).
//
// The budget (LCP ≤ 2.5 s, CLS ≤ 0.1, INP ≤ 200 ms, ≥ 55 fps, no console
// errors) is for a mid-range laptop: the desktop, mobile and reduced runs
// decide the exit code. "slow" is a stress run, far below a mid-range
// laptop: its misses are printed (STRESS) but do not fail the run.
// Each route is requested once before measuring, so a freshly started
// server's first-request warm-up is not counted as page load time.

import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { PrismaClient } from "../src/generated/prisma/client";
import { COOKIE, sessionCookie } from "./session-cookie";

const BASE = process.env.PERF_URL ?? "http://localhost:3310";
const SHOTS = process.env.PERF_SHOTS;
// The run carries demo-account session cookies: only to a local server or over https.
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(BASE).hostname) && !BASE.startsWith("https:")) {
  throw new Error("PERF_URL must be a local server or https");
}

type Action = "theme" | "book" | "type" | "none";
type Target = { path: string; as: string | null; actions: Action[]; threeAllowed: boolean };
type Profile = { name: string; width: number; height: number; mobile?: boolean; reduced?: boolean; cpu?: number };

const PROFILES: Profile[] = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 360, height: 740, mobile: true },
  { name: "reduced", width: 1280, height: 800, reduced: true },
  { name: "slow", width: 1280, height: 800, cpu: 4 },
];

const STUDENT = "amine.tazi@schola.test";
const INSTRUCTOR = "leila.benali@schola.test";

async function targets(db: PrismaClient): Promise<Target[]> {
  const problemSet = await db.assignment.findFirst({ where: { title: "Problem Set 3" }, select: { id: true } });
  const list: Target[] = [
    { path: "/", as: null, actions: ["theme"], threeAllowed: true },
    { path: "/sign-in", as: null, actions: ["theme", "type"], threeAllowed: true },
    { path: "/student", as: STUDENT, actions: ["theme"], threeAllowed: false },
    { path: "/student/assignments", as: STUDENT, actions: ["book", "theme"], threeAllowed: false },
    { path: "/student/progress", as: STUDENT, actions: ["theme"], threeAllowed: false },
    { path: "/instructor", as: INSTRUCTOR, actions: ["theme"], threeAllowed: false },
    { path: "/instructor/insights", as: INSTRUCTOR, actions: ["theme"], threeAllowed: false },
  ];
  if (problemSet) {
    list.push({ path: `/instructor/grading/${problemSet.id}`, as: INSTRUCTOR, actions: ["book", "type"], threeAllowed: false });
  }
  return list;
}

// Collects paint, layout-shift and interaction timings from the first moment.
const OBSERVERS = `
  window.__perf = { lcp: 0, cls: 0, inp: 0, interactions: 0 };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.lcp = e.startTime; })
    .observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__perf.cls += e.value; })
    .observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) {
      if (!e.interactionId) continue;
      window.__perf.interactions++;
      window.__perf.inp = Math.max(window.__perf.inp, e.duration);
    }
  }).observe({ type: "event", buffered: true, durationThreshold: 16 });
`;

/** Frame times while the page scrolls down and back up in small wheel steps. */
async function scrollFrames(page: Page, mobile: boolean): Promise<{ fps: number; p95: number; long: number }> {
  // A string, not a function: tsx would add a helper the page does not have.
  await page.evaluate(`(() => {
    window.__frames = [];
    window.__stop = false;
    let last = performance.now();
    function tick(now) {
      window.__frames.push(now - last);
      last = now;
      if (!window.__stop) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  })()`);
  const steps = 40;
  for (let i = 0; i < steps * 2; i++) {
    const dy = i < steps ? 120 : -120;
    if (mobile) await page.evaluate((y) => window.scrollBy(0, y), dy);
    else await page.mouse.wheel(0, dy);
    await page.waitForTimeout(40);
  }
  const frames = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __stop: boolean };
    w.__stop = true;
    return w.__frames.slice(2);
  });
  const sorted = [...frames].sort((a, b) => a - b);
  const total = frames.reduce((a, b) => a + b, 0);
  return {
    fps: Math.round((frames.length / total) * 1000),
    p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
    long: frames.filter((f) => f > 50).length,
  };
}

async function interact(page: Page, actions: Action[]) {
  for (const action of actions) {
    if (action === "theme") {
      const button = page.getByRole("button", { name: /theme|appearance|cedar hall|winter quad/i }).first();
      if (await button.isVisible().catch(() => false)) {
        await button.click();
        await page.waitForTimeout(150);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(150);
      }
    }
    if (action === "book") {
      const next = page.getByRole("button", { name: /^next/i }).first();
      for (let i = 0; i < 2; i++) {
        // The last page's Next is disabled: nothing to turn.
        if ((await next.isVisible().catch(() => false)) && (await next.isEnabled().catch(() => false))) {
          await next.click();
          await page.waitForTimeout(700); // the turn takes ~520 ms
        }
      }
    }
    if (action === "type") {
      const field = page.locator("textarea:visible:not([disabled]), input[type=email]:visible:not([disabled]), input[type=text]:visible:not([disabled])").first();
      if (await field.isVisible().catch(() => false)) {
        await field.click();
        await page.keyboard.type("Checking the response time", { delay: 30 });
      }
    }
  }
}

type Result = {
  path: string;
  profile: string;
  lcp: number;
  cls: number;
  inp: number;
  interactions: number;
  fps: number;
  p95: number;
  long: number;
  heapMB: number;
  jsKB: number;
  three: boolean;
  canvas: boolean;
  errors: string[];
};

async function measure(browser: Browser, target: Target, profile: Profile, cookie: string | null): Promise<Result> {
  const context: BrowserContext = await browser.newContext({
    viewport: { width: profile.width, height: profile.height },
    deviceScaleFactor: profile.mobile ? 2 : 1,
    isMobile: profile.mobile,
    hasTouch: profile.mobile,
    reducedMotion: profile.reduced ? "reduce" : "no-preference",
  });
  if (cookie) {
    const [name, value] = [COOKIE, cookie.slice(COOKIE.length + 1)];
    await context.addCookies([{ name, value, url: BASE }]);
  }
  await context.addInitScript(OBSERVERS);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  if (profile.cpu) await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });

  const response = await page.goto(BASE + target.path, { waitUntil: "load" });
  if (!response || response.status() >= 400) errors.push(`HTTP ${response?.status()}`);
  if (new URL(page.url()).pathname !== target.path) errors.push(`redirected to ${new URL(page.url()).pathname}`);
  await page.waitForTimeout(3500); // the 3D scene loads when the page is idle

  const scroll = await scrollFrames(page, !!profile.mobile);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await interact(page, target.actions);
  await page.waitForTimeout(400);

  const perf = (await page.evaluate("window.__perf")) as { lcp: number; cls: number; inp: number; interactions: number };
  const state = await page.evaluate(() => ({
    three: "__THREE__" in window,
    canvas: !!document.querySelector("canvas"),
    js: performance
      .getEntriesByType("resource")
      .filter((e) => (e as PerformanceResourceTiming).initiatorType === "script" || e.name.endsWith(".js"))
      .reduce((sum, e) => sum + ((e as PerformanceResourceTiming).encodedBodySize || 0), 0),
  }));
  const metrics = (await cdp.send("Performance.getMetrics")).metrics;
  const heap = metrics.find((m) => m.name === "JSHeapUsedSize")?.value ?? 0;

  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    const name = `${target.path === "/" ? "landing" : target.path.slice(1).replace(/\//g, "_")}-${profile.name}.png`;
    await page.screenshot({ path: path.join(SHOTS, name) });
  }
  if (state.three && !target.threeAllowed) errors.push("three.js loaded on an in-app page");
  await context.close();
  return {
    path: target.path,
    profile: profile.name,
    lcp: Math.round(perf.lcp),
    cls: Math.round(perf.cls * 1000) / 1000,
    inp: Math.round(perf.inp),
    interactions: perf.interactions,
    ...scroll,
    heapMB: Math.round((heap / 1048576) * 10) / 10,
    jsKB: Math.round(state.js / 1024),
    three: state.three,
    canvas: state.canvas,
    errors,
  };
}

async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const only = process.argv.slice(2);
  const wanted = (process.env.PERF_PROFILES ?? "").split(",").filter(Boolean);
  const profiles = wanted.length ? PROFILES.filter((p) => wanted.includes(p.name)) : PROFILES;
  const all = await targets(db);
  const list = only.length ? all.filter((t) => only.includes(t.path) || only.some((o) => t.path.startsWith(o + "/"))) : all;
  if (!list.length || !profiles.length) {
    // (In Git Bash, "/" is rewritten to a Windows path: set MSYS_NO_PATHCONV=1.)
    throw new Error(`No page or profile matches: ${only.join(" ")} ${wanted.join(",")}`);
  }

  // Headed, so WebGL runs on the GPU as it does for people; never throttled
  // when the window is covered by other windows.
  const browser = await chromium.launch({
    headless: process.env.PERF_HEADLESS === "1",
    args: [
      "--ignore-gpu-blocklist",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--disable-features=CalculateNativeWinOcclusion",
    ],
  });
  const results: Result[] = [];
  try {
    // A visitor's browser is already running: warm up the freshly launched
    // one (GPU process, shader compiler) on a throwaway page, not measured.
    const warm = await browser.newContext();
    await (await warm.newPage()).goto(BASE + "/", { waitUntil: "load" });
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await warm.close();

    for (const target of list) {
      const cookie = target.as ? await sessionCookie(db, target.as) : null;
      await fetch(BASE + target.path, { headers: cookie ? { cookie } : {}, redirect: "manual" });
      for (const profile of profiles) results.push(await measure(browser, target, profile, cookie));
    }
  } finally {
    await browser.close();
    await db.$disconnect();
  }

  const budget = (r: Result) => {
    const fails: string[] = [];
    if (r.lcp > 2500) fails.push("LCP");
    if (r.cls > 0.1) fails.push("CLS");
    if (r.inp > 200) fails.push("INP");
    if (r.profile !== "slow" && r.fps < 55) fails.push("fps");
    if (r.errors.length) fails.push("errors");
    return fails;
  };
  console.log(
    // canvas: a background canvas exists (2D snow in the app, the 3D scene on "/" and "/sign-in"); three: three.js is loaded.
    "page".padEnd(34) + "profile  LCP ms  CLS    INP ms  fps  p95  long  heap MB  JS KB  canvas  three  result"
  );
  for (const r of results) {
    const fails = budget(r);
    console.log(
      r.path.slice(0, 33).padEnd(34) +
        r.profile.padEnd(9) +
        String(r.lcp).padStart(6) +
        String(r.cls).padStart(7) +
        String(r.inp).padStart(8) +
        String(r.fps).padStart(5) +
        String(r.p95).padStart(5) +
        String(r.long).padStart(6) +
        String(r.heapMB).padStart(9) +
        String(r.jsKB).padStart(7) +
        (r.canvas ? "  yes   " : "  no    ") +
        (r.three ? "  yes  " : "  no   ") +
        (fails.length ? ` ${r.profile === "slow" ? "STRESS" : "FAIL"} ${fails.join(",")}` : " ok")
    );
    for (const e of r.errors) console.log(`    ! ${e}`);
  }
  const out = process.env.PERF_OUT;
  if (out) writeFileSync(out, JSON.stringify(results, null, 2));
  const failed = results.filter((r) => r.profile !== "slow" && budget(r).length);
  const budgetRuns = results.filter((r) => r.profile !== "slow").length;
  const stress = results.filter((r) => r.profile === "slow" && budget(r).length).length;
  console.log(
    (failed.length
      ? `\n${failed.length} of ${budgetRuns} budget runs outside the budget`
      : `\nAll ${budgetRuns} budget runs within the budget`) +
      (stress ? ` · ${stress} stress run(s) (4× slower CPU) over a limit` : "")
  );
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
