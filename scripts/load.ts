// Load test for NFR-03: at least 95% of non-AI screen requests answered within
// three seconds with 100 concurrent active users. It needs a running server
// (preferably `next start`) and the seeded demo data. Read-only: it only
// requests pages.
//
// Two runs:
//  1. Reference load (pass / fail): 100 users signed in at the same time, each
//     moving through their screens and reading each one for 5–15 seconds
//     (random, the same every run) before opening the next. Users start within
//     the first 10 seconds. This "think time" is the assumption behind
//     "active user" (decided 2026-11-13).
//  2. Capacity (information only): the same users with no pause at all, which
//     shows how many screens per second one server process can render.
//
//   SMOKE_URL=http://localhost:3300 npm run load
//   LOAD_USERS=100 LOAD_ROUNDS=3 LOAD_THINK_MS=5000-15000 …   (defaults shown)

import "dotenv/config";
import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { sessionCookie } from "./session-cookie";

const BASE = process.env.SMOKE_URL ?? "http://localhost:3000";
const USERS = Number(process.env.LOAD_USERS ?? 100);
const ROUNDS = Number(process.env.LOAD_ROUNDS ?? 3);
const LIMIT_MS = 3000;
const [THINK_MIN, THINK_MAX] = (process.env.LOAD_THINK_MS ?? "5000-15000").split("-").map(Number);
const RAMP_MS = 10_000;

/** A small seeded random generator, so every run waits the same way. */
function random(seed: number): () => number {
  // Mix the seed first: xorshift started from a small number (1, 2, 3 …) gives
  // values near 0 at first, which made every user start in the same instant.
  let state = (Math.imul(seed, 0x9e3779b1) ^ 0x85ebca6b) >>> 0 || 1;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
  for (let i = 0; i < 4; i += 1) next();
  return next;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** LOAD_TRACE=<file.csv> writes every request: run, start (ms from the run's start), duration, screen. */
const TRACE = process.env.LOAD_TRACE;
const trace: string[] = ["run,start_ms,duration_ms,screen"];

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

type VirtualUser = { email: string; cookie: string; pages: string[] };

/** The screens a signed-in user of each role moves between (no AI request among them). */
async function pagesFor(email: string, role: "STUDENT" | "INSTRUCTOR"): Promise<string[]> {
  if (role === "STUDENT") {
    const enrollment = await db.enrollment.findFirstOrThrow({
      where: { user: { email } },
      select: { section: { select: { courseId: true } } },
    });
    return [
      "/student",
      "/student/courses",
      `/student/courses/${enrollment.section.courseId}`,
      "/student/assignments",
      "/student/practice",
      "/student/progress",
    ];
  }
  const course = await db.course.findFirstOrThrow({
    where: { instructors: { some: { user: { email } } } },
    orderBy: { code: "desc" },
    select: { id: true },
  });
  return [
    "/instructor",
    "/instructor/courses",
    `/instructor/courses/${course.id}/materials`,
    `/instructor/insights?course=${course.id}`,
    `/instructor/students?course=${course.id}`,
    "/instructor/grading",
  ];
}

/** A page path with its ids replaced, so the same screen of different courses is counted together. */
function screenOf(page: string): string {
  return page.replace(/=[^&]+/g, "=…").replace(/\/(?=[a-z0-9-]*\d)[a-z0-9-]{12,}/gi, "/[id]");
}

function percentile(values: number[], share: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)];
}

async function main() {
  if (!process.env.AUTH_SECRET) throw new Error("AUTH_SECRET is not set in the environment.");
  const accounts = await db.user.findMany({
    where: { email: { endsWith: "@schola.test" } },
    orderBy: { email: "asc" },
    select: { email: true, role: true },
  });
  const students = accounts.filter((a) => a.role === "STUDENT");
  const instructors = accounts.filter((a) => a.role === "INSTRUCTOR");
  // About one instructor for every four students, as in a running term.
  const users: VirtualUser[] = [];
  for (let i = 0; i < USERS; i += 1) {
    const account = i % 5 === 4 ? instructors[i % instructors.length] : students[i % students.length];
    users.push({
      email: account.email,
      cookie: await sessionCookie(db, account.email),
      pages: await pagesFor(account.email, account.role as "STUDENT" | "INSTRUCTOR"),
    });
  }

  // Warm-up: every page once, not measured; then once more, one at a time, as
  // the time a screen needs on its own.
  const alone = new Map<string, number>();
  for (const pass of [0, 1]) {
    for (const page of new Set(users.flatMap((u) => u.pages))) {
      const owner = users.find((u) => u.pages.includes(page))!;
      const begin = performance.now();
      await fetch(BASE + page, { headers: { cookie: owner.cookie } }).then((r) => r.text());
      if (pass === 1) alone.set(screenOf(page), Math.max(alone.get(screenOf(page)) ?? 0, performance.now() - begin));
    }
  }

  const reference = await measure(users, alone, { think: true, rounds: ROUNDS });
  report(
    `NFR-03 reference load: ${USERS} concurrent users, each reading a screen for ` +
      `${THINK_MIN / 1000}–${THINK_MAX / 1000} s before the next`,
    reference,
    alone
  );
  const passed = reference.within >= 0.95 * reference.timings.length && reference.failures.length === 0;
  console.log(passed ? "  PASS: at least 95% within 3 seconds.\n" : "  FAIL: NFR-03 is not met.\n");

  const capacity = await measure(users, alone, { think: false, rounds: 1 });
  report(`Capacity (information only): the same ${USERS} users with no pause between screens`, capacity, alone);
  if (TRACE) writeFileSync(TRACE, trace.join("\n") + "\n");
  if (!passed) process.exitCode = 1;
}

type Run = {
  timings: number[];
  byScreen: Map<string, number[]>;
  failures: string[];
  within: number;
  seconds: number;
};

/** Every user moves through their screens `rounds` times, at the same time as the others. */
async function measure(
  users: VirtualUser[],
  alone: Map<string, number>,
  { think, rounds }: { think: boolean; rounds: number }
): Promise<Run> {
  const byScreen = new Map<string, number[]>();
  const timings: number[] = [];
  const failures: string[] = [];
  const started = performance.now();
  await Promise.all(
    users.map(async (user, index) => {
      const next = random(index + 1);
      if (think) await sleep(next() * RAMP_MS);
      for (let round = 0; round < rounds; round += 1) {
        // Each user starts at a different screen, so the load is spread.
        for (let step = 0; step < user.pages.length; step += 1) {
          const page = user.pages[(index + step) % user.pages.length];
          const begin = performance.now();
          try {
            const response = await fetch(BASE + page, { headers: { cookie: user.cookie }, redirect: "manual" });
            await response.text();
            if (response.status !== 200) failures.push(`${response.status} ${page} as ${user.email}`);
          } catch (error) {
            failures.push(`${(error as Error).message} ${page}`);
          }
          const ms = performance.now() - begin;
          if (TRACE) trace.push(`${think ? "reference" : "capacity"},${Math.round(begin - started)},${Math.round(ms)},${screenOf(page)}`);
          timings.push(ms);
          byScreen.set(screenOf(page), [...(byScreen.get(screenOf(page)) ?? []), ms]);
          if (think) await sleep(THINK_MIN + next() * (THINK_MAX - THINK_MIN));
        }
      }
    })
  );
  return {
    timings,
    byScreen,
    failures,
    within: timings.filter((ms) => ms <= LIMIT_MS).length,
    seconds: (performance.now() - started) / 1000,
  };
}

function report(title: string, run: Run, alone: Map<string, number>) {
  const { timings } = run;
  console.log(
    `${title}\n` +
      `  ${timings.length} screen requests in ${run.seconds.toFixed(1)} s ` +
      `(${(timings.length / run.seconds).toFixed(1)} per second)\n` +
      `  median ${Math.round(percentile(timings, 0.5))} ms · 95th percentile ${Math.round(percentile(timings, 0.95))} ms · ` +
      `slowest ${Math.round(Math.max(...timings))} ms · ${((run.within / timings.length) * 100).toFixed(1)}% within 3 s`
  );
  console.log("  per screen: alone (one request) · in this run median / 95th percentile");
  for (const [screen, values] of [...run.byScreen].sort((a, b) => percentile(b[1], 0.95) - percentile(a[1], 0.95))) {
    console.log(
      `    ${screen.padEnd(44)} ${String(Math.round(alone.get(screen) ?? 0)).padStart(5)} ms · ` +
        `${String(Math.round(percentile(values, 0.5))).padStart(5)} / ${String(Math.round(percentile(values, 0.95))).padStart(5)} ms`
    );
  }
  for (const failure of run.failures.slice(0, 5)) console.log(`  FAIL ${failure}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
