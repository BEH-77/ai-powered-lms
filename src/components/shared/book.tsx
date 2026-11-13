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
  type WheelEvent as ReactWheelEvent,
} from "react";
import { ChevronLeft, ChevronRight, List } from "lucide-react";
import { Ornament } from "@/components/layout/logo";
import { BOOK_PAGE_FIELD, type AutosaveResult } from "@/lib/book";
import { cn } from "@/lib/utils";

// An assessment as an open book: a cover, one page per question, an end
// page. Pages turn with a 3D curl (drag a page edge or corner, swipe from an
// edge on touch, horizontal wheel, arrow keys, the Previous/Next buttons or
// the contents). Form fields never start a turn. Every page stays inside the
// surrounding <form>, so nothing typed is lost; answers are autosaved when a
// page is turned. With reduced motion the pages fade instead of curling.

export type BookPage = {
  id: string;
  /** "Question 2" — the page heading and its entry in the contents. */
  label: string;
  /** Pills next to the heading (type, points). */
  meta?: ReactNode;
  content: ReactNode;
  /** Shown with a ribbon bookmark while false; updated as the student types. */
  answered: boolean;
};

export type BookCover = {
  eyebrow: string;
  title: string;
  details: { label: string; value: string }[];
};

type Turn = { from: number; to: number; mode: "curl" | "fade"; grabY: number };
type SaveState =
  | { state: "idle" }
  | { state: "saving" }
  | { state: "saved"; at: string }
  | { state: "error"; error: string };

const TURN_MS = 650;
const FADE_MS = 220;

const ease = (t: number) => 1 - (1 - t) ** 3;
const clamp = (value: number) => Math.min(1, Math.max(0, value));

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Book({
  cover,
  pages,
  initialPage = 0,
  autosave,
  endNote,
}: {
  cover: BookCover;
  pages: BookPage[];
  /** Page to open on (0 = cover), e.g. after the form was posted. */
  initialPage?: number;
  autosave?: (formData: FormData) => Promise<AutosaveResult>;
  endNote?: ReactNode;
}) {
  const last = pages.length + 1; // cover + questions + end page
  const [index, setIndex] = useState(() => Math.min(Math.max(0, initialPage), last));
  const [turn, setTurn] = useState<Turn | null>(null);
  const [answered, setAnswered] = useState(() => pages.map((page) => page.answered));
  const [save, setSave] = useState<SaveState>({ state: "idle" });
  const [contentsOpen, setContentsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const progress = useRef(0);
  const frame = useRef(0);
  const drag = useRef<{ startX: number; width: number; moved: boolean; dir: 1 | -1; turn: Turn } | null>(
    null
  );
  const wheel = useRef(0);
  const dirty = useRef(false);
  const saving = useRef<Promise<void> | null>(null);
  const contentsId = useId();

  const labelOf = useCallback(
    (page: number) => (page === 0 ? "Cover" : page === last ? "End" : pages[page - 1].label),
    [last, pages]
  );

  // ---- Painting a turn (directly on the DOM: one style write per frame) ----

  const paint = useCallback((current: Turn, p: number) => {
    const forward = current.to > current.from;
    const flipper = pageRefs.current[forward ? current.from : current.to];
    const under = pageRefs.current[forward ? current.to : current.from];
    if (!flipper || !under) return;
    if (current.mode === "fade") {
      const top = pageRefs.current[current.to];
      top?.style.setProperty("opacity", String(p));
      return;
    }
    // Forward: the open page lifts from the right and folds over the spine.
    // Backward: the previous page comes back from the left.
    const angle = 180 * (forward ? p : 1 - p);
    const lift = Math.sin((angle * Math.PI) / 180);
    const tilt = (0.5 - current.grabY) * 14 * lift; // grabbed at a corner: the page tilts
    flipper.style.setProperty("transform", `perspective(2200px) rotateY(${-angle}deg) rotateX(${tilt}deg)`);
    flipper.style.setProperty("--fold", String(lift));
    under.style.setProperty("--shade", String(lift * (angle < 90 ? 1 : 0.6)));
  }, []);

  const resetStyles = useCallback(() => {
    for (const el of pageRefs.current) {
      if (!el) continue;
      el.style.removeProperty("transform");
      el.style.removeProperty("opacity");
      el.style.removeProperty("--fold");
      el.style.removeProperty("--shade");
    }
  }, []);

  // ---- Autosave ----

  const runAutosave = useCallback(async () => {
    if (!autosave || !dirty.current) return;
    const form = rootRef.current?.closest("form");
    if (!form) return;
    if (saving.current) await saving.current;
    dirty.current = false;
    setSave({ state: "saving" });
    const job = autosave(new FormData(form))
      .then((result) => {
        if (result.ok) {
          const at = new Date(result.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          setSave({ state: "saved", at });
          setAnnouncement(`Answers saved at ${at}.`);
        } else {
          dirty.current = true;
          setSave({ state: "error", error: result.error });
          setAnnouncement(`Not saved: ${result.error}`);
        }
      })
      .catch(() => {
        dirty.current = true;
        setSave({ state: "error", error: "No connection. Your answers are still on the page." });
      })
      .finally(() => {
        saving.current = null;
      });
    saving.current = job;
    await job;
  }, [autosave]);

  // ---- Finishing a turn ----

  const settle = useCallback(
    (current: Turn, completed: boolean) => {
      resetStyles();
      setTurn(null);
      if (!completed) return;
      setIndex(current.to);
      setAnnouncement(`${labelOf(current.to)}, page ${current.to + 1} of ${last + 1}.`);
      void runAutosave();
      // Focus moves to the new page's heading, after React shows the page.
      requestAnimationFrame(() => {
        pageRefs.current[current.to]?.querySelector<HTMLElement>("[data-page-heading]")?.focus({
          preventScroll: true,
        });
      });
    },
    [labelOf, last, resetStyles, runAutosave]
  );

  const animate = useCallback(
    (current: Turn, target: 0 | 1) => {
      cancelAnimationFrame(frame.current);
      const start = progress.current;
      const duration = (current.mode === "fade" ? FADE_MS : TURN_MS) * Math.max(0.25, Math.abs(target - start));
      const t0 = performance.now();
      const step = (now: number) => {
        const t = clamp((now - t0) / duration);
        progress.current = start + (target - start) * ease(t);
        paint(current, progress.current);
        if (t < 1) frame.current = requestAnimationFrame(step);
        else settle(current, target === 1);
      };
      frame.current = requestAnimationFrame(step);
    },
    [paint, settle]
  );

  /** Turns to a page: a curl to a neighbour, a fade for a jump or with reduced motion. */
  const goTo = useCallback(
    (to: number) => {
      if (turn || to === index || to < 0 || to > last) return;
      const mode = Math.abs(to - index) === 1 && !reducedMotion() ? "curl" : "fade";
      const next: Turn = { from: index, to, mode, grabY: 0.5 };
      progress.current = 0;
      setTurn(next);
      // Start on the next frame, once both pages are visible.
      requestAnimationFrame(() => {
        paint(next, 0);
        animate(next, 1);
      });
    },
    [animate, index, last, paint, turn]
  );

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // ---- Dragging a page edge or corner (mouse, pen, touch) ----

  // The edge says which way it turns: data-dir="1" (right) or "-1" (left).
  const onEdgeDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const dir: 1 | -1 = event.currentTarget.dataset.dir === "-1" ? -1 : 1;
    if (turn) return;
    const to = index + dir;
    if (to < 0 || to > last) return;
    const box = frameRef.current?.getBoundingClientRect();
    if (!box) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const next: Turn = {
      from: index,
      to,
      mode: reducedMotion() ? "fade" : "curl",
      grabY: clamp((event.clientY - box.top) / box.height),
    };
    drag.current = { startX: event.clientX, width: box.width, moved: false, dir, turn: next };
    progress.current = 0;
    setTurn(next);
    // Paint the starting position before the pages show (a page coming back starts folded).
    requestAnimationFrame(() => paint(next, progress.current));
  };

  const onEdgeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    const dx = (event.clientX - current.startX) * -current.dir;
    if (Math.abs(dx) > 4) current.moved = true;
    // The page follows the pointer: across the whole page = a full turn.
    progress.current = clamp(dx / current.width);
    paint(current.turn, progress.current);
  };

  const onEdgeUp = () => {
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    // A click on an edge turns the page; a drag completes past halfway, else snaps back.
    const complete = !current.moved || progress.current > 0.5;
    animate(current.turn, complete ? 1 : 0);
  };

  // ---- Keyboard and wheel (never while typing) ----

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (isEditable(event.target) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowRight" || event.key === "PageDown") goTo(index + 1);
    else if (event.key === "ArrowLeft" || event.key === "PageUp") goTo(index - 1);
    else if (event.key === "Escape" && contentsOpen) setContentsOpen(false);
    else return;
    event.preventDefault();
  };

  // Horizontal wheel or trackpad swipe only; vertical scrolling stays scrolling.
  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (isEditable(event.target) || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    wheel.current += event.deltaX;
    if (Math.abs(wheel.current) < 80) return;
    const dir = wheel.current > 0 ? 1 : -1;
    wheel.current = 0;
    goTo(index + dir);
  };

  // Typing marks the answers as changed and updates the ribbon bookmarks.
  const onInput = (event: FormEvent<HTMLDivElement>) => {
    const field = event.target;
    if (!(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement)) return;
    dirty.current = true;
    const pageEl = field.closest<HTMLElement>("[data-book-page]");
    const page = Number(pageEl?.dataset.bookPage);
    if (!page || page > pages.length) return;
    const filled = Boolean(pageEl?.querySelector("textarea")?.value.trim());
    setAnswered((list) => (list[page - 1] === filled ? list : list.map((v, i) => (i === page - 1 ? filled : v))));
  };

  const answeredCount = answered.filter(Boolean).length;
  const visible = (page: number) => page === index || (turn !== null && (page === turn.from || page === turn.to));
  const zFor = (page: number) => {
    if (!turn) return page === index ? 2 : 0;
    const forward = turn.to > turn.from;
    const flipper = turn.mode === "fade" ? turn.to : forward ? turn.from : turn.to;
    return page === flipper ? 3 : 2;
  };

  const sheets: { key: string; label: string; body: ReactNode; ribbon: boolean }[] = [
    { key: "cover", label: "Cover", body: <CoverFace cover={cover} pages={pages.length} />, ribbon: false },
    ...pages.map((page, i) => ({
      key: page.id,
      label: page.label,
      ribbon: !answered[i],
      body: (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <h3 data-page-heading tabIndex={-1} className="font-heading text-xl outline-none">
              {page.label}
              {!answered[i] && <span className="sr-only"> (not answered yet)</span>}
            </h3>
            {page.meta}
          </div>
          {page.content}
        </div>
      ),
    })),
    {
      key: "end",
      label: "End",
      ribbon: false,
      body: (
        <div className="flex flex-col gap-4">
          <h3 data-page-heading tabIndex={-1} className="font-heading text-xl outline-none">
            End of the questions
          </h3>
          <p className="text-sm">
            {answeredCount} of {pages.length} question{pages.length === 1 ? "" : "s"} answered.
          </p>
          {answeredCount < pages.length && (
            <ul className="space-y-1.5 text-sm">
              {pages.map((page, i) =>
                answered[i] ? null : (
                  <li key={page.id}>
                    <button
                      type="button"
                      onClick={() => goTo(i + 1)}
                      className="font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {page.label}: not answered yet
                    </button>
                  </li>
                )
              )}
            </ul>
          )}
          {endNote}
        </div>
      ),
    },
  ];

  return (
    <div
      ref={rootRef}
      role="region"
      aria-roledescription="book"
      aria-label={cover.title}
      onKeyDown={onKeyDown}
      onWheel={onWheel}
      onInput={onInput}
      className="space-y-3"
    >
      <input type="hidden" name={BOOK_PAGE_FIELD} value={index} />

      {/* The open book: a spine on the left, page edges on the right. */}
      <div
        ref={frameRef}
        className="relative isolate grid rounded-r-xl rounded-l-sm bg-card [perspective:2200px] [box-shadow:var(--raised-shadow),3px_0_0_-1px_var(--card),4px_0_0_-1px_var(--border),7px_0_0_-2px_var(--card),8px_0_0_-2px_var(--border)]"
      >
        {sheets.map((sheet, page) => {
          const shown = visible(page);
          return (
            <div
              key={sheet.key}
              ref={(el) => {
                pageRefs.current[page] = el;
              }}
              data-book-page={page}
              inert={!shown || (turn !== null && page !== turn.to)}
              className={cn(
                "relative col-start-1 row-start-1 origin-left [transform-style:preserve-3d] will-change-transform",
                !shown && "invisible"
              )}
              style={{ zIndex: zFor(page) }}
            >
              {/* Front of the sheet */}
              <div
                className={cn(
                  "relative h-full min-h-[26rem] overflow-hidden rounded-r-xl rounded-l-sm border [backface-visibility:hidden]",
                  page === 0 ? "border-sidebar-border bg-sidebar text-sidebar-foreground" : "bg-card"
                )}
              >
                {/* Spine shadow, and the shade cast by a page turning above */}
                <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-foreground/10 to-transparent" />
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-gradient-to-r from-foreground/25 via-foreground/5 to-transparent opacity-[var(--shade,0)]"
                />
                {/* The light on the bending page */}
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-gradient-to-l from-foreground/20 via-transparent to-transparent opacity-[var(--fold,0)]"
                />
                {sheet.ribbon && <Ribbon />}
                {/* Side padding is wider than the drag edges, so fields are never under them. */}
                <div className={cn("relative h-full", page === 0 ? "p-10 sm:p-12" : "px-11 pt-7 pb-12 sm:px-12 sm:pt-8")}>
                  {sheet.body}
                </div>
                {page > 0 && (
                  <p aria-hidden className="absolute inset-x-0 bottom-3 text-center font-heading text-xs text-muted-foreground">
                    — {page} —
                  </p>
                )}
              </div>
              {/* Back of the sheet: plain paper, seen while it turns */}
              <div
                aria-hidden
                className="absolute inset-0 rounded-l-xl rounded-r-sm border bg-muted [backface-visibility:hidden] [transform:rotateY(180deg)]"
              >
                <div className="absolute inset-0 bg-gradient-to-r from-foreground/15 to-transparent" />
              </div>
            </div>
          );
        })}

        {/* Page edges and corners: the only places a drag can start. */}
        {index < last && (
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
            className="absolute inset-y-0 left-0 z-10 w-7 cursor-grab touch-none select-none active:cursor-grabbing pointer-coarse:w-10"
          />
        )}
      </div>

      {/* Controls: contents, previous/next, where you are, autosave */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={() => setContentsOpen((open) => !open)}
            aria-expanded={contentsOpen}
            aria-controls={contentsId}
            className="flex items-center gap-1.5 rounded-lg border bg-card px-3 py-2 text-sm font-semibold transition hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none"
          >
            <List className="size-4" aria-hidden />
            Contents
          </button>
          {contentsOpen && (
            <nav
              id={contentsId}
              aria-label="Contents"
              className="motion-pop absolute bottom-full left-0 z-30 mb-2 w-72 rounded-xl border bg-popover p-2 shadow-raised"
            >
              <ol className="max-h-72 overflow-y-auto">
                {sheets.map((sheet, page) => (
                  <li key={sheet.key}>
                    <button
                      type="button"
                      onClick={() => {
                        setContentsOpen(false);
                        goTo(page);
                      }}
                      aria-current={page === index ? "page" : undefined}
                      className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition hover:bg-muted aria-[current=page]:bg-primary/10 aria-[current=page]:font-semibold"
                    >
                      <span>{sheet.label}</span>
                      <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        {sheet.ribbon && <span className="text-warn-ink">Not answered</span>}
                        {page > 0 && page}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            disabled={index === 0}
            className="flex items-center gap-1 rounded-lg px-2.5 py-2 text-sm font-semibold text-primary transition hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none disabled:opacity-40"
          >
            <ChevronLeft className="size-4" aria-hidden />
            Previous
          </button>
          <span className="min-w-28 text-center text-sm text-muted-foreground">
            {labelOf(index)} · {index + 1} / {last + 1}
          </span>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            disabled={index === last}
            className="flex items-center gap-1 rounded-lg px-2.5 py-2 text-sm font-semibold text-primary transition hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none disabled:opacity-40"
          >
            Next
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>

        <p className="min-w-36 text-right text-xs text-muted-foreground">
          {save.state === "saving" && "Saving…"}
          {save.state === "saved" && `Saved at ${save.at}`}
          {save.state === "error" && <span className="text-danger-ink">Not saved: {save.error}</span>}
          {save.state === "idle" && (autosave ? "Answers save when you turn the page" : "")}
        </p>
      </div>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

/** The cover: title, course, due date, number of questions. */
function CoverFace({ cover, pages }: { cover: BookCover; pages: number }) {
  return (
    <div className="flex h-full flex-col">
      <div aria-hidden className="pointer-events-none absolute inset-0 pattern" />
      <p className="relative text-xs font-semibold tracking-[0.2em] text-sidebar-primary uppercase">
        {cover.eyebrow}
      </p>
      <h3
        data-page-heading
        tabIndex={-1}
        className="relative mt-4 font-heading text-[2rem] leading-tight text-balance outline-none"
      >
        {cover.title}
      </h3>
      <div aria-hidden className="relative mt-5 flex items-center gap-2 text-sidebar-primary">
        <Ornament className="size-3" />
        <span className="h-px w-20 bg-gradient-to-r from-sidebar-primary/80 to-transparent" />
      </div>
      <dl className="relative mt-auto grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 pt-10 text-sm">
        {cover.details.map((detail) => (
          <div key={detail.label} className="contents">
            <dt className="text-sidebar-muted">{detail.label}</dt>
            <dd className="font-semibold">{detail.value}</dd>
          </div>
        ))}
      </dl>
      <p className="relative mt-6 text-xs text-sidebar-muted">
        {pages} question{pages === 1 ? "" : "s"} · turn the page with the arrow keys, the buttons
        below, or by dragging the page corner
      </p>
    </div>
  );
}

/** A ribbon bookmark hanging from the top of a page that is not answered yet. */
function Ribbon() {
  return (
    <span
      aria-hidden
      className="absolute top-0 right-8 z-10 h-16 w-5 bg-ornament shadow-sm [clip-path:polygon(0_0,100%_0,100%_100%,50%_78%,0_100%)]"
    />
  );
}
