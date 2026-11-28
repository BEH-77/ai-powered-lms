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

  it("keeps the AI key and PostgreSQL access out of client code", () => {
    const sources = sourceFiles("src");
    const read = (file: string) => readFileSync(file, "utf8");
    const clientFiles = sources.filter((file) => /^\s*["']use client["']/.test(read(file)));
    const leaking = clientFiles.filter((file) =>
      /from\s+["'](@\/server\/[^"']+|@\/lib\/db|pg)["']/.test(read(file))
    );
    assert.deepEqual(leaking, []);
    assert.deepEqual(sources.filter((file) => read(file).includes("GROQ_API_KEY")), ["src/server/learning-ai.ts"]);
  });

  it("keeps the interactive workspace free of continuous canvas effects and route view-transition wrappers", () => {
    const sources = sourceFiles("src");
    const expensiveImports = sources.filter((file) => /from\s+["'](?:three|@react-three|[^"']*campus-backdrop)/.test(readFileSync(file, "utf8")));
    assert.deepEqual(expensiveImports, []);
    for (const file of ["src/app/template.tsx", "src/app/student/template.tsx", "src/app/instructor/template.tsx"]) {
      assert.equal(existsSync(file), false, file);
    }
  });
});
