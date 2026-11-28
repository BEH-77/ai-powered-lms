"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { ChevronLeft, ChevronRight, List } from "lucide-react";
import { Ornament } from "@/components/layout/logo";
import { BOOK_PAGE_FIELD, type AutosaveResult } from "@/lib/book";
import { stackEdges } from "@/lib/depth";
import { motionToken } from "@/lib/motion";
import { cn } from "@/lib/utils";

// A set of items read as an open book: a cover, one page per item, an
// optional end page. Wide screens show a two-page spread lying at a slight
// angle, and pages turn with a 3D curl: the sheet has a visible edge, the
// light on its bend travels as it lifts, and its shadow across the spine is
// deepest halfway; the page edges stack up on the side already read (3D pass).
// Narrow screens show one page and slide; reduced motion fades, flat.
// Turn by dragging a page edge or corner (the page follows the pointer and
// snaps back before halfway), swiping from an edge, the wheel, the arrow
// keys, Previous/Next or the contents. Typing, selecting text and clicking
// never turn a page. Pages that were edited are autosaved when they are left.

export type BookPage = {
  id: string;
  /** "Question 2", a student's name… — the page heading and its contents entry. */
  label: string;
  /** Pills next to the heading. */
  meta?: ReactNode;
  content: ReactNode;
  /** Unfinished pages carry a ribbon bookmark (not answered, not submitted, not approved). */
  unfinished: boolean;
};

export type BookCover = {
  eyebrow: string;
  title: string;
  details: { label: string; value: string }[];
  /** One line under the details, e.g. how to turn the pages. */
  note?: string;
};

type Mode = "curl" | "slide" | "fade";
/** The light and shadow layers inside one page (globals.css: .book-fold, .book-shade, .book-edge). */
type PageLayers = { fold: HTMLElement | null; shade: HTMLElement | null; edge: HTMLElement | null };
type Turn = { from: number; to: number; mode: Mode; grabY: number };
type SaveState =
  | { state: "idle" }
  | { state: "saving" }
  | { state: "saved"; at: string }
  | { state: "error"; error: string };

// Durations come from the motion tokens in globals.css (one set for the app);
// these are the fallbacks if a token cannot be read.
const TURN_MS = 640;
const SLIDE_MS = 320;
const FADE_MS = 200;
/** The book shows two pages side by side when it is at least this wide (px). */
const SPREAD_MIN_WIDTH = 880;
/** How far away the reader's eye is for a turning page (px): about three page widths. */
const TURN_PERSPECTIVE = 3200;

/** A whole turn: the page lifts slowly, travels, and lands softly. */
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** Finishing a turn already in motion (a released drag): decelerate only. */
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** A motion token (e.g. --motion-dur-turn) in milliseconds. */
const tokenMs = motionToken;
const clamp = (value: number) => Math.min(1, Math.max(0, value));

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The book's shadow and the edges of the pages under the open ones: one
 * line per few pages on each side (pages read on the left, still to read on
 * the right), each a sheet's edge in card colour with a border line.
 */
function stackShadow(edges: { left: number; right: number }): string {
  const layers = ["var(--raised-shadow)"];
  for (const [side, count] of [[1, edges.right], [-1, edges.left]] as const) {
    for (let i = 1; i <= count; i++) {
      layers.push(`${side * (4 * i - 1)}px 0 0 -${i}px var(--card)`, `${side * 4 * i}px 0 0 -${i}px var(--border)`);
    }
  }
  return layers.join(", ");
}

export function Book({
  cover,
  pages,
  initialPage = 0,
  autosave,
  ribbonFollowsAnswer,
  end,
}: {
  cover: BookCover;
  pages: BookPage[];
  /** Page to open on (0 = cover), e.g. after a form was posted. */
  initialPage?: number;
  /** Saves one edited page's form (its FormData) when the page is turned. */
  autosave?: (formData: FormData) => Promise<AutosaveResult>;
  /** The ribbon comes off as soon as the page's text box has an answer. */
  ribbonFollowsAnswer?: boolean;
  /** An end page listing the unfinished items. */
  end?: { title: string; note?: ReactNode };
}) {
  // Two-page spread when the book itself is wide enough (measured, so a book
  // beside a side panel or on a phone shows one page at a time).
  const [spread, setSpread] = useState(true);
  // Until then the HTML is a spread; on a narrow screen CSS shows it as one
  // page ([data-book-frame]:not([data-measured]) in globals.css), so the
  // switch to one page at a time moves nothing.
  const [measured, setMeasured] = useState(false);
  // Sheets: cover, items, end page, and a blank endpaper to complete the last spread.
  const content = pages.length + 1 + (end ? 1 : 0);
  const total = spread && content % 2 === 1 ? content + 1 : content;
  const step = spread ? 2 : 1;
  const lastView = spread ? total - 2 : total - 1;
  const align = useCallback((page: number) => (spread ? page - (page % 2) : page), [spread]);

  const [rawIndex, setIndex] = useState(() => Math.max(0, initialPage));
  const index = Math.min(align(rawIndex), lastView);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [unfinished, setUnfinished] = useState(() => pages.map((page) => page.unfinished));
  const [save, setSave] = useState<SaveState>({ state: "idle" });
  const [contentsOpen, setContentsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const castRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const progress = useRef(0);
  const frame = useRef(0);
  const drag = useRef<{ startX: number; width: number; moved: boolean; dir: 1 | -1; turn: Turn } | null>(null);
  const wheel = useRef({ sum: 0, locked: false });
  const dirty = useRef(new Set<number>());
  const contentsId = useId();

  const isItem = (page: number) => page >= 1 && page <= pages.length;
  const labelOf = useCallback(
    (page: number) =>
      page === 0 ? "Cover" : page <= pages.length ? pages[page - 1].label : page === pages.length + 1 && end ? "End" : "",
    [end, pages]
  );
  const viewLabel = useCallback(
    (view: number) =>
      spread && view + 1 < content ? `${labelOf(view)} · ${labelOf(view + 1)}` : labelOf(view),
    [content, labelOf, spread]
  );

  // ---- Painting a turn: one style write per moving element per frame ----

  /** A page's light and shadow layers (found once per page element, then remembered). */
  const layerCache = useRef(new WeakMap<HTMLElement, PageLayers>());
  const layersOf = useCallback((page: number): PageLayers | null => {
    const el = pageRefs.current[page];
    if (!el) return null;
    let found = layerCache.current.get(el);
    if (!found) {
      found = {
        fold: el.querySelector<HTMLElement>(".book-fold"),
        shade: el.querySelector<HTMLElement>(".book-shade"),
        edge: el.querySelector<HTMLElement>(":scope > .book-edge"),
      };
      layerCache.current.set(el, found);
    }
    return found;
  }, []);

  const paint = useCallback(
    (current: Turn, p: number) => {
      const forward = current.to > current.from;
      const set = (page: number, prop: string, value: string) =>
        pageRefs.current[page]?.style.setProperty(prop, value);
      if (current.mode === "fade") {
        for (let k = 0; k < step; k++) set(current.to + k, "opacity", String(p));
        return;
      }
      if (current.mode === "slide") {
        const out = forward ? -1 : 1;
        set(current.from, "transform", `translateX(${out * p * 35}%)`);
        set(current.from, "opacity", String(1 - p));
        set(current.to, "transform", `translateX(${-out * (1 - p) * 35}%)`);
        set(current.to, "opacity", String(p));
        return;
      }
      // Curl across a spread. The leaving page folds up to edge-on around the
      // spine, then the arriving page comes down from edge-on: each page is
      // one element, so nothing on a page is ever rendered twice.
      const angle = 180 * p;
      const lift = Math.sin((angle * Math.PI) / 180);
      const tilt = (0.5 - current.grabY) * 12 * lift;
      const leaving = forward ? current.from + 1 : current.from;
      const arriving = forward ? current.to : current.to + 1;
      const under = forward ? current.to + 1 : current.to;
      const covered = forward ? current.from : current.from + 1;
      const sign = forward ? -1 : 1;
      // Lifted towards the reader mid-turn, as a real page bows off the stack.
      // One perspective, seen from about three book widths away (the frame
      // used to add a second one, which swung the page far past the book).
      const raise = `translateZ(${(lift * 18).toFixed(1)}px)`;
      if (angle <= 90) {
        set(leaving, "transform", `perspective(${TURN_PERSPECTIVE}px) rotateY(${sign * angle}deg) rotateX(${tilt}deg) ${raise}`);
        set(leaving, "visibility", "visible");
        set(arriving, "visibility", "hidden");
      } else {
        set(arriving, "transform", `perspective(${TURN_PERSPECTIVE}px) rotateY(${-sign * (180 - angle)}deg) rotateX(${tilt}deg) ${raise}`);
        set(arriving, "visibility", "visible");
        set(leaving, "visibility", "hidden");
      }
      // Light and shadow, written straight onto their layers (opacity and
      // transform only; never an inherited custom property, which would make
      // the browser restyle everything on the page every frame).
      for (const page of [leaving, arriving]) {
        const layers = layersOf(page);
        if (!layers) continue;
        // The bend travels from the spine across the page as it lifts (globals.css .book-fold).
        const away = page % 2 === 0 ? -1 : 1;
        layers.fold?.style.setProperty("opacity", lift.toFixed(3));
        layers.fold?.style.setProperty("transform", `translateX(${(away * lift * 20).toFixed(2)}%)`);
        // The sheet's edge, only near edge-on.
        layers.edge?.style.setProperty("opacity", (lift ** 3 * 0.6).toFixed(3));
      }
      // The shadow across the spine, deepest with the page upright.
      castRef.current?.style.setProperty("opacity", (lift * 0.9).toFixed(3));
      // The shadow the turning page casts: on the page it uncovers, deepest
      // just after it lifts; then on the page it is about to cover, deepest
      // just before it lands.
      layersOf(under)?.shade?.style.setProperty("opacity", String(angle <= 90 ? Math.sin(((90 - angle) / 90) * Math.PI) * 0.85 : 0));
      layersOf(covered)?.shade?.style.setProperty("opacity", String(angle > 90 ? Math.sin(((angle - 90) / 90) * (Math.PI / 2)) * 0.75 : 0));
    },
    [layersOf, step]
  );

  const resetStyles = useCallback(() => {
    for (const [page, el] of pageRefs.current.entries()) {
      if (!el) continue;
      for (const prop of ["transform", "opacity", "visibility"]) el.style.removeProperty(prop);
      const layers = layersOf(page);
      for (const layer of [layers?.fold, layers?.shade, layers?.edge]) {
        layer?.style.removeProperty("opacity");
        layer?.style.removeProperty("transform");
      }
    }
    castRef.current?.style.removeProperty("opacity");
  }, [layersOf]);

  // ---- Autosave the pages that were edited ----

  const runAutosave = useCallback(
    async (leftPages: number[]) => {
      if (!autosave) return;
      const forms = new Set<HTMLFormElement>();
      for (const page of leftPages) {
        if (!dirty.current.has(page)) continue;
        dirty.current.delete(page);
        const el = pageRefs.current[page];
        const form = el?.querySelector<HTMLFormElement>("form[data-autosave]") ?? el?.closest("form");
        if (form) forms.add(form);
      }
      if (forms.size === 0) return;
      setSave({ state: "saving" });
      try {
        const results = await Promise.all([...forms].map((form) => autosave(new FormData(form))));
        const failed = results.find((result) => !result.ok);
        if (failed && !failed.ok) {
          for (const page of leftPages) dirty.current.add(page);
          setSave({ state: "error", error: failed.error });
          setAnnouncement(`Not saved: ${failed.error}`);
        } else {
          const at = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          setSave({ state: "saved", at });
          setAnnouncement(`Saved at ${at}.`);
        }
      } catch {
        for (const page of leftPages) dirty.current.add(page);
        setSave({ state: "error", error: "No connection. Your work is still on the page." });
      }
    },
    [autosave]
  );

  // ---- Finishing a turn ----

  const settle = useCallback(
    (current: Turn, completed: boolean) => {
      resetStyles();
      setTurn(null);
      wheel.current.locked = false;
      if (!completed) return;
      setIndex(current.to);
      setAnnouncement(`${viewLabel(current.to)}, page ${current.to + 1} of ${content}.`);
      void runAutosave(Array.from({ length: step }, (_, k) => current.from + k));
      requestAnimationFrame(() => {
        pageRefs.current[current.to]
          ?.querySelector<HTMLElement>("[data-page-heading]")
          ?.focus({ preventScroll: true });
      });
    },
    [content, resetStyles, runAutosave, step, viewLabel]
  );

  const animate = useCallback(
    (current: Turn, target: 0 | 1) => {
      cancelAnimationFrame(frame.current);
      const base =
        current.mode === "curl"
          ? tokenMs("--motion-dur-turn", TURN_MS)
          : current.mode === "slide"
            ? tokenMs("--motion-dur-slow", SLIDE_MS)
            : tokenMs("--motion-dur-base", FADE_MS);
      const start = progress.current;
      const duration = base * Math.max(0.3, Math.abs(target - start));
      // From rest (a button, a key, a tap): ease in and out. From a drag
      // already under way: carry its speed and settle.
      const ease = start === 0 && target === 1 && current.mode !== "fade" ? easeInOut : easeOut;
      const t0 = performance.now();
      const tick = (now: number) => {
        const t = clamp((now - t0) / duration);
        progress.current = start + (target - start) * ease(t);
        paint(current, progress.current);
        if (t < 1) frame.current = requestAnimationFrame(tick);
        else settle(current, target === 1);
      };
      frame.current = requestAnimationFrame(tick);
    },
    [paint, settle]
  );

  const modeFor = useCallback(
    (from: number, to: number): Mode => {
      if (reducedMotion() || Math.abs(to - from) !== step) return "fade";
      return spread ? "curl" : "slide";
    },
    [spread, step]
  );

  /** Shows the view holding `page`. */
  const goTo = useCallback(
    (page: number) => {
      const to = align(Math.min(Math.max(page, 0), lastView));
      if (turn || to === index) return;
      const next: Turn = { from: index, to, mode: modeFor(index, to), grabY: 0.5 };
      progress.current = 0;
      setTurn(next);
      requestAnimationFrame(() => {
        paint(next, 0);
        animate(next, 1);
      });
    },
    [align, animate, index, lastView, modeFor, paint, turn]
  );

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new ResizeObserver(([entry]) => {
      setSpread(entry.contentRect.width >= SPREAD_MIN_WIDTH);
      setMeasured(true);
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  // Wheel: sideways always turns; up/down turns only while the whole book is
  // on screen (otherwise it scrolls the page as usual). A native listener,
  // because React's wheel listener cannot cancel the scroll.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onWheel = (event: WheelEvent) => {
      if (isEditable(event.target)) return;
      const box = frameRef.current?.getBoundingClientRect();
      const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      const fits = box !== undefined && box.top >= 0 && box.bottom <= window.innerHeight;
      if (!sideways && !fits) return;
      event.preventDefault();
      if (wheel.current.locked) return;
      wheel.current.sum += sideways ? event.deltaX : event.deltaY;
      if (Math.abs(wheel.current.sum) < 60) return;
      const dir = wheel.current.sum > 0 ? 1 : -1;
      wheel.current = { sum: 0, locked: true };
      root.dispatchEvent(new CustomEvent("book-turn", { detail: dir }));
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, []);

  // The wheel listener above asks for a turn; this one knows the current page.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onTurn = (event: Event) => {
      const dir = (event as CustomEvent<number>).detail;
      const target = index + dir * step;
      if (target < 0 || target > lastView) wheel.current.locked = false;
      else goTo(target);
    };
    root.addEventListener("book-turn", onTurn);
    return () => root.removeEventListener("book-turn", onTurn);
  }, [goTo, index, lastView, step]);

  // ---- Dragging a page edge or corner ----

  const onEdgeDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const dir: 1 | -1 = event.currentTarget.dataset.dir === "-1" ? -1 : 1;
    if (turn) return;
    const to = index + dir * step;
    if (to < 0 || to > lastView) return;
    const box = frameRef.current?.getBoundingClientRect();
    if (!box) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const next: Turn = { from: index, to, mode: modeFor(index, to), grabY: clamp((event.clientY - box.top) / box.height) };
    drag.current = { startX: event.clientX, width: box.width, moved: false, dir, turn: next };
    progress.current = 0;
    setTurn(next);
    requestAnimationFrame(() => paint(next, progress.current));
  };

  const onEdgeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    const dx = (event.clientX - current.startX) * -current.dir;
    if (Math.abs(dx) > 4) current.moved = true;
    progress.current = clamp(dx / current.width);
    paint(current.turn, progress.current);
  };

  const onEdgeUp = () => {
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    // A tap on an edge turns the page; a drag completes past halfway, else snaps back.
    animate(current.turn, !current.moved || progress.current > 0.5 ? 1 : 0);
  };

  // ---- Keyboard (never while typing) ----

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (isEditable(event.target) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowRight" || event.key === "PageDown") goTo(index + step);
    else if (event.key === "ArrowLeft" || event.key === "PageUp") goTo(index - step);
    else if (event.key === "Escape" && contentsOpen) setContentsOpen(false);
    else return;
    event.preventDefault();
  };

  // Edits mark the page for autosave; with answers, the ribbon follows the text box.
  const onInput = (event: FormEvent<HTMLDivElement>) => {
    const pageEl = (event.target as HTMLElement).closest<HTMLElement>("[data-book-page]");
    const page = Number(pageEl?.dataset.bookPage);
    if (!pageEl || !isItem(page)) return;
    dirty.current.add(page);
    if (!ribbonFollowsAnswer) return;
    const open = !pageEl.querySelector("textarea")?.value.trim();
    setUnfinished((list) => (list[page - 1] === open ? list : list.map((v, i) => (i === page - 1 ? open : v))));
  };

  const shown = (page: number) => {
    const inView = (view: number) => page >= view && page < view + step;
    return inView(index) || (turn !== null && (inView(turn.from) || inView(turn.to)));
  };
  const zFor = (page: number) => {
    if (!turn) return 2;
    if (turn.mode !== "curl") return page >= turn.to && page < turn.to + step ? 3 : 2;
    const forward = turn.to > turn.from;
    const moving = forward ? [turn.from + 1, turn.to] : [turn.from, turn.to + 1];
    return moving.includes(page) ? 3 : 1;
  };
  const unfinishedCount = unfinished.filter(Boolean).length;

  const sheets: { key: string; label: string; body: ReactNode; ribbon: boolean; kind: "cover" | "item" | "end" | "blank" }[] = [
    { key: "cover", label: "Cover", kind: "cover", ribbon: false, body: <CoverFace cover={cover} /> },
    ...pages.map((page, i) => ({
      key: page.id,
      label: page.label,
      kind: "item" as const,
      ribbon: unfinished[i],
      body: (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <h3 data-page-heading tabIndex={-1} className="font-heading text-xl outline-none">
              {page.label}
              {unfinished[i] && <span className="sr-only"> (unfinished)</span>}
            </h3>
            {page.meta}
          </div>
          {page.content}
        </div>
      ),
    })),
    ...(end
      ? [
          {
            key: "end",
            label: "End",
            kind: "end" as const,
            ribbon: false,
            body: (
              <div className="flex flex-col gap-4">
                <h3 data-page-heading tabIndex={-1} className="font-heading text-xl outline-none">
                  {end.title}
                </h3>
                <p className="text-sm">
                  {pages.length - unfinishedCount} of {pages.length} done.
                </p>
                {unfinishedCount > 0 && (
                  <ul className="space-y-1.5 text-sm">
                    {pages.map((page, i) =>
                      unfinished[i] ? (
                        <li key={page.id}>
                          <button
                            type="button"
                            onClick={() => goTo(i + 1)}
                            className="font-semibold text-primary underline-offset-4 hover:underline"
                          >
                            {page.label}: not finished
                          </button>
                        </li>
                      ) : null
                    )}
                  </ul>
                )}
                {end.note}
              </div>
            ),
          },
        ]
      : []),
    ...(total > content ? [{ key: "blank", label: "", kind: "blank" as const, ribbon: false, body: null }] : []),
  ];

  return (
    <div
      ref={rootRef}
      role="region"
      aria-roledescription="book"
      aria-label={cover.title}
      onKeyDown={onKeyDown}
      onInput={onInput}
      className="space-y-3"
    >
      <input type="hidden" name={BOOK_PAGE_FIELD} value={index} />

      <div
        ref={frameRef}
        data-book-frame
        data-measured={measured ? "" : undefined}
        data-turning={turn && turn.mode !== "fade" ? "" : undefined}
        className={cn(
          "relative isolate grid rounded-xl",
          // An open spread lies at a slight angle (globals.css; flat with reduced motion).
          spread ? "book-pose grid-cols-2" : "grid-cols-1"
        )}
        style={{ boxShadow: stackShadow(stackEdges(index, lastView, step)) }}
      >
        {/* The shadow across the spine while a page turns. */}
        {spread && <div ref={castRef} aria-hidden className="book-cast" />}
        {sheets.map((sheet, page) => {
          const left = spread && page % 2 === 0;
          const visible = shown(page);
          return (
            <div
              key={sheet.key}
              ref={(el) => {
                pageRefs.current[page] = el;
              }}
              data-book-page={page}
              data-page-id={sheet.key}
              inert={!visible || (turn !== null && !(page >= turn.to && page < turn.to + step))}
              className={cn(
                "relative row-start-1 [transform-style:preserve-3d]",
                // Its own layer only while a turn is under way (60fps-animation).
                turn && turn.mode !== "fade" && visible && "will-change-transform",
                spread ? (left ? "col-start-1 origin-right" : "col-start-2 origin-left") : "col-start-1 origin-left",
                !visible && "invisible"
              )}
              style={{ zIndex: zFor(page) }}
            >
              <div
                className={cn(
                  "relative h-full min-h-[26rem] overflow-hidden border [backface-visibility:hidden]",
                  spread ? (left ? "rounded-l-xl border-r-0" : "rounded-r-xl") : "rounded-xl",
                  // The cover is bound in the theme's accent: forest green or terracotta.
                  sheet.kind === "cover" ? "border-primary bg-primary text-primary-foreground" : "bg-card"
                )}
              >
                {/* The spine: shade towards the fold */}
                <div
                  aria-hidden
                  className={cn(
                    "book-spine pointer-events-none absolute inset-y-0 w-12",
                    left ? "right-0 bg-gradient-to-l" : "left-0 bg-gradient-to-r",
                    "from-foreground/12 to-transparent"
                  )}
                />
                {/* Shadow of the page turning above, and the light on a bending page (globals.css). */}
                <div aria-hidden className="book-shade" data-side={left ? "left" : "right"} />
                <div aria-hidden className="book-fold" data-side={left ? "left" : "right"} />
                {sheet.ribbon && <Ribbon />}
                {/* Side padding is wider than the drag edges, so fields are never under them. */}
                <div className={cn("relative h-full", sheet.kind === "cover" ? "p-10 sm:p-12" : "px-11 pt-7 pb-12 sm:px-12 sm:pt-8")}>
                  {sheet.body}
                </div>
                {sheet.kind !== "cover" && sheet.kind !== "blank" && (
                  <p aria-hidden className="absolute inset-x-0 bottom-3 text-center font-heading text-xs text-muted-foreground">
                    — {page} —
                  </p>
                )}
              </div>
              {/* The sheet's thickness at its free edge, seen while it stands up (globals.css). */}
              {spread && <div aria-hidden className="book-edge" data-side={left ? "left" : "right"} />}
            </div>
          );
        })}

        {/* Page edges and corners: the only places a drag can start. */}
        {index < lastView && (
          <div
            aria-hidden
            data-dir="1"
            onPointerDown={onEdgeDown}
            onPointerMove={onEdgeMove}
            onPointerUp={onEdgeUp}
            onPointerCancel={onEdgeUp}
            className="group absolute inset-y-0 right-0 z-10 w-7 cursor-grab touch-none select-none active:cursor-grabbing pointer-coarse:w-10"
          >
            <span className="absolute right-0 bottom-0 size-7 origin-bottom-right rounded-tl-lg bg-gradient-to-tl from-muted via-card to-card shadow-[-2px_-2px_6px_rgb(0_0_0/0.12)] transition-transform duration-200 group-hover:scale-125" />
          </div>
        )}
        {index > 0 && (
          <div
            aria-hidden
            data-dir="-1"
            onPointerDown={onEdgeDown}
            onPointerMove={onEdgeMove}
            onPointerUp={onEdgeUp}
            onPointerCancel={onEdgeUp}
            className="group absolute inset-y-0 left-0 z-10 w-7 cursor-grab touch-none select-none active:cursor-grabbing pointer-coarse:w-10"
          >
            <span className="absolute bottom-0 left-0 size-7 origin-bottom-left rounded-tr-lg bg-gradient-to-tr from-muted via-card to-card shadow-[2px_-2px_6px_rgb(0_0_0/0.12)] transition-transform duration-200 group-hover:scale-125" />
          </div>
        )}
      </div>

      {/* Contents, Previous/Next, where you are, autosave */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border glass-shell px-2 py-1.5 text-sidebar-foreground">
        <div className="relative">
          <button
            type="button"
            onClick={() => setContentsOpen((open) => !open)}
            aria-expanded={contentsOpen}
            aria-controls={contentsId}
            className="motion-lift flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none"
          >
            <List className="size-4" aria-hidden />
            Contents
          </button>
          {contentsOpen && (
            <nav
              id={contentsId}
              aria-label="Contents"
              className="motion-pop absolute bottom-full left-0 z-30 mb-2 w-72 max-w-[calc(100vw-4rem)] rounded-xl border bg-popover p-2 text-popover-foreground shadow-raised"
            >
              <ol className="max-h-72 overflow-y-auto">
                {sheets.map((sheet, page) =>
                  sheet.kind === "blank" ? null : (
                    <li key={sheet.key}>
                      <button
                        type="button"
                        onClick={() => {
                          setContentsOpen(false);
                          goTo(page);
                        }}
                        aria-current={page >= index && page < index + step ? "page" : undefined}
                        className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition hover:bg-muted aria-[current=page]:bg-primary/10 aria-[current=page]:font-semibold"
                      >
                        <span className="min-w-0 truncate">{sheet.label}</span>
                        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                          {sheet.ribbon && <span className="text-warn-ink">Unfinished</span>}
                          {page > 0 && page}
                        </span>
                      </button>
                    </li>
                  )
                )}
              </ol>
            </nav>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => goTo(index - step)}
            disabled={index === 0}
            className="flex items-center gap-1 rounded-lg px-2.5 py-2 text-sm font-semibold text-sidebar-primary transition hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none disabled:opacity-40"
          >
            <ChevronLeft className="size-4" aria-hidden />
            Previous
          </button>
          <span className="min-w-12 text-center text-sm text-sidebar-muted sm:min-w-28">
            {index + 1}
            {spread && index + 1 < content ? `–${index + 2}` : ""} / {content}
          </span>
          <button
            type="button"
            onClick={() => goTo(index + step)}
            disabled={index >= lastView}
            className="flex items-center gap-1 rounded-lg px-2.5 py-2 text-sm font-semibold text-sidebar-primary transition hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none disabled:opacity-40"
          >
            Next
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>

        {autosave && <p className="min-w-36 pr-2 text-right text-xs text-sidebar-muted">
          {save.state === "saving" && "Saving…"}
          {save.state === "saved" && `Saved at ${save.at}`}
          {save.state === "error" && <span className="text-destructive">Not saved: {save.error}</span>}
          {save.state === "idle" && "Saved when you turn the page"}
        </p>}
      </div>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

/** The cover, in the theme's accent: eyebrow, title, details (all text at full strength for 4.5:1). */
function CoverFace({ cover }: { cover: BookCover }) {
  return (
    <div className="flex h-full flex-col">
      <p className="relative text-sm font-semibold">{cover.eyebrow}</p>
      <h3
        data-page-heading
        tabIndex={-1}
        className="display-title relative mt-3 text-[clamp(2rem,1.55rem+1.3vw,2.75rem)] outline-none"
      >
        {cover.title}
      </h3>
      <div aria-hidden className="relative mt-5 flex items-center gap-2">
        <Ornament className="size-3" />
        <span className="h-px w-20 bg-gradient-to-r from-current to-transparent opacity-70" />
      </div>
      <dl className="relative mt-auto grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 pt-10 text-sm">
        {cover.details.map((detail) => (
          <div key={detail.label} className="contents">
            <dt>{detail.label}</dt>
            <dd className="font-semibold">{detail.value}</dd>
          </div>
        ))}
      </dl>
      {cover.note && <p className="relative mt-6 text-xs">{cover.note}</p>}
    </div>
  );
}

/** A ribbon bookmark hanging from the top of an unfinished page. */
function Ribbon() {
  return (
    <span
      aria-hidden
      className="absolute top-0 right-8 z-10 h-16 w-5 bg-ornament shadow-sm [clip-path:polygon(0_0,100%_0,100%_100%,50%_78%,0_100%)]"
    />
  );
}
