"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Check, Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import {
  MODES,
  MODE_LABEL,
  SERVER_SNAPSHOT,
  THEMES,
  THEME_DESCRIPTION,
  THEME_LABEL,
  appearanceSnapshot,
  parseSnapshot,
  setAppearance,
  subscribeAppearance,
  type Mode,
  type Theme,
} from "@/lib/theme";
import { setMotionOff, useMotionOff } from "@/lib/backdrop-motion";
import { cn } from "@/lib/utils";

/** The stored theme and mode; the defaults while the page hydrates. */
function useAppearance() {
  const snapshot = useSyncExternalStore(subscribeAppearance, appearanceSnapshot, () => SERVER_SNAPSHOT);
  return parseSnapshot(snapshot);
}

const MODE_ICON: Record<Mode, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };

// Each option previews its own theme, whatever theme is showing now.
const SWATCHES: Record<Theme, string[]> = {
  cedar: ["bg-(--swatch-cedar-1)", "bg-(--swatch-cedar-2)", "bg-(--swatch-cedar-3)"],
  winter: ["bg-(--swatch-winter-1)", "bg-(--swatch-winter-2)", "bg-(--swatch-winter-3)"],
};

function Swatch({ theme, small }: { theme: Theme; small?: boolean }) {
  return (
    <span aria-hidden className={cn("flex shrink-0", small ? "-space-x-1" : "-space-x-1.5")}>
      {SWATCHES[theme].map((color) => (
        <span
          key={color}
          className={cn(
            "rounded-full shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--foreground)_22%,transparent)] ring-2 ring-card",
            small ? "size-3.5" : "size-5",
            color
          )}
        />
      ))}
    </span>
  );
}

/**
 * Theme and mode pickers (native radio buttons, so keyboard and screen
 * readers work as usual). Used in the appearance menu and on Settings.
 */
export function AppearanceOptions({ compact }: { compact?: boolean }) {
  const { theme, mode } = useAppearance();
  // Unique names: the menu and the Settings card can be on one page.
  const id = useId();
  return (
    <div className={compact ? "space-y-4" : "space-y-5"}>
      <fieldset>
        <legend className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Theme
        </legend>
        <div className={cn("grid gap-2", !compact && "sm:grid-cols-2")}>
          {THEMES.map((option) => (
            <label
              key={option}
              className="group flex cursor-pointer items-center gap-3 rounded-lg border bg-background px-3 py-2.5 text-sm transition duration-200 hover:border-primary/40 has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-3 has-focus-visible:ring-primary/30"
            >
              <input
                type="radio"
                name={`${id}-theme`}
                value={option}
                checked={theme === option}
                onChange={() => setAppearance({ theme: option })}
                className="sr-only"
              />
              <Swatch theme={option} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{THEME_LABEL[option]}</span>
                {!compact && (
                  <span className="block text-xs text-muted-foreground">
                    {THEME_DESCRIPTION[option]}
                  </span>
                )}
              </span>
              <Check
                className="size-4 text-primary opacity-0 transition-opacity group-has-checked:opacity-100"
                aria-hidden
              />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Mode
        </legend>
        <div className="grid grid-cols-3 gap-1 rounded-lg border bg-background p-1">
          {MODES.map((option) => {
            const Icon = MODE_ICON[option];
            return (
              <label
                key={option}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition duration-200 hover:text-foreground has-checked:bg-card has-checked:font-semibold has-checked:text-foreground has-checked:shadow-card has-focus-visible:ring-3 has-focus-visible:ring-primary/30"
              >
                <input
                  type="radio"
                  name={`${id}-mode`}
                  value={option}
                  checked={mode === option}
                  onChange={() => setAppearance({ mode: option })}
                  className="sr-only"
                />
                <Icon className="size-3.5" aria-hidden />
                {MODE_LABEL[option]}
              </label>
            );
          })}
        </div>
        {!compact && (
          <p className="mt-2 text-xs text-muted-foreground">
            System follows your device setting. The choice is saved in this browser.
          </p>
        )}
      </fieldset>

      <MotionOption />
    </div>
  );
}

/** Falling snow and parallax on the page background, on or off (WCAG 2.2.2). */
function MotionOption() {
  const off = useMotionOff();
  const hint = useId();
  return (
    <fieldset>
      <legend className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Motion</legend>
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border bg-background px-3 py-2.5 text-sm transition duration-200 hover:border-primary/40 has-focus-visible:ring-3 has-focus-visible:ring-primary/30">
        <input
          type="checkbox"
          role="switch"
          aria-describedby={hint}
          checked={!off}
          onChange={(event) => setMotionOff(!event.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className="relative h-5 w-9 shrink-0 rounded-full bg-muted-foreground/40 transition-colors peer-checked:bg-primary after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-card after:shadow-card after:transition-transform peer-checked:after:translate-x-4"
        />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Falling snow</span>
          <span id={hint} aria-hidden className="block text-xs text-muted-foreground">
            Snow and gentle movement on the background
          </span>
        </span>
      </label>
    </fieldset>
  );
}

/** The appearance button in the top bar and on the sign-in page. */
export function ThemeMenu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { theme, mode } = useAppearance();
  const ModeIcon = MODE_ICON[mode];

  // Close on Escape (focus back on the button) or on a click outside.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Appearance: ${THEME_LABEL[theme]}, ${MODE_LABEL[mode]} mode`}
        className="motion-lift flex items-center gap-2 rounded-full border glass-shell px-3 py-1.5 text-sm text-sidebar-foreground outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-primary/30"
      >
        {/* The theme's colours (not the Lucide palette icon: its SVG contains
            "13.5", a score the smoke test checks is never shown to students). */}
        <Swatch theme={theme} small />
        <span className="hidden lg:inline">{THEME_LABEL[theme]}</span>
        <ModeIcon className="size-3.5 text-sidebar-muted" aria-hidden />
      </button>
      {open && (
        <div
          id={panelId}
          role="group"
          aria-label="Appearance"
          className="motion-pop absolute top-full right-0 z-50 mt-2 w-72 rounded-xl border bg-popover p-4 text-popover-foreground shadow-raised"
        >
          <AppearanceOptions compact />
        </div>
      )}
    </div>
  );
}
