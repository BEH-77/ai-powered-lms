"use client";

// The page background of every page: ONE layer pinned to the window
// (position: fixed, the height of the largest viewport, behind all content),
// so it never scrolls, ends, repeats or resizes while the page scrolls; the
// panels scroll over it. Inside, bottom to top:
//   1. the snowy campus photo, a sharp HTML <picture> (AVIF / WebP copies of
//      the 1280 px original, chosen per screen width and pixel density),
//      zoomed 1.05× so a few pixels of cursor parallax never show its edges;
//   2. a gentle overlay in the page colour (contrast for the glass panels);
//   3. snowfall: 3D (three.js, loaded on demand) on the landing and sign-in
//      pages, light 2D canvas snow inside the app.
// Motion stops for reduced motion, the "Falling snow" switch, a hidden tab,
// a page Next keeps alive while hidden, and while someone types. While snow
// falls, <html data-backdrop-live> takes the blur off the glass panels
// (globals.css): blurring panels over a moving background cost ~20 fps.

import { usePathname } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { backdropStarted, useMotionOff } from "@/lib/backdrop-motion";
import { createSnow2D } from "./snow-2d";
import type { SnowVariant } from "./snow-scene";

type Variant = SnowVariant | "app";
type SceneModule = { default: ComponentType<React.ComponentProps<typeof import("./snow-scene").default>> };

const WIDTHS = [640, 960, 1280] as const;
const srcSet = (format: "avif" | "webp") =>
  WIDTHS.map((w) => `/images/campus/campus-bg-${w}.${format} ${w}w`).join(", ");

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
  return <LiveBackdrop key={variant === "app" ? "app" : "public"} variant={variant} photo={photo} />;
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

/** WebGL on real hardware, enough memory and cores, no data saver. */
function canRun3D(): boolean {
  try {
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    if (nav.connection?.saveData) return false;
    if (nav.deviceMemory !== undefined && nav.deviceMemory < 4) return false;
    if (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency < 4) return false;
    const probe = document.createElement("canvas");
    const gl =
      probe.getContext("webgl2", { failIfMajorPerformanceCaveat: true }) ??
      probe.getContext("webgl", { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    (gl as WebGLRenderingContext).getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

// ---- the live layer ------------------------------------------------------------------

function LiveBackdrop({ variant, photo }: { variant: Variant; photo: React.RefObject<HTMLImageElement | null> }) {
  const reduced = useMedia(reducedMotion, true);
  const fine = useMedia(finePointer, false);
  const off = useMotionOff();
  const dark = useDark();
  const tabVisible = useTabVisible();
  const typing = useTyping();
  const motion = !reduced && !off;
  const running = motion && tabVisible && !typing;
  const wants3D = variant !== "app";

  // 3D snow (landing, sign-in): loaded when the page is idle, on capable devices.
  const [Scene, setScene] = useState<SceneModule["default"] | null>(null);
  const [scene3D, setScene3D] = useState<"pending" | "ready" | "failed">("pending");
  useEffect(() => {
    if (!wants3D || !motion) return;
    let cancelled = false;
    const start = () => {
      if (!canRun3D()) return setScene3D("failed");
      import("./snow-scene")
        .then((mod: SceneModule) => !cancelled && setScene(() => mod.default))
        .catch(() => !cancelled && setScene3D("failed"));
    };
    const hasIdle = "requestIdleCallback" in window;
    const idle = hasIdle ? requestIdleCallback(start, { timeout: 2500 }) : window.setTimeout(start, 600);
    return () => {
      cancelled = true;
      if (hasIdle) cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, [wants3D, motion]);
  const onReady = useCallback(() => setScene3D("ready"), []);
  const onFail = useCallback(() => setScene3D("failed"), []);
  // A scene that unmounts (snow switched off, "/" to /sign-in) is pending
  // again: the glass keeps its blur until the next one has compiled and shows.
  const onGone = useCallback(() => setScene3D((state) => (state === "failed" ? state : "pending")), []);
  const use3D = wants3D && motion && Scene && scene3D !== "failed";

  // 2D snow (the app, and the public pages when 3D is not possible).
  const canvas2D = useRef<HTMLCanvasElement>(null);
  const use2D = motion && (!wants3D || scene3D === "failed");
  const snow2D = useRef<ReturnType<typeof createSnow2D> | null>(null);
  useEffect(() => {
    const canvas = canvas2D.current;
    if (!use2D || !canvas) return;
    const snow = createSnow2D(canvas, { dark: document.documentElement.dataset.mode === "dark" });
    snow2D.current = snow;
    return () => {
      snow.dispose();
      snow2D.current = null;
    };
  }, [use2D]);
  useEffect(() => {
    snow2D.current?.setDark(dark);
  }, [dark, use2D]);
  useEffect(() => {
    const snow = snow2D.current;
    if (!snow) return;
    if (running) snow.play();
    else snow.pause();
  }, [running, use2D]);

  // Glass without blur while snow falls (counted; also undone when Next hides this page).
  const falling = running && (use2D || (use3D && scene3D === "ready"));
  useEffect(() => {
    if (!falling) return;
    return backdropStarted();
  }, [falling]);

  // Cursor parallax on the photo: a few pixels, eased, compositor-only.
  useEffect(() => {
    const img = photo.current;
    if (!img || !wants3D || !running || !fine) return;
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
      img.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(1.05)`;
      frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.02 ? requestAnimationFrame(tick) : 0;
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      tx = -((event.clientX / window.innerWidth) * 2 - 1) * max;
      ty = -((event.clientY / window.innerHeight) * 2 - 1) * max * 0.6;
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
      img.style.transform = ""; // back to the resting zoom (globals.css)
    };
  }, [photo, variant, wants3D, running, fine]);

  return (
    <>
      {use2D ? <canvas ref={canvas2D} className="campus-backdrop__snow" /> : null}
      {use3D ? (
        <div className="campus-backdrop__snow" data-shown={scene3D === "ready" || undefined}>
          <Scene
            key={variant}
            variant={variant as SnowVariant}
            dark={dark}
            active={running}
            onReady={onReady}
            onFail={onFail}
            onGone={onGone}
          />
        </div>
      ) : null}
    </>
  );
}
