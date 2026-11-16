import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

// Tailwind v4 turns every --spacing-<name> into size utilities, including
// inline-<name> (inline-size) and block-<name> (block-size). A spacing named
// "block" made the display class "inline-block" also set inline-size: 1.75rem,
// squeezing every inline-block text to 28 px (found in design v3, Step 4).
const DISPLAY_WORDS = ["block", "flex", "grid", "table", "contents", "flow", "list", "hidden", "auto", "full", "screen", "fit", "min", "max", "px"];

describe("design tokens (design v3)", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const spacing = [...css.matchAll(/--spacing-([\w-]+)\s*:/g)].map((m) => m[1]);

  it("defines the named spacing rhythm", () => {
    assert.deepEqual(spacing.sort(), ["page", "section", "sheet", "stack", "tight"]);
  });

  it("never names a spacing after a display or sizing keyword", () => {
    for (const name of spacing) {
      assert.equal(DISPLAY_WORDS.includes(name), false, `--spacing-${name} collides with a Tailwind keyword`);
    }
  });
});
