"use client";

// The page background of every page: ONE layer pinned to the window
// (position: fixed, the height of the largest viewport, behind all content),
// so it never scrolls, ends, repeats or resizes while the page scrolls; the
// panels scroll over it. Inside, bottom to top:
//   1. the snowy campus photo, a sharp HTML <picture> (AVIF / WebP copies of
//      the 1280 px original, chosen per screen width and pixel density),
//      zoomed 1.05× so a few pixels of cursor parallax never show its edges;
//   2. a gentle overlay in the page colour (contrast for the glass panels);
//   3. snowfall: inside the app, one 2D canvas in three depth layers
//      (snow-2d.ts), lighter on data-heavy pages (grade review, insights,
//      students, progress, results). No three.js inside the app, ever.
//   4. landing and sign-in only (3D pass): once the page has loaded and the
//      browser is idle, the 3D campus scene (scene3d/campus-scene.tsx, its own
//      lazily loaded chunk with three.js) fades in over the photo: the same
//      photo in depth layers, 3D snow, a camera that follows cursor and
//      scroll. Without hardware WebGL, on a low-power device, or if the scene
//      fails or runs slowly, these pages keep the photo and the 2D snow.
// Motion stops for reduced motion (no snow, no 3D: the static photo), the
// "Falling snow" switch (the same), a hidden tab, a page Next keeps alive
// while hidden, and while someone types. While the background moves,
// <html data-backdrop-live> takes the blur off the glass panels
// (globals.css): blurring panels over a moving background cost ~20 fps.
//
// Depth (3D pass, Step 2): the 3D camera moves into the campus on sign-in and
// further on "check your email" (src/lib/depth.ts), which also leaves a mark
// for the first app page: its photo starts from that closer view and settles
// (<html data-entering>, set before paint by ENTER_SCRIPT). Inside the app,
// with a mouse, the photo and the snow shift a few pixels by depth and cards
// lean towards the cursor (card-tilt.ts); none of it without motion.

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Component, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { startCardTilt } from "@/components/layout/card-tilt";
import { backdropStarted, useMotionOff } from "@/lib/backdrop-motion";
import { ENTER_KEY, cameraPushFor } from "@/lib/depth";
import { canRun3D, whenIdle } from "./scene-support";
import { createSnow2D } from "./snow-2d";

// The only door to three.js: a dynamic import, so it is a chunk of its own
// that the browser fetches when the scene is first shown (tests/structure.test.ts).
const CampusScene = dynamic(() => import("./scene3d/campus-scene"), { ssr: false });

type Variant = "landing" | "signin" | "app";

/** If the 3D scene throws (no WebGL context after all), fall back instead of breaking the page. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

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
  // The first app page after "check your email": the photo settles from the
  // pushed-in view (a CSS animation); then the mark goes, and parallax may start.
  useEffect(() => {
    const html = document.documentElement;
    const img = photo.current;
    if (!html.hasAttribute("data-entering") || !img) return;
    const done = () => html.removeAttribute("data-entering");
    const onEnd = (event: AnimationEvent) => {
      if (event.animationName === "schola-enter") done();
    };
    img.addEventListener("animationend", onEnd);
    // No animation runs (reduced motion switched on meanwhile, a hidden tab): do not wait forever.
    const timer = window.setTimeout(done, 2500);
    return () => {
      img.removeEventListener("animationend", onEnd);
      window.clearTimeout(timer);
      done();
    };
  }, []);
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
  // "Check your email": the next app page loaded settles in from this view.
  const checkEmail = pathname.startsWith("/sign-in/check-email");
  useEffect(() => {
    if (!checkEmail) return;
    try {
      localStorage.setItem(ENTER_KEY, String(Date.now()));
    } catch {
      // Private mode: the app simply opens without the settle.
    }
  }, [checkEmail]);
  return (
    <LiveBackdrop
      key={variant === "app" ? "app" : "public"}
      variant={variant}
      density={densityFor(variant, pathname)}
      push={cameraPushFor(pathname)}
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
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode", "data-theme"] });
  return () => o.disconnect();
}
const useDark = () =>
  useSyncExternalStore(subscribeAttr, () => document.documentElement.dataset.mode === "dark", () => false);
/** Theme and mode as one string: changes whenever the page colours do. */
const useAppearance = () =>
  useSyncExternalStore(
    subscribeAttr,
    () => `${document.documentElement.dataset.theme ?? ""}/${document.documentElement.dataset.mode ?? ""}`,
    () => ""
  );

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
  push,
  photo,
}: {
  variant: Variant;
  density: number;
  /** How far the 3D camera has moved into the campus (public pages). */
  push: number;
  photo: React.RefObject<HTMLImageElement | null>;
}) {
  const reduced = useMedia(reducedMotion, true);
  const fine = useMedia(finePointer, false);
  const off = useMotionOff();
  const dark = useDark();
  const appearance = useAppearance();
  const tabVisible = useTabVisible();
  const typing = useTyping();
  const motion = !reduced && !off;
  const running = motion && tabVisible && !typing;
  const isPublic = variant !== "app";

  // Which background moves here. The app: always the 2D snow. Public pages:
  // decided once the page is idle ("wait" = the static photo meanwhile), 3D
  // if this device can, else 2D; a 3D failure also ends in 2D.
  const [stage, setStage] = useState<"wait" | "3d" | "2d">(isPublic ? "wait" : "2d");
  const [sceneReady, setSceneReady] = useState(false);
  useEffect(() => {
    if (stage !== "wait" || !motion) return;
    return whenIdle(() => setStage(canRun3D() ? "3d" : "2d"));
  }, [stage, motion]);
  const scene = motion && stage === "3d";
  const flat = motion && stage === "2d";
  const moving = running && (stage === "2d" || (stage === "3d" && sceneReady));

  // The 2D snow canvas exists only while 2D snow may fall (never with reduced motion).
  const canvas = useRef<HTMLCanvasElement>(null);
  const snow = useRef<ReturnType<typeof createSnow2D> | null>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!flat || !el) return;
    // The density effect below sets how much snow (it runs right after this one).
    const created = createSnow2D(el, { dark: document.documentElement.dataset.mode === "dark" });
    snow.current = created;
    return () => {
      created.dispose();
      snow.current = null;
    };
  }, [flat]);
  useEffect(() => {
    snow.current?.setDark(dark);
  }, [dark, flat]);
  useEffect(() => {
    snow.current?.setDensity(density);
  }, [density, flat]);
  useEffect(() => {
    const current = snow.current;
    if (!current) return;
    if (running) current.play();
    else current.pause();
  }, [running, flat]);

  // Glass without blur while the background moves (counted; also undone when Next hides this page).
  useEffect(() => {
    if (!moving) return;
    return backdropStarted();
  }, [moving]);

  // Inside the app, with a mouse and motion allowed: cards lean towards the cursor.
  useEffect(() => {
    if (variant !== "app" || !motion || !fine) return;
    return startCardTilt();
  }, [variant, motion, fine]);

  // Without the 3D scene (the app, or public pages without WebGL), with a
  // mouse: the photo shifts a few pixels (compositor only) and the snow layers
  // shift by depth, the near flakes most. Not while the first app page settles in.
  useEffect(() => {
    const img = photo.current;
    if (!img || !flat || !running || !fine) return;
    const max = variant === "landing" ? 8 : variant === "signin" ? 5 : 4;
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
      if (event.pointerType !== "mouse" || document.documentElement.hasAttribute("data-entering")) return;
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
  }, [photo, variant, flat, running, fine]);

  if (scene && variant !== "app") {
    return (
      <SceneLayer
        variant={variant}
        push={push}
        running={running}
        dark={dark}
        appearance={appearance}
        onReadyChange={setSceneReady}
        onFail={() => setStage("2d")}
      />
    );
  }
  return flat ? <canvas ref={canvas} className="campus-backdrop__snow" /> : null;
}

/**
 * The 3D scene's layer: invisible until its first frame is drawn, then a
 * plain fade over the same photo. Unmounted (and so disposed) whenever the
 * scene may not run; it tells the backdrop when it is on screen.
 */
function SceneLayer({
  variant,
  push,
  running,
  dark,
  appearance,
  onReadyChange,
  onFail,
}: {
  variant: "landing" | "signin";
  push: number;
  running: boolean;
  dark: boolean;
  appearance: string;
  onReadyChange: (ready: boolean) => void;
  onFail: () => void;
}) {
  const [ready, setReady] = useState(false);
  const report = useRef(onReadyChange);
  useEffect(() => {
    report.current = onReadyChange;
  });
  useEffect(() => () => report.current(false), []);
  return (
    <div className="campus-backdrop__scene" data-ready={ready ? "" : undefined}>
      <SceneBoundary onError={onFail}>
        <CampusScene
          variant={variant}
          push={push}
          running={running}
          dark={dark}
          appearance={appearance}
          onReady={() => {
            setReady(true);
            report.current(true);
          }}
          onFail={onFail}
        />
      </SceneBoundary>
    </div>
  );
}
