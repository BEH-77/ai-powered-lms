// Depth (3D pass, Step 2): the numbers shared by the 3D scene, the first app
// page, the card tilt and the book. Pure, so they can be tested; the code that
// applies them lives in the components.

// ---- The way in: landing → sign-in → "check your email" → the app ----

/** Buildings and sky in the 3D scene stand this far from the resting camera (scene units). */
export const SCENE_FAR = 10;

/**
 * How far the 3D camera has moved into the campus on each public page. Kept
 * small: the lawn at the bottom edge is nearest (2 units) and the photo is
 * only 1280 px wide, so a deeper move would show it enlarged and soft.
 */
export const CAMERA_PUSH = { landing: 0, signIn: 0.2, checkEmail: 0.5 } as const;

export function cameraPushFor(pathname: string): number {
  if (pathname.startsWith("/sign-in/check-email")) return CAMERA_PUSH.checkEmail;
  if (pathname.startsWith("/sign-in")) return CAMERA_PUSH.signIn;
  return CAMERA_PUSH.landing;
}

/** The background photo's zoom at rest (globals.css, .campus-backdrop__photo). */
export const PHOTO_ZOOM = 1.05;

/**
 * Where the first app page's photo starts settling from: the zoom at which the
 * pushed-in camera on "check your email" sees the far campus. CSS keeps the
 * same number (--enter-from in globals.css; tests/depth.test.ts compares).
 */
export function enterZoom(push: number = CAMERA_PUSH.checkEmail): number {
  return (PHOTO_ZOOM * SCENE_FAR) / (SCENE_FAR - push);
}

/** Set when "check your email" shows; the first app page loaded within ENTER_FRESH_MS settles in. */
export const ENTER_KEY = "schola-enter-at";
/** The sign-in link lasts 15 minutes; a little longer for opening the email. */
export const ENTER_FRESH_MS = 20 * 60 * 1000;
const SNOW_OFF_KEY = "schola-snow-off";

/**
 * Inline script for <head>, after the theme script: on the first app page
 * after "check your email" it marks <html data-entering> before anything is
 * painted, so the photo starts from the pushed-in zoom (no jump). Skipped with
 * reduced motion or "Falling snow" off. The mark is used once.
 */
export const ENTER_SCRIPT = `(function(){try{var s=localStorage,t=Number(s.getItem("${ENTER_KEY}")),p=location.pathname;if(!t)return;var app=p.indexOf("/student")===0||p.indexOf("/instructor")===0,fresh=Date.now()-t<${ENTER_FRESH_MS};if(app||!fresh)s.removeItem("${ENTER_KEY}");if(app&&fresh&&s.getItem("${SNOW_OFF_KEY}")!=="1"&&!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.setAttribute("data-entering","")}catch(e){}})();`;

// ---- Cards: a slight tilt towards the cursor ----

/** The most a small card tilts (degrees). */
export const MAX_TILT = 3;
/** Cards up to this size (px) tilt fully; larger ones less, so a corner never lifts more than a small card's. */
const FULL_TILT_SIZE = 360;
/** A tall card counts only this much of its height (the rest is off screen anyway). */
const TILT_HEIGHT_CAP = 700;

export type Box = { left: number; top: number; width: number; height: number };

/**
 * The tilt of a card for a cursor at (x, y): the part under the cursor dips
 * away, the opposite edge rises. rx / ry are CSS rotateX / rotateY in degrees.
 */
export function tiltFor(box: Box, x: number, y: number): { rx: number; ry: number } {
  if (box.width <= 0 || box.height <= 0) return { rx: 0, ry: 0 };
  const nx = Math.max(-1, Math.min(1, ((x - box.left) / box.width) * 2 - 1));
  const ny = Math.max(-1, Math.min(1, ((y - box.top) / box.height) * 2 - 1));
  const size = Math.max(box.width, Math.min(box.height, TILT_HEIGHT_CAP));
  const scale = Math.min(1, FULL_TILT_SIZE / size);
  // rotateX(+) takes the top edge away, rotateY(+) the right edge (CSS axes:
  // y points down, z towards the viewer). "+ 0" turns -0 into 0.
  return { rx: -ny * MAX_TILT * scale + 0, ry: nx * MAX_TILT * scale + 0 };
}

/**
 * While a card tilts, its angle and lift follow the cursor with this time
 * constant (ms; 95 % of the way in about 150 ms, the feel of the quick motion
 * token). Done in script, not by a CSS transition: restarting a transition on
 * every pointer move cost about 6 ms of style work per frame (Step 3, traced).
 */
export const TILT_FOLLOW_MS = 50;

/** One frame of following: where a value is after dt ms on its way to target (frame-rate independent). */
export function follow(current: number, target: number, dt: number, tau: number = TILT_FOLLOW_MS): number {
  if (!(dt > 0) || !(tau > 0)) return dt > 0 ? target : current;
  return target + (current - target) * Math.exp(-dt / tau);
}

// ---- The book: the page edges stacked on either side ----

/** Visible page edges on each side of an open book (0–3): pages already read on the left, still to read on the right. */
export function stackEdges(index: number, lastView: number, step: number): { left: number; right: number } {
  const per = Math.max(1, step);
  return {
    left: Math.min(3, Math.max(0, Math.ceil(index / per))),
    right: Math.min(3, Math.max(0, Math.ceil((lastView - index) / per))),
  };
}
