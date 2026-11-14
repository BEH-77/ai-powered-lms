// Small deterministic helpers used by the seed and the simulated AI, so the
// same input always gives the same "random-looking" output.

/** FNV-1a hash of a string, as an unsigned 32-bit integer. */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic number in [0, 1) for a string. */
export function unit(text: string): number {
  return hash(text) / 0x100000000;
}

/** Deterministically picks one item of a non-empty list. */
export function pick<T>(items: readonly T[], key: string): T {
  return items[hash(key) % items.length];
}

export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
