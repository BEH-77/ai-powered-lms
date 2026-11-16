import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { durationMs } from "../src/lib/motion";

// The book reads its turn duration from the CSS motion tokens. The production
// CSS minifier rewrites "640ms" as ".64s"; reading that as 0.64 ms made every
// page turn instant (found in design v3, Step 3).
describe("motion tokens read from CSS (design v3)", () => {
  it("reads milliseconds and seconds, including the minified form", () => {
    assert.equal(durationMs("640ms", 1), 640);
    assert.equal(durationMs(" 640ms ", 1), 640);
    assert.equal(durationMs(".64s", 1), 640);
    assert.equal(durationMs("0.32s", 1), 320);
    assert.equal(durationMs("1s", 1), 1000);
  });

  it("falls back on anything that is not a positive duration", () => {
    for (const raw of ["", "fast", "640", "0ms", "-1s", "640px"]) {
      assert.equal(durationMs(raw, 520), 520, raw);
    }
  });
});
