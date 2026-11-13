// Smoke test: asks a running Schola server for every page as each demo
// role and checks the response. It needs a server (npm run dev or
// npm run start) and the seeded demo data.
//
//   npm run smoke                 → http://localhost:3000
//   SMOKE_URL=http://localhost:3100 npm run smoke
//
// It signs in by creating the same session cookie Auth.js would create,
// using AUTH_SECRET from the environment. The secret is never printed.

import "dotenv/config";
import { readdirSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { auditHtml, resolveStreamedSegments } from "./a11y-audit";
import { sessionCookie as cookieFor } from "./session-cookie";
import { buildChecks, type Check, type SmokeContext } from "./smoke-routes";

const BASE = process.env.SMOKE_URL ?? "http://localhost:3000";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const sessionCookie = (email: string) => cookieFor(db, email);

/** Pages already audited for accessibility, by path (NFR-14). */
const audited = new Set<string>();

/**
 * The HTML of one page of a book (data-page-id="<id>"), up to the next page;
 * null when the page is not there.
 */
function bookPage(html: string, id: string): string | null {
  const page = resolveStreamedSegments(html);
  const start = page.indexOf(`data-page-id="${id}"`);
  if (start < 0) return null;
  const next = page.indexOf("data-page-id=", start + 1);
  return page.slice(start, next < 0 ? undefined : next);
}

async function run(check: Check, cookies: Record<string, string>): Promise<string | null> {
  const headers: Record<string, string> = {};
  if (check.as !== "anonymous") headers.cookie = cookies[check.as];
  const response = await fetch(BASE + check.path, { headers, redirect: "manual" });
  const raw = await response.text();
  // React separates adjacent text pieces with empty HTML comments; drop them
  // so "5 / 8 weak" can be matched as one string.
  const body = raw.replace(/<!-- -->/g, "").replace(/&amp;/g, "&");

  if (check.expect === "ok") {
    if (response.status !== 200) return `expected 200, got ${response.status}`;
    // NFR-14: every HTML page served is audited once.
    const page = check.path.split("?")[0];
    if ((response.headers.get("content-type") ?? "").includes("text/html") && !audited.has(page)) {
      audited.add(page);
      const problems = auditHtml(raw);
      if (problems.length > 0) return `accessibility: ${problems.join("; ")}`;
    }
    const scope = check.within ? bookPage(body, check.within) : body;
    if (scope === null) return `book page "${check.within}" not found`;
    if (check.contains && !scope.includes(check.contains)) {
      return `page does not contain "${check.contains}"`;
    }
    for (const forbidden of check.absent ?? []) {
      if (scope.includes(forbidden)) return `page must not contain "${forbidden}"`;
    }
    return null;
  }
  if (check.expect === "redirect") {
    if (response.status < 300 || response.status > 399) {
      return `expected a redirect, got ${response.status}`;
    }
    const location = response.headers.get("location") ?? "";
    if (check.to && !location.includes(check.to)) return `redirected to ${location}, not ${check.to}`;
    return null;
  }
  // "denied": the page must not be served. Next streams not-found pages with
  // status 200 once the shell has been sent, so the body is checked as well.
  const denied =
    response.status === 404 ||
    response.status === 403 ||
    (response.status >= 300 && response.status <= 399) ||
    body.includes("NEXT_HTTP_ERROR_FALLBACK;404") ||
    body.includes("This page could not be found");
  if (!denied) return `expected the page to be refused, got ${response.status}`;
  for (const forbidden of check.absent ?? []) {
    if (body.includes(forbidden)) return `refused page still contains "${forbidden}"`;
  }
  return null;
}

const SECURITY_HEADERS: [string, string][] = [
  ["x-content-type-options", "nosniff"],
  ["x-frame-options", "deny"],
  ["referrer-policy", "strict-origin-when-cross-origin"],
];

/** The page and file routes under /student, /instructor and /api/materials, as patterns. */
function protectedRoutes(): { name: string; pattern: RegExp }[] {
  const app = path.join("src", "app");
  const found: string[] = [];
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.name === "page.tsx" || entry.name === "route.ts") {
        found.push(`/${path.relative(app, dir).split(path.sep).join("/")}`);
      }
    }
  };
  for (const area of ["student", "instructor", path.join("api", "materials")]) visit(path.join(app, area));
  return found.map((name) => ({
    name,
    pattern: new RegExp(
      `^${name
        .split("/")
        .map((part) => (/^\[\.\.\./.test(part) ? ".+" : /^\[.+\]$/.test(part) ? "[^/]+" : part))
        .join("/")}$`
    ),
  }));
}

/** `npm run smoke -- /student amine.tazi@schola.test` prints the visible text of one page. */
async function dump(path: string, email: string) {
  const response = await fetch(BASE + path, {
    headers: { cookie: await sessionCookie(email) },
    redirect: "manual",
  });
  const html = await response.text();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<aside[\s\S]*?<\/aside>/g, " ")
    .replace(/<[^>]+>/g, " | ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/(\s*\|\s*)+/g, " | ")
    .replace(/\s+/g, " ");
  console.log(`${response.status} ${path} as ${email}\n${text}`);
}

async function main() {
  if (!process.env.AUTH_SECRET) throw new Error("AUTH_SECRET is not set in the environment.");
  const [path, email] = process.argv.slice(2);
  // The leading slash is optional (Git Bash rewrites arguments that start with one).
  if (path) return dump(`/${path.replace(/^\/+/, "")}`, email ?? "amine.tazi@schola.test");
  const context: SmokeContext = { db };
  const checks = await buildChecks(context);
  const emails = [...new Set(checks.flatMap((c) => (c.as === "anonymous" ? [] : [c.as])))];
  const cookies: Record<string, string> = {};
  for (const email of emails) cookies[email] = await sessionCookie(email);

  let failed = 0;
  // NFR-07 / NFR-08: every protected page and file route has at least one
  // check that someone without access is refused, so no new route is missed.
  for (const route of protectedRoutes()) {
    const tested = checks.some((c) => c.expect !== "ok" && route.pattern.test(c.path.split("?")[0]));
    if (!tested) {
      failed += 1;
      console.log(`FAIL  ${route.name}  no check that a user without access is refused`);
    }
  }
  // NFR-09 / NFR-10: security headers on every response.
  const signIn = await fetch(`${BASE}/sign-in`, { redirect: "manual" });
  for (const [name, expected] of SECURITY_HEADERS) {
    const value = signIn.headers.get(name) ?? "";
    if (!value.toLowerCase().includes(expected)) {
      failed += 1;
      console.log(`FAIL  /sign-in  header ${name} is "${value}", expected "${expected}"`);
    }
  }

  for (const check of checks) {
    let problem: string | null;
    try {
      problem = await run(check, cookies);
    } catch (error) {
      problem = `request failed: ${(error as Error).message}`;
    }
    const who = check.as === "anonymous" ? "signed out" : check.as.split("@")[0];
    if (problem) {
      failed += 1;
      console.log(`FAIL  ${check.path}  [${who}]  ${check.label} — ${problem}`);
    } else {
      console.log(`ok    ${check.path}  [${who}]  ${check.label}`);
    }
  }
  const total = checks.length + protectedRoutes().length + SECURITY_HEADERS.length;
  console.log(
    `\n${total - failed} of ${total} checks passed against ${BASE} ` +
      `(${checks.length} page checks, ${audited.size} pages audited for accessibility).`
  );
  if (failed > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
