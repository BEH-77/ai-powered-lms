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
import { encode } from "next-auth/jwt";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { buildChecks, type Check, type SmokeContext } from "./smoke-routes";

const BASE = process.env.SMOKE_URL ?? "http://localhost:3000";
const COOKIE = "authjs.session-token";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function sessionCookie(email: string): Promise<string> {
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const token = await encode({
    secret: process.env.AUTH_SECRET!,
    salt: COOKIE,
    token: { sub: user.id, id: user.id, role: user.role, name: user.name, email: user.email },
  });
  return `${COOKIE}=${token}`;
}

async function run(check: Check, cookies: Record<string, string>): Promise<string | null> {
  const headers: Record<string, string> = {};
  if (check.as !== "anonymous") headers.cookie = cookies[check.as];
  const response = await fetch(BASE + check.path, { headers, redirect: "manual" });
  // React separates adjacent text pieces with empty HTML comments; drop them
  // so "5 / 8 weak" can be matched as one string.
  const body = (await response.text()).replace(/<!-- -->/g, "").replace(/&amp;/g, "&");

  if (check.expect === "ok") {
    if (response.status !== 200) return `expected 200, got ${response.status}`;
    if (check.contains && !body.includes(check.contains)) {
      return `page does not contain "${check.contains}"`;
    }
    for (const forbidden of check.absent ?? []) {
      if (body.includes(forbidden)) return `page must not contain "${forbidden}"`;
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
  console.log(`\n${checks.length - failed} of ${checks.length} checks passed against ${BASE}.`);
  if (failed > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
