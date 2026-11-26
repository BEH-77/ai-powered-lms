// Cards that lean towards the cursor (3D pass, Step 2). One pointer listener
// for the whole app: the card under a mouse ([data-tilt], set by <Card>) gets
// data-tilting (globals.css: lift shadow, light shown) and, at most once per
// frame, an inline transform (the tilt, src/lib/depth.ts) and a transform on
// its two light spans (where the light sits). Transforms only, written on
// those three elements: custom properties would be inherited and make the
// browser restyle everything inside the card on every frame. The tilt eases
// towards the cursor here (follow()), not by a CSS transition, which would be
// restarted on every move; the transition only takes the card back to rest.
//
// Started by the page background (campus-backdrop.tsx) only inside the app,
// with a mouse, motion allowed and "Falling snow" on. Never tilts a card that
// holds a book (it has its own 3D) or one holding the focus for typing or from
// the keyboard (a focus ring is never drawn at an angle), and
// lets go while a button is held (selecting text, dragging) or the page scrolls.

import { follow, tiltFor, type Box } from "@/lib/depth";

/** The card lifts this far (px) while it tilts. */
const LIFT = 2;
/** Close enough to the target to stop drawing frames (degrees, px). */
const SETTLED = 0.01;

const TEXT_FIELD =
  "textarea, select, [contenteditable]:not([contenteditable=false]), input:not([type=checkbox], [type=radio], [type=submit], [type=button], [type=reset], [type=range], [type=color], [type=file])";
/** The card's light: the glare on the glass and the lit rim (each a span inside a clipping layer). */
const LIGHTS = ":scope > .tilt-glare > span, :scope > .tilt-rim > span";

/**
 * The card holds the focus for typing or from the keyboard: it stays flat, so
 * the caret and the focus ring are never drawn at an angle (Step 3).
 */
function focusedIn(card: HTMLElement): boolean {
  const active = document.activeElement;
  return active instanceof HTMLElement && card.contains(active) && (active.matches(TEXT_FIELD) || active.matches(":focus-visible"));
}

export function startCardTilt(): () => void {
  let card: HTMLElement | null = null;
  let lights: HTMLElement[] = [];
  /** The card's box before it tilted (a tilted box reads slightly smaller). */
  let box: Box = { left: 0, top: 0, width: 0, height: 0 };
  let x = 0;
  let y = 0;
  let frame = 0;
  /** Time of the last frame drawn (0: none yet in this run of frames). */
  let last = 0;
  /** Where the card is now: tilt (degrees) and lift (px); it starts flat. */
  let now = { rx: 0, ry: 0, lift: 0 };

  const release = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (!card) return;
    card.removeAttribute("data-tilting");
    card.style.removeProperty("transform"); // the CSS transition takes it back to rest
    // The light stays where it was while it fades out.
    card = null;
    lights = [];
  };

  const paint = (time: number) => {
    frame = 0;
    if (!card) return;
    const inside = x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;
    if (!inside || focusedIn(card)) {
      release();
      return;
    }
    const dt = last ? Math.min(time - last, 64) : 16;
    last = time;
    const target = tiltFor(box, x, y);
    now = {
      rx: follow(now.rx, target.rx, dt),
      ry: follow(now.ry, target.ry, dt),
      lift: follow(now.lift, LIFT, dt),
    };
    card.style.transform = `perspective(1200px) translateY(${(-now.lift).toFixed(2)}px) rotateX(${now.rx.toFixed(2)}deg) rotateY(${now.ry.toFixed(2)}deg)`;
    const at = `translate(${Math.round(x - box.left)}px, ${Math.round(y - box.top)}px)`;
    for (const light of lights) light.style.transform = at;
    const moving =
      Math.abs(now.rx - target.rx) > SETTLED || Math.abs(now.ry - target.ry) > SETTLED || Math.abs(now.lift - LIFT) > SETTLED;
    if (moving) frame = requestAnimationFrame(paint);
    else last = 0;
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    x = event.clientX;
    y = event.clientY;
    if (event.buttons) {
      release();
      return;
    }
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-tilt]") : null;
    if (target !== card) {
      release();
      if (target && !target.querySelector('[aria-roledescription="book"]') && !focusedIn(target)) {
        const rect = target.getBoundingClientRect();
        box = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        card = target;
        now = { rx: 0, ry: 0, lift: 0 };
        lights = [...card.querySelectorAll<HTMLElement>(LIGHTS)];
        card.setAttribute("data-tilting", "");
      }
    }
    if (card && !frame) frame = requestAnimationFrame(paint);
  };

  const onFocus = () => {
    if (card && focusedIn(card)) release();
  };
  const onLeave = (event: MouseEvent) => {
    if (!event.relatedTarget) release(); // the cursor left the window
  };

  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", release, { passive: true });
  window.addEventListener("scroll", release, { passive: true });
  window.addEventListener("blur", release);
  document.addEventListener("focusin", onFocus);
  document.addEventListener("mouseout", onLeave);
  return () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", release);
    window.removeEventListener("scroll", release);
    window.removeEventListener("blur", release);
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener("mouseout", onLeave);
    release();
  };
}
