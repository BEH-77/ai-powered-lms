import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";
import {
  CAMERA_PUSH,
  ENTER_FRESH_MS,
  ENTER_KEY,
  ENTER_SCRIPT,
  MAX_TILT,
  PHOTO_ZOOM,
  SCENE_FAR,
  TILT_FOLLOW_MS,
  cameraPushFor,
  enterZoom,
  follow,
  stackEdges,
  tiltFor,
} from "@/lib/depth";

/** Runs ENTER_SCRIPT as the browser would, against a stand-in page. */
function runEnterScript(options: { path: string; storage: Record<string, string>; reduced?: boolean }) {
  const store = new Map(Object.entries(options.storage));
  const marks = new Set<string>();
  vm.runInNewContext(ENTER_SCRIPT, {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      removeItem: (key: string) => store.delete(key),
    },
    location: { pathname: options.path },
    matchMedia: () => ({ matches: options.reduced ?? false }),
    document: { documentElement: { setAttribute: (name: string) => marks.add(name) } },
    Date,
    Number,
  });
  return { entering: marks.has("data-entering"), kept: store.has(ENTER_KEY) };
}

describe("depth: the way into the app (3D pass)", () => {
  it("moves the camera further in at each step of signing in", () => {
    assert.equal(cameraPushFor("/"), CAMERA_PUSH.landing);
    assert.equal(cameraPushFor("/sign-in"), CAMERA_PUSH.signIn);
    assert.equal(cameraPushFor("/sign-in/check-email"), CAMERA_PUSH.checkEmail);
    assert.ok(CAMERA_PUSH.landing < CAMERA_PUSH.signIn && CAMERA_PUSH.signIn < CAMERA_PUSH.checkEmail);
    // Kept short: the lawn at the bottom edge (2 units away) is enlarged at most 1.5×.
    assert.ok(2 / (2 - CAMERA_PUSH.checkEmail) <= 1.5);
  });

  it("starts the first app page from the zoom the pushed-in camera shows, as CSS has it", () => {
    const zoom = enterZoom();
    assert.ok(zoom > PHOTO_ZOOM && zoom < PHOTO_ZOOM * 1.1);
    assert.equal(Math.abs(zoom - (PHOTO_ZOOM * SCENE_FAR) / (SCENE_FAR - CAMERA_PUSH.checkEmail)) < 1e-9, true);
    const css = readFileSync("src/app/globals.css", "utf8");
    const declared = Number(/--enter-from:\s*([\d.]+)/.exec(css)?.[1]);
    assert.ok(Math.abs(declared - zoom) < 0.0005, `--enter-from is ${declared}, enterZoom() is ${zoom.toFixed(4)}`);
    assert.match(css, /\.campus-backdrop__photo\s*\{[^}]*transform:\s*scale\(1\.05\)/);
  });

  it("marks only the first app page after a recent 'check your email'", () => {
    const recent = { [ENTER_KEY]: String(Date.now() - 60_000) };
    assert.deepEqual(runEnterScript({ path: "/student", storage: recent }), { entering: true, kept: false });
    assert.deepEqual(runEnterScript({ path: "/instructor/insights", storage: recent }), { entering: true, kept: false });
    // Still on the public pages: not used up yet.
    assert.deepEqual(runEnterScript({ path: "/sign-in/check-email", storage: recent }), { entering: false, kept: true });
    assert.deepEqual(runEnterScript({ path: "/", storage: recent }), { entering: false, kept: true });
    // Nothing recent: nothing happens.
    assert.deepEqual(runEnterScript({ path: "/student", storage: {} }), { entering: false, kept: false });
    const old = { [ENTER_KEY]: String(Date.now() - ENTER_FRESH_MS - 1000) };
    assert.deepEqual(runEnterScript({ path: "/student", storage: old }), { entering: false, kept: false });
    assert.deepEqual(runEnterScript({ path: "/", storage: old }), { entering: false, kept: false });
  });

  it("never marks the page with reduced motion or with falling snow off", () => {
    const recent = { [ENTER_KEY]: String(Date.now()) };
    assert.deepEqual(runEnterScript({ path: "/student", storage: recent, reduced: true }), { entering: false, kept: false });
    assert.deepEqual(
      runEnterScript({ path: "/student", storage: { ...recent, "schola-snow-off": "1" } }),
      { entering: false, kept: false }
    );
  });
});

describe("depth: cards lean towards the cursor", () => {
  const card = { left: 100, top: 100, width: 300, height: 200 };

  it("stays flat with the cursor in the middle", () => {
    assert.deepEqual(tiltFor(card, 250, 200), { rx: 0, ry: 0 });
  });

  it("dips the part under the cursor away from the reader", () => {
    // Top left: the top edge goes away (rotateX +), the left edge goes away (rotateY −).
    const topLeft = tiltFor(card, 100, 100);
    assert.ok(topLeft.rx > 0 && topLeft.ry < 0);
    const bottomRight = tiltFor(card, 400, 300);
    assert.ok(bottomRight.rx < 0 && bottomRight.ry > 0);
    assert.equal(topLeft.rx, MAX_TILT);
  });

  it("tilts large cards less and never past the edge values", () => {
    const wide = { left: 0, top: 0, width: 1080, height: 600 };
    const corner = tiltFor(wide, 0, 0);
    assert.ok(Math.abs(corner.ry) <= MAX_TILT / 2.9 && Math.abs(corner.ry) > 0);
    const outside = tiltFor(card, -500, 5000);
    assert.deepEqual(outside, tiltFor(card, 100, 300));
    // A very tall card counts only part of its height.
    const tall = tiltFor({ left: 0, top: 0, width: 300, height: 4000 }, 0, 0);
    assert.ok(Math.abs(tall.rx) > MAX_TILT / 2.5);
    assert.deepEqual(tiltFor({ left: 0, top: 0, width: 0, height: 0 }, 5, 5), { rx: 0, ry: 0 });
  });

  it("eases towards the cursor at the same speed whatever the frame rate", () => {
    // 95 % of the way in about 150 ms, as the quick motion token felt.
    assert.ok(Math.abs(follow(0, 3, 150) - 3 * 0.95) < 0.01);
    // Ten 15 ms frames land where one 150 ms step does.
    let stepped = 0;
    for (let i = 0; i < 10; i++) stepped = follow(stepped, 3, 15);
    assert.ok(Math.abs(stepped - follow(0, 3, 150)) < 1e-9);
    // Never overshoots, never moves without time, works downwards too.
    assert.ok(follow(0, 3, 10_000) <= 3);
    assert.equal(follow(1, 3, 0), 1);
    assert.ok(follow(3, -3, 16) < 3 && follow(3, -3, 16) > -3);
    assert.equal(TILT_FOLLOW_MS, 50);
  });

  it("does not restart a CSS transition on every move while a card tilts", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    assert.match(css, /\[data-tilt\]\[data-tilting\]\s*\{\s*transition:\s*none;/);
  });
});

describe("depth: the book's page edges", () => {
  it("stacks the pages read on the left and those to read on the right", () => {
    // A spread of 8 views: cover first, last spread at 6.
    assert.deepEqual(stackEdges(0, 6, 2), { left: 0, right: 3 });
    assert.deepEqual(stackEdges(2, 6, 2), { left: 1, right: 2 });
    assert.deepEqual(stackEdges(6, 6, 2), { left: 3, right: 0 });
    // Many pages: never more than three lines a side.
    assert.deepEqual(stackEdges(20, 60, 2), { left: 3, right: 3 });
    // One page at a time (narrow screens).
    assert.deepEqual(stackEdges(1, 4, 1), { left: 1, right: 3 });
    assert.deepEqual(stackEdges(0, 0, 2), { left: 0, right: 0 });
  });

  it("shows the unmeasured book as one page below the width a spread needs", () => {
    // The first paint is a spread; CSS shows it as one page where the script
    // will switch to one page, so nothing jumps (CLS on phones).
    const book = readFileSync("src/components/shared/book.tsx", "utf8");
    const css = readFileSync("src/app/globals.css", "utf8");
    const min = Number(/SPREAD_MIN_WIDTH = (\d+)/.exec(book)?.[1]);
    const query = Number(/@media \(width < (\d+)px\) \{\s*\[data-book-frame\]:not\(\[data-measured\]\)/.exec(css)?.[1]);
    assert.ok(min > 0);
    assert.equal(query, min);
    assert.match(book, /data-measured=\{measured \? "" : undefined\}/);
  });
});
