// Creates the one-line loading.tsx next to every signed-in page that does
// not have one yet. Run with: node scripts/add-loading-files.mjs
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const CONTENT = 'export { default } from "@/components/layout/page-loading";\n';
let created = 0;

function visit(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  if (entries.some((e) => e.isFile() && e.name === "page.tsx")) {
    const file = path.join(dir, "loading.tsx");
    if (!existsSync(file)) {
      writeFileSync(file, CONTENT);
      created += 1;
      console.log("created", file);
    }
  }
  for (const entry of entries) if (entry.isDirectory()) visit(path.join(dir, entry.name));
}

for (const area of ["student", "instructor"]) visit(path.join("src", "app", area));
console.log(`${created} loading file(s) created.`);
