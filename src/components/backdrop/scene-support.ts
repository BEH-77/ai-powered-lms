// Whether this device should get the 3D campus scene, decided before any 3D
// code is downloaded (this file imports nothing from three.js).

type Hints = Navigator & {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
};

/**
 * True when the browser has hardware WebGL 2 and the device is not a
 * low-power one. Otherwise the page keeps its sharp static photo (and the 2D
 * snow, if motion is allowed).
 */
export function canRun3D(): boolean {
  const hints = navigator as Hints;
  if (hints.connection?.saveData) return false; // the visitor asked to save data
  if ((hints.deviceMemory ?? 8) < 4) return false; // under 4 GB of memory
  if ((navigator.hardwareConcurrency ?? 8) < 4) return false; // under 4 processor threads
  try {
    const probe = document.createElement("canvas");
    // "Major performance caveat" = software rendering: treated as no WebGL.
    const gl = probe.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** How long the page's largest paint must have been settled before 3D work starts. */
const QUIET_MS = 350;

/**
 * Runs `task` once the page has loaded, its text and images have painted
 * (no new "largest contentful paint" for a moment) and the browser is idle.
 * So the 3D download never competes with what the visitor is waiting to read.
 * Returns a function that cancels it.
 */
export function whenIdle(task: () => void): () => void {
  let cancelled = false;
  let idle = 0;
  let timer = 0;
  let paints: PerformanceObserver | null = null;
  const run = () => {
    if (!cancelled) task();
  };
  const settled = () => {
    paints?.disconnect(); // from here on nothing restarts the wait
    if (cancelled) return;
    // (Safari has no requestIdleCallback.)
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(run, { timeout: 1200 });
    else run();
  };
  const quiet = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(settled, QUIET_MS);
  };
  const loaded = () => {
    if (cancelled) return;
    try {
      // Each later, larger paint restarts the wait.
      paints = new PerformanceObserver(quiet);
      paints.observe({ type: "largest-contentful-paint", buffered: true });
    } catch {
      // Not supported: the plain wait below is enough.
    }
    quiet();
  };
  if (document.readyState === "complete") loaded();
  else window.addEventListener("load", loaded, { once: true });
  return () => {
    cancelled = true;
    paints?.disconnect();
    window.removeEventListener("load", loaded);
    window.clearTimeout(timer);
    if (idle) window.cancelIdleCallback?.(idle);
  };
}
