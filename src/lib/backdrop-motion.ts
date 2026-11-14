"use client";

// The page background's motion (falling snow, cursor parallax):
//  - whether the visitor turned it off (Appearance menu; WCAG 2.2.2 Pause,
//    Stop, Hide), kept per browser;
//  - whether it is running right now. While it runs, <html> carries
//    data-backdrop-live and the glass panels drop their blur (globals.css):
//    re-blurring every panel 60 times a second cost about 20 fps.
// A tiny store with no dependency, shared by the background and the menu.

import { useSyncExternalStore } from "react";

const KEY = "schola-snow-off";
const listeners = new Set<() => void>();
let off: boolean | null = null;
let live = false;
let running = 0;

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // The choice made in another tab applies here too.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    off = event.newValue === "1";
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function readOff(): boolean {
  if (off === null) {
    try {
      off = localStorage.getItem(KEY) === "1";
    } catch {
      off = false;
    }
  }
  return off;
}

/** The visitor's choice: true = no snow and no parallax. */
export function useMotionOff(): boolean {
  return useSyncExternalStore(subscribe, readOff, () => false);
}

export function setMotionOff(value: boolean) {
  off = value;
  try {
    localStorage.setItem(KEY, value ? "1" : "0");
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  emit();
}

/** Whether a background animation is running now. */
export function useBackdropLive(): boolean {
  return useSyncExternalStore(subscribe, () => live, () => false);
}

/**
 * A background animation started: returns the matching "stopped". Counted,
 * so two layers (or a page kept alive by Next while hidden) never unset each other.
 */
export function backdropStarted(): () => void {
  running += 1;
  update();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    running -= 1;
    update();
  };
}

function update() {
  const next = running > 0;
  if (next) document.documentElement.setAttribute("data-backdrop-live", "");
  else document.documentElement.removeAttribute("data-backdrop-live");
  if (live === next) return;
  live = next;
  emit();
}
