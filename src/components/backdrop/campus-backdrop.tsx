"use client";

// The page background of every page: ONE layer pinned to the window
// (position: fixed, the height of the largest viewport, behind all content),
// so it never scrolls, ends, repeats or resizes while the page scrolls; the
// panels scroll over it. Inside, bottom to top:
//   1. the snowy campus photo, a sharp HTML <picture> (AVIF / WebP copies of
//      the 1280 px original, chosen per screen width and pixel density),
//      zoomed 1.05× so a few pixels of cursor parallax never show its edges;
//   2. a gentle overlay in the page colour (contrast for the glass panels);
//   3. snowfall (design v3): one 2D canvas in three depth layers on every
//      page (snow-2d.ts). More snow on the public pages, less on data-heavy
//      pages (grade review, insights, students, progress, results). No
//      three.js anywhere at run time.
// Motion stops for reduced motion (no snow at all), the "Falling snow"
// switch, a hidden tab, a page Next keeps alive while hidden, and while
// someone types. While snow falls, <html data-backdrop-live> takes the blur
// off the glass panels (globals.css): blurring panels over a moving
// background cost ~20 fps.

import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useSyncExternalStore } from "react";
import { backdropStarted, useMotionOff } from "@/lib/backdrop-motion";
import { createSnow2D } from "./snow-2d";

type Variant = "landing" | "signin" | "app";

const WIDTHS = [640, 960, 1280] as const;
const srcSet = (format: "avif" | "webp") =>
  WIDTHS.map((w) => `/images/campus/campus-bg-${w}.${format} ${w}w`).join(", ");

/** Pages full of numbers and tables: lighter snow, so it never competes with the data. */
const DATA_HEAVY = [
  /^\/instructor\/grading/,
  /^\/instructor\/insights/,
  /^\/instructor\/students/,
  /^\/instructor\/courses\/[^/]+\/(assessments|questions)/,
  /^\/student\/progress/,
  /^\/student\/assessments/,
];

/** How much snow: the public pages are the showcase, data-heavy pages are calm. */
function densityFor(variant: Variant, pathname: string): number {
  if (variant !== "app") return 1.2;
  return DATA_HEAVY.some((pattern) => pattern.test(pathname)) ? 0.45 : 1;
}

/** The photo and overlay: also the server-rendered fallback, so nothing flashes. */
function Photo({ photoRef }: { photoRef?: React.Ref<HTMLImageElement> }) {
  return (
    <>
      <picture>
        <source type="image/avif" srcSet={srcSet("avif")} sizes="100vw" />
        <source type="image/webp" srcSet={srcSet("webp")} sizes="100vw" />
        {/* Pre-sized AVIF/WebP copies (scripts/campus-backdrop.py), not next/image. */}
        <img
          ref={photoRef}
          src="/images/campus/campus-bg-1280.webp"
          width={1280}
          height={853}
          alt=""
          decoding="async"
          className="campus-backdrop__photo"
        />
      </picture>
      <div className="campus-backdrop__overlay" />
    </>
  );
}

/** The background for the current route (in the root layout, so it persists across pages). */
export function CampusBackdrop() {
  // The photo is rendered once, outside the Suspense boundary: it is never
  // replaced when the route-dependent part arrives, so it cannot flash.
  const photo = useRef<HTMLImageElement>(null);
  return (
    <div className="campus-backdrop" aria-hidden>
      <Photo photoRef={photo} />
      <Suspense fallback={null}>
        <RouteBackdrop photo={photo} />
      </Suspense>
    </div>
  );
}

function RouteBackdrop({ photo }: { photo: React.RefObject<HTMLImageElement | null> }) {
  const pathname = usePathname();
  const variant: Variant = pathname === "/" ? "landing" : pathname.startsWith("/sign-in") ? "signin" : "app";
  // One canvas for the app and one for the public pages: moving between pages
  // of the same kind keeps the snow falling where it is.
  return (
    <LiveBackdrop
      key={variant === "app" ? "app" : "public"}
      variant={variant}
      density={densityFor(variant, pathname)}
      photo={photo}
    />
  );
}

// ---- device and preference signals -------------------------------------------------

function mediaStore(query: string) {
  return {
    subscribe: (cb: () => void) => {
      const m = matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    get: () => matchMedia(query).matches,
  };
}
const reducedMotion = mediaStore("(prefers-reduced-motion: reduce)");
const finePointer = mediaStore("(pointer: fine)");

function useMedia(store: ReturnType<typeof mediaStore>, server: boolean) {
  return useSyncExternalStore(store.subscribe, store.get, () => server);
}

function subscribeAttr(cb: () => void) {
  const o = new MutationObserver(cb);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
  return () => o.disconnect();
}
const useDark = () =>
  useSyncExternalStore(subscribeAttr, () => document.documentElement.dataset.mode === "dark", () => false);

function subscribeVisibility(cb: () => void) {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
}
const useTabVisible = () =>
  useSyncExternalStore(subscribeVisibility, () => document.visibilityState === "visible", () => true);

/** A text field has focus: hold still, so key presses paint at once and nothing moves beside the field. */
const TEXT_FIELD =
  "textarea, select, [contenteditable]:not([contenteditable=false]), input:not([type=checkbox], [type=radio], [type=submit], [type=button], [type=reset], [type=range], [type=color], [type=file])";
// Also re-checked on pointer, key and visibility events: a focused field that is
// removed from the page (a form swapping to its result) fires no focusout.
const FOCUS_EVENTS = ["focusin", "focusout", "pointerdown", "keydown", "visibilitychange"] as const;
function subscribeFocus(cb: () => void) {
  const later = () => queueMicrotask(cb);
  for (const name of FOCUS_EVENTS) document.addEventListener(name, later, { passive: true });
  return () => {
    for (const name of FOCUS_EVENTS) document.removeEventListener(name, later);
  };
}
const useTyping = () =>
  useSyncExternalStore(
    subscribeFocus,
    () => document.activeElement instanceof HTMLElement && document.activeElement.matches(TEXT_FIELD),
    () => false
  );

// ---- the live layer ------------------------------------------------------------------

function LiveBackdrop({
  variant,
  density,
  photo,
}: {
  variant: Variant;
  density: number;
  photo: React.RefObject<HTMLImageElement | null>;
}) {
  const reduced = useMedia(reducedMotion, true);
  const fine = useMedia(finePointer, false);
  const off = useMotionOff();
  const dark = useDark();
  const tabVisible = useTabVisible();
  const typing = useTyping();
  const motion = !reduced && !off;
  const running = motion && tabVisible && !typing;
  const isPublic = variant !== "app";

  // The snow canvas exists only while snow may fall (never with reduced motion).
  const canvas = useRef<HTMLCanvasElement>(null);
  const snow = useRef<ReturnType<typeof createSnow2D> | null>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!motion || !el) return;
    // The density effect below sets how much snow (it runs right after this one).
    const created = createSnow2D(el, { dark: document.documentElement.dataset.mode === "dark" });
    snow.current = created;
    return () => {
      created.dispose();
      snow.current = null;
    };
  }, [motion]);
  useEffect(() => {
    snow.current?.setDark(dark);
  }, [dark, motion]);
  useEffect(() => {
    snow.current?.setDensity(density);
  }, [density, motion]);
  useEffect(() => {
    const current = snow.current;
    if (!current) return;
    if (running) current.play();
    else current.pause();
  }, [running, motion]);

  // Glass without blur while snow falls (counted; also undone when Next hides this page).
  useEffect(() => {
    if (!running) return;
    return backdropStarted();
  }, [running]);

  // Public pages, with a mouse: the photo shifts a few pixels (compositor
  // only) and the snow layers shift by depth, so near flakes move most.
  useEffect(() => {
    const img = photo.current;
    if (!img || !isPublic || !running || !fine) return;
    const max = variant === "landing" ? 8 : 5;
    let tx = 0;
    let ty = 0;
    let x = 0;
    let y = 0;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
      last = now;
      const ease = 1 - Math.exp(-dt * 2.2);
      x += (tx - x) * ease;
      y += (ty - y) * ease;
      img.style.transform = `translate3d(${(x * max).toFixed(2)}px, ${(y * max * 0.6).toFixed(2)}px, 0) scale(1.05)`;
      frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.002 ? requestAnimationFrame(tick) : 0;
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      tx = -((event.clientX / window.innerWidth) * 2 - 1);
      ty = -((event.clientY / window.innerHeight) * 2 - 1);
      snow.current?.setParallax(tx, ty);
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
      snow.current?.setParallax(0, 0);
      img.style.transform = ""; // back to the resting zoom (globals.css)
    };
  }, [photo, variant, isPublic, running, fine]);

  return motion ? <canvas ref={canvas} className="campus-backdrop__snow" /> : null;
}
