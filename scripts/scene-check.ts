// The 3D campus scene on the landing page and sign-in, in a real browser.
//
//   npx next start -p 3310
//   SCENE_URL=http://localhost:3310 SCENE_SHOTS=<folder> npx tsx scripts/scene-check.ts
//
// For "/" and "/sign-in" at 1920, 1366 and 360 px it checks and records:
//  - the scene starts only after the page's text has painted (three.js is
//    requested after the largest paint) and fades in over the photo;
//  - frame rate at rest, while the cursor moves, and while the page scrolls;
//  - the canvas pixel ratio (at most 1.5) and that it fills the background;
//  - screenshots: at rest, cursor far left / far right, scrolled, dark mode.
// Then sharpness: at 1920 and 1366 the scene at rest against the static photo
// (edge contrast at least 92 % of the photo's, tone within 4 %, at most 7
// grey levels apart once the tone is taken out).
// Then the fallbacks: reduced motion and "Falling snow" off (static photo, no
// canvas at all, three.js never downloaded), no WebGL (the 2D snow), that the
// scene survives landing → sign-in (same canvas), and that it is removed and
// comes back when reduced motion is switched on and off while it runs.
// Exit code 1 if any check fails.

import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright";

const BASE = process.env.SCENE_URL ?? "http://localhost:3310";
const SHOTS = process.env.SCENE_SHOTS;
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(BASE).hostname)) {
  throw new Error("SCENE_URL must be a local server");
}

const SIZES = [
  { name: "1920", width: 1920, height: 1080, mobile: false },
  { name: "1366", width: 1366, height: 768, mobile: false },
  { name: "360", width: 360, height: 740, mobile: true },
];
const PAGES = [
  { name: "landing", path: "/" },
  { name: "sign-in", path: "/sign-in" },
];

const GPU = [
  "--ignore-gpu-blocklist",
  "--disable-renderer-backgrounding",
  "--disable-backgrounding-occluded-windows",
  "--disable-features=CalculateNativeWinOcclusion",
];

// Strings, not functions: tsx would add a helper the page does not have.
const OBSERVE = `
  window.__lcp = 0;
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; })
    .observe({ type: "largest-contentful-paint", buffered: true });
`;
const START_FRAMES = `(() => { window.__f = []; window.__s = false; let l = performance.now();
  function t(n) { window.__f.push(n - l); l = n; if (!window.__s) requestAnimationFrame(t); } requestAnimationFrame(t); })()`;
const STOP_FRAMES = `(() => { window.__s = true; const f = window.__f.slice(2); const s = [...f].sort((a, b) => a - b);
  return { fps: Math.round(f.length / f.reduce((a, b) => a + b, 0) * 1000), p95: Math.round(s[Math.floor(s.length * 0.95)] || 0), long: f.filter((x) => x > 34).length }; })()`;
const STATE = `(() => {
  const layer = document.querySelector(".campus-backdrop__scene");
  const canvas = layer ? layer.querySelector("canvas") : null;
  const box = document.querySelector(".campus-backdrop").getBoundingClientRect();
  const three = performance.getEntriesByType("resource").filter((e) => e.initiatorType === "script" || e.name.endsWith(".js"))
    .map((e) => ({ start: e.startTime, size: e.encodedBodySize, name: e.name }));
  return {
    scene: !!layer, ready: !!layer && layer.hasAttribute("data-ready"),
    opacity: layer ? Number(getComputedStyle(layer).opacity) : 0,
    canvases: document.querySelectorAll(".campus-backdrop canvas").length,
    snow2d: !!document.querySelector(".campus-backdrop__snow"),
    ratio: canvas ? canvas.width / canvas.clientWidth : 0,
    fills: canvas ? Math.abs(canvas.clientWidth - box.width) < 2 && Math.abs(canvas.clientHeight - box.height) < 2 : false,
    three: "__THREE__" in window, lcp: Math.round(window.__lcp || 0), live: document.documentElement.hasAttribute("data-backdrop-live"),
    scripts: three,
  };
})()`;

type Frames = { fps: number; p95: number; long: number };
type State = {
  scene: boolean;
  ready: boolean;
  opacity: number;
  canvases: number;
  snow2d: boolean;
  ratio: number;
  fills: boolean;
  three: boolean;
  lcp: number;
  live: boolean;
  scripts: { start: number; size: number; name: string }[];
};

const problems: string[] = [];
const check = (ok: boolean, message: string) => {
  if (!ok) problems.push(message);
  return ok;
};

async function frames(page: Page, during: () => Promise<void>): Promise<Frames> {
  await page.evaluate(START_FRAMES);
  await during();
  return (await page.evaluate(STOP_FRAMES)) as Frames;
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + ".png") });
}

// Two parts of the window with no panel over the background (fractions of the
// window, at 1366 and 1920): sky and bare branches; roofs, hedge and lawn.
const OPEN_VIEWS = [
  { name: "sky", x: 0.3, y: 0.12, w: 0.2, h: 0.18 },
  { name: "roofs and lawn", x: 0.62, y: 0.34, w: 0.33, h: 0.44 },
];
// Runs in a blank page. Given several PNGs of the 3D scene and one of the
// static photo (same part of the window), returns how sharp the scene is
// against the photo (variance of the Laplacian, as a ratio) and how far the
// two are apart (mean difference in grey levels). The per-pixel median of the
// 3D frames is used: a flake is never on the same pixel in most of them.
const COMPARE = `async ({ frames, still }) => {
  const grey = async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
    const out = new Float32Array(width * height);
    for (let i = 0; i < out.length; i++) out[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    return { out, width, height };
  };
  const photo = await grey(still);
  const shots = [];
  for (const url of frames) shots.push((await grey(url)).out);
  const { width, height } = photo;
  const scene = new Float32Array(width * height);
  const column = new Float32Array(shots.length);
  for (let i = 0; i < scene.length; i++) {
    for (let k = 0; k < shots.length; k++) column[k] = shots[k][i];
    column.sort();
    scene[i] = column[shots.length >> 1];
  }
  const sharpness = (g) => {
    let sum = 0, squares = 0, n = 0;
    for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const v = g[i - 1] + g[i + 1] + g[i - width] + g[i + width] - 4 * g[i];
      sum += v; squares += v * v; n++;
    }
    return squares / n - (sum / n) ** 2;
  };
  // Tone first (the scene's slow overcast light makes it a little brighter or
  // darker than the photo): the best single gain. Then what is left.
  let cross = 0, own = 0;
  for (let i = 0; i < scene.length; i++) { cross += scene[i] * photo.out[i]; own += photo.out[i] * photo.out[i]; }
  const gain = cross / own;
  let apart = 0;
  for (let i = 0; i < scene.length; i++) apart += Math.abs(scene[i] - gain * photo.out[i]);
  return { ratio: sharpness(scene) / sharpness(photo.out), gain, apart: apart / scene.length };
}`;

async function open(
  browser: Browser,
  size: (typeof SIZES)[number],
  options: { reduced?: boolean; storage?: Record<string, string>; still?: boolean } = {}
) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: size.mobile ? 2 : 1,
    isMobile: size.mobile,
    hasTouch: size.mobile,
    reducedMotion: options.reduced ? "reduce" : "no-preference",
  });
  const storage = options.storage ?? {};
  await context.addInitScript(
    `${OBSERVE}; try { for (const [k, v] of Object.entries(${JSON.stringify(storage)})) localStorage.setItem(k, v); } catch {}`
  );
  // This is a visible window: the real mouse cursor may sit over it and the
  // camera would follow it. "still" keeps pointer moves from the page.
  if (options.still) {
    await context.addInitScript(`window.addEventListener("pointermove", (e) => e.stopImmediatePropagation(), true);`);
  }
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  return { context, page, errors };
}

async function waitForScene(page: Page): Promise<number> {
  const started = Date.now();
  await page.waitForSelector(".campus-backdrop__scene[data-ready]", { timeout: 15000, state: "attached" }).catch(() => null);
  await page.waitForTimeout(900); // the fade
  return Date.now() - started;
}

async function main() {
  const browser = await chromium.launch({ headless: false, args: GPU });
  const rows: string[] = [];
  try {
    // A visitor's browser is already running: warm the GPU process up first.
    const warm = await browser.newContext();
    await (await warm.newPage()).goto(BASE + "/", { waitUntil: "load" });
    await new Promise((resolve) => setTimeout(resolve, 4000));
    await warm.close();

    for (const target of PAGES) {
      for (const size of SIZES) {
        const label = `${target.name} ${size.name}`;
        const { context, page, errors } = await open(browser, size);
        await page.goto(BASE + target.path, { waitUntil: "load" });
        // Before the scene: the static photo is what shows.
        const early = (await page.evaluate(STATE)) as State;
        await waitForScene(page);
        const state = (await page.evaluate(STATE)) as State;
        check(state.ready && state.opacity > 0.99, `${label}: the 3D scene did not appear`);
        check(state.canvases === 1 && !state.snow2d, `${label}: expected one canvas (3D), found ${state.canvases}`);
        check(state.ratio <= 1.5 + 0.01, `${label}: canvas pixel ratio ${state.ratio}`);
        check(state.fills, `${label}: the canvas does not fill the background`);
        check(state.live, `${label}: data-backdrop-live not set while the scene runs`);
        check(!early.ready, `${label}: the scene was ready before the page finished loading`);
        // three.js is the large late script: it must start after the largest paint.
        const big = state.scripts.filter((s) => s.size > 100 * 1024).sort((a, b) => b.start - a.start)[0];
        check(!!big && big.start >= state.lcp, `${label}: three.js requested at ${Math.round(big?.start ?? 0)} ms, before the largest paint (${state.lcp} ms)`);

        await shot(page, `${target.name}-${size.name}-rest`);
        const rest = await frames(page, () => page.waitForTimeout(3000));
        let moving: Frames = rest;
        if (!size.mobile) {
          moving = await frames(page, async () => {
            for (let i = 0; i <= 60; i++) {
              const a = (i / 60) * Math.PI * 2;
              await page.mouse.move(size.width * (0.5 + 0.45 * Math.cos(a)), size.height * (0.5 + 0.4 * Math.sin(a)));
              await page.waitForTimeout(40);
            }
          });
          await page.mouse.move(8, size.height / 2);
          await page.waitForTimeout(1600);
          await shot(page, `${target.name}-${size.name}-cursor-left`);
          await page.mouse.move(size.width - 8, size.height / 2);
          await page.waitForTimeout(1600);
          await shot(page, `${target.name}-${size.name}-cursor-right`);
          await page.mouse.move(size.width / 2, size.height / 2);
        }
        let scrolling: Frames | null = null;
        if (target.path === "/") {
          scrolling = await frames(page, async () => {
            for (let i = 0; i < 60; i++) {
              const dy = i < 30 ? 120 : -120;
              if (size.mobile) await page.evaluate((y) => window.scrollBy(0, y), dy);
              else await page.mouse.wheel(0, dy);
              await page.waitForTimeout(40);
            }
          });
          await page.evaluate((y) => window.scrollTo(0, y), Math.round(size.height * 0.8));
          await page.waitForTimeout(1500);
          await shot(page, `${target.name}-${size.name}-scrolled`);
        }
        for (const [what, f] of [["rest", rest], ["cursor", moving], ["scroll", scrolling]] as const) {
          if (f) check(f.fps >= 55, `${label}: ${f.fps} fps (${what})`);
        }
        check(errors.length === 0, `${label}: console errors: ${errors.join(" | ")}`);
        rows.push(
          `${label.padEnd(14)} LCP ${String(state.lcp).padStart(5)} ms · three.js at ${String(Math.round(big?.start ?? 0)).padStart(5)} ms (${Math.round((big?.size ?? 0) / 1024)} KB) · ratio ${state.ratio.toFixed(2)} · fps rest ${rest.fps} (p95 ${rest.p95} ms) · cursor ${size.mobile ? "–" : moving.fps} · scroll ${scrolling ? scrolling.fps : "–"}`
        );
        await context.close();
      }
    }

    // Dark mode and the second theme, one size.
    for (const [name, storage] of [
      ["cedar-dark", { "schola-mode": "dark" }],
      ["winter-light", { "schola-theme": "winter", "schola-mode": "light" }],
      ["winter-dark", { "schola-theme": "winter", "schola-mode": "dark" }],
    ] as const) {
      const { context, page, errors } = await open(browser, SIZES[1], { storage });
      await page.goto(BASE + "/", { waitUntil: "load" });
      await waitForScene(page);
      const state = (await page.evaluate(STATE)) as State;
      check(state.ready, `${name}: the 3D scene did not appear`);
      check(errors.length === 0, `${name}: console errors: ${errors.join(" | ")}`);
      await shot(page, `landing-1366-${name}`);
      await context.close();
    }

    // Sharpness and the hand-over: with the camera at rest the scene must show
    // the photo as sharply as the static background does (it enlarges it with
    // the same kind of filter), in the same place and tone, so fading from
    // one to the other shows nothing but the snow. Before the bicubic filter
    // the ratio was about 0.7.
    for (const size of [SIZES[0], SIZES[1]]) {
      const { context, page } = await open(browser, size, { still: true });
      await page.goto(BASE + "/", { waitUntil: "load" });
      await waitForScene(page);
      const clips = OPEN_VIEWS.map((view) => ({
        x: Math.round(size.width * view.x),
        y: Math.round(size.height * view.y),
        width: Math.round(size.width * view.w),
        height: Math.round(size.height * view.h),
      }));
      const url = (png: Buffer) => "data:image/png;base64," + png.toString("base64");
      const frames: string[][] = clips.map(() => []);
      for (let i = 0; i < 5; i++) {
        for (const [k, clip] of clips.entries()) frames[k].push(url(await page.screenshot({ clip })));
        await page.waitForTimeout(250);
      }
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.waitForTimeout(1500);
      const lab = await context.newPage();
      const parts: string[] = [];
      for (const [k, clip] of clips.entries()) {
        const still = url(await page.screenshot({ clip }));
        const result = (await lab.evaluate(`(${COMPARE})(${JSON.stringify({ frames: frames[k], still })})`)) as {
          ratio: number;
          gain: number;
          apart: number;
        };
        const view = OPEN_VIEWS[k].name;
        const tone = (result.gain - 1) * 100;
        check(result.ratio >= 0.92, `sharpness ${size.name}, ${view}: the scene has ${Math.round(result.ratio * 100)} % of the photo's edge contrast`);
        // Tone: the overcast light is at most ±3 %. Apart: measured 5.2–5.7
        // (the photo is AVIF in the page and WebP in the scene, about 2; the
        // camera's own sway and a canvas a whole number of pixels wide, under
        // 1 px, the rest); a layer 1 px out of place measures 8–9.
        check(Math.abs(tone) <= 4, `hand-over ${size.name}, ${view}: the scene at rest is ${tone.toFixed(1)} % brighter than the photo`);
        check(result.apart <= 7, `hand-over ${size.name}, ${view}: the scene at rest is ${result.apart.toFixed(1)} grey levels from the photo`);
        parts.push(`${view} ${Math.round(result.ratio * 100)} % sharp, tone ${tone >= 0 ? "+" : ""}${tone.toFixed(1)} %, ${result.apart.toFixed(1)} levels apart`);
      }
      rows.push(`${("at rest vs photo, " + size.name).padEnd(28)} ${parts.join(" · ")}`);
      await context.close();
    }

    // Fallbacks: no 3D, no three.js download, no canvas.
    for (const [name, options] of [
      ["reduced motion", { reduced: true }],
      ["snow off", { storage: { "schola-snow-off": "1" } }],
    ] as const) {
      for (const target of PAGES) {
        const { context, page } = await open(browser, SIZES[1], options);
        await page.goto(BASE + target.path, { waitUntil: "load" });
        await page.waitForTimeout(4000);
        const state = (await page.evaluate(STATE)) as State;
        check(!state.scene && state.canvases === 0, `${name}, ${target.name}: expected the static photo, found ${state.canvases} canvas(es)`);
        check(!state.three, `${name}, ${target.name}: three.js was loaded`);
        check(!state.live, `${name}, ${target.name}: data-backdrop-live set without motion`);
        await shot(page, `${target.name}-1366-${name.replace(" ", "-")}`);
        rows.push(`${(name + ", " + target.name).padEnd(28)} static photo · canvases ${state.canvases} · three.js ${state.three ? "LOADED" : "not loaded"}`);
        await context.close();
      }
    }

    // Leaving the public pages: the scene and its WebGL context must go.
    {
      const { context, page } = await open(browser, SIZES[1]);
      await page.goto(BASE + "/", { waitUntil: "load" });
      await waitForScene(page);
      await page.getByRole("link", { name: /sign in/i }).first().click();
      await page.waitForURL("**/sign-in");
      await page.waitForTimeout(1500);
      const kept = (await page.evaluate(STATE)) as State;
      check(kept.ready && kept.canvases === 1, "landing → sign-in: the scene should stay (same canvas)");
      await shot(page, "sign-in-1366-after-landing");
      await context.close();
      rows.push(`landing → sign-in            scene kept: ${kept.ready && kept.canvases === 1 ? "yes" : "NO"}`);
    }

    // Reduced motion switched on while the scene runs: it must be removed, and return afterwards.
    {
      const { context, page, errors } = await open(browser, SIZES[1]);
      await page.goto(BASE + "/", { waitUntil: "load" });
      await waitForScene(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.waitForTimeout(1500);
      const off = (await page.evaluate(STATE)) as State;
      check(!off.scene && off.canvases === 0 && !off.live, "reduced motion switched on: the scene was not removed");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await waitForScene(page);
      const on = (await page.evaluate(STATE)) as State;
      check(on.ready && on.canvases === 1, "reduced motion switched off: the scene did not return");
      check(errors.length === 0, `switching reduced motion: console errors: ${errors.join(" | ")}`);
      rows.push(`reduced motion on, then off  removed: ${!off.scene ? "yes" : "NO"} · returned: ${on.ready ? "yes" : "NO"}`);
      await context.close();
    }
  } finally {
    await browser.close();
  }

  // No WebGL at all: the 2D snow takes over.
  const plain = await chromium.launch({ headless: false, args: ["--disable-gpu", "--disable-software-rasterizer", "--disable-webgl", "--disable-webgl2"] });
  try {
    const { context, page, errors } = await open(plain, SIZES[1]);
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForTimeout(5000);
    const state = (await page.evaluate(STATE)) as State;
    check(!state.scene && state.snow2d, "no WebGL: expected the 2D snow, not the scene");
    check(!state.three, "no WebGL: three.js was loaded");
    check(errors.length === 0, `no WebGL: console errors: ${errors.join(" | ")}`);
    await shot(page, "landing-1366-no-webgl");
    rows.push(`no WebGL, landing            2D snow: ${state.snow2d ? "yes" : "NO"} · three.js ${state.three ? "LOADED" : "not loaded"}`);
    await context.close();
  } finally {
    await plain.close();
  }

  console.log(rows.join("\n"));
  if (problems.length) {
    console.log(`\n${problems.length} problem(s):`);
    for (const p of problems) console.log("  ! " + p);
    process.exitCode = 1;
  } else console.log("\nAll scene checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
