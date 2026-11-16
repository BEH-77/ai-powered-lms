import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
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

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.(ts|tsx)$/.test(entry.name) ? [file.split(path.sep).join("/")] : [];
  });
}

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return tsxFiles(file);
    return entry.name.endsWith(".tsx") ? [file.split(path.sep).join("/")] : [];
  });
}

// Screens finished before the rule below (Phases 1–13). They are not reworked
// for it; never add a new file to this list.
const STYLED_BEFORE_PHASE_14 = new Set([
  "src/app/instructor/courses/[courseId]/assessments/[assessmentId]/page.tsx",
  "src/app/instructor/courses/[courseId]/assessments/page.tsx",
  "src/app/instructor/courses/[courseId]/materials/page.tsx",
  "src/app/instructor/courses/[courseId]/page.tsx",
  "src/app/instructor/courses/[courseId]/questions/page.tsx",
  "src/app/instructor/courses/page.tsx",
  "src/app/instructor/insights/page.tsx",
  "src/app/instructor/page.tsx",
  "src/app/instructor/settings/page.tsx",
  "src/app/instructor/students/page.tsx",
  "src/app/layout.tsx",
  "src/app/sign-in/check-email/page.tsx",
  "src/app/sign-in/layout.tsx",
  "src/app/sign-in/page.tsx",
  "src/app/sign-in/sign-in-form.tsx",
  "src/app/student/assessments/[assessmentId]/page.tsx",
  "src/app/student/check/[sessionId]/page.tsx",
  "src/app/student/courses/[courseId]/check/page.tsx",
  "src/app/student/courses/[courseId]/page.tsx",
  "src/app/student/courses/page.tsx",
  "src/app/student/page.tsx",
  "src/app/student/practice/[sessionId]/page.tsx",
  "src/app/student/practice/page.tsx",
  "src/app/student/progress/page.tsx",
  "src/app/student/settings/page.tsx",
]);

describe("project structure", () => {
  it("gives every signed-in page its own loading boundary", () => {
    const folders = ["student", "instructor"].flatMap((area) =>
      pageFolders(path.join("src", "app", area))
    );
    assert.equal(folders.length > 0, true);
    const missing = folders.filter((dir) => !existsSync(path.join(dir, "loading.tsx")));
    assert.deepEqual(missing, [], "run: node scripts/add-loading-files.mjs");
  });

  // Screens are built from the shared components (src/components) and theme
  // tokens, so the app can be restyled in one place: a screen file sets no
  // class names of its own.
  it("keeps styling out of the screens built from Phase 14 on", () => {
    const styled = tsxFiles(path.join("src", "app")).filter(
      (file) => !STYLED_BEFORE_PHASE_14.has(file) && /className|style=/.test(readFileSync(file, "utf8"))
    );
    assert.deepEqual(
      styled,
      [],
      "use or add a shared component in src/components/shared instead of class names in a screen"
    );
  });

  // Performance budget: the background is mounted once, in the root layout;
  // three.js stays out of the app (see the three.js test below).
  // The Groq key is read in src/lib/ai/groq.ts: only server code may reach it,
  // and no client component imports the AI service at all.
  it("keeps the Groq client and the AI service out of client code", () => {
    const sources = sourceFiles("src");
    const read = (file: string) => readFileSync(file, "utf8");
    const importers = sources.filter((file) => /from\s+["']@\/lib\/ai\/groq["']/.test(read(file))).sort();
    assert.deepEqual(importers, ["src/lib/ai/index.ts", "src/server/ai-tutor.ts"]);
    const clientFiles = sources.filter((file) => /^\s*["']use client["']/.test(read(file)));
    const leaking = clientFiles.filter((file) =>
      /from\s+["'](@\/lib\/ai(\/groq|\/index)?|@\/server\/[^"']+|@\/lib\/db)["']/.test(read(file))
    );
    assert.deepEqual(leaking, []);
    assert.equal(sources.filter((file) => read(file).includes("GROQ_API_KEY")).sort().join(), "src/lib/ai/groq.ts,src/lib/ai/index.ts");
  });

  // 3D pass (user's decision, 2026-11-16): three.js is back for the landing
  // page and sign-in only. It may be imported by the scene's own file and by
  // nothing else; the scene is reached through one dynamic import in the
  // background component (a chunk of its own, fetched when the scene is first
  // shown), never through a static import, and never from a page or layout.
  // npm run perf checks live that no in-app page loads it.
  it("keeps three.js inside the 3D scene of the public pages, out of the app", () => {
    const sources = sourceFiles("src");
    const importing = (module: string) => {
      const pattern = new RegExp(String.raw`(from\s+|import\s*\(?\s*)["'](` + module + String.raw`)["']`);
      return sources.filter((file) => pattern.test(readFileSync(file, "utf8"))).sort();
    };
    const scene = "src/components/backdrop/scene3d/campus-scene.tsx";
    const backdrop = "src/components/backdrop/campus-backdrop.tsx";
    assert.deepEqual(importing("three(/[^\"']*)?|@react-three/[^\"']+"), [scene]);
    assert.deepEqual(importing("[^\"']*scene3d/[^\"']*"), [backdrop]);
    const backdropSource = readFileSync(backdrop, "utf8");
    assert.match(backdropSource, /dynamic\(\(\) => import\("\.\/scene3d\/campus-scene"\), \{ ssr: false \}\)/);
    assert.doesNotMatch(backdropSource, /from\s+["'][^"']*scene3d/);
    // The scene may only be shown on the landing page and sign-in.
    assert.match(backdropSource, /if \(scene && variant !== "app"\)/);
    assert.match(backdropSource, /useState<"wait" \| "3d" \| "2d">\(isPublic \? "wait" : "2d"\)/);
    assert.deepEqual(importing("[^\"']*/snow-scene"), []);
    assert.deepEqual(importing("[^\"']*/campus-backdrop"), ["src/app/layout.tsx"]);
  });
});
