// Reading the motion tokens of globals.css from script (design v3).

/**
 * A CSS duration in milliseconds: "640ms", ".64s" or "0.64s" (the CSS
 * minifier rewrites "640ms" as ".64s"). Anything else gives the fallback.
 */
export function durationMs(raw: string, fallback: number): number {
  const text = raw.trim();
  const match = /^(-?(?:\d+\.?\d*|\.\d+))(ms|s)$/.exec(text);
  if (!match) return fallback;
  const value = Number(match[1]) * (match[2] === "s" ? 1000 : 1);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** A motion token on <html> (e.g. --motion-dur-turn) in milliseconds. */
export function motionToken(name: string, fallback: number): number {
  return durationMs(getComputedStyle(document.documentElement).getPropertyValue(name), fallback);
}
