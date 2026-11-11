import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

function pageFolders(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const own = entries.some((e) => e.isFile() && e.name === "page.tsx") ? [dir] : [];
  return [
    ...own,
    ...entries.filter((e) => e.isDirectory()).flatMap((e) => pageFolders(path.join(dir, e.name))),
  ];
}

describe("project structure", () => {
  it("gives every signed-in page its own loading boundary", () => {
    const folders = ["student", "instructor"].flatMap((area) =>
      pageFolders(path.join("src", "app", area))
    );
    assert.equal(folders.length > 0, true);
    const missing = folders.filter((dir) => !existsSync(path.join(dir, "loading.tsx")));
    assert.deepEqual(missing, [], "run: node scripts/add-loading-files.mjs");
  });
});
