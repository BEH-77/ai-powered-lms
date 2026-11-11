// Shared pieces for the seed scripts.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { slug } from "../../src/lib/hash";

export const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

export const TERM = "Fall 2026";
export const NOW = new Date();
const DAY_MS = 86_400_000;

/** A fixed id for a seeded row, so re-running the seed updates instead of duplicating. */
export function sid(...parts: string[]): string {
  return ["seed", ...parts.map(slug)].join("-");
}

/** A moment `days` days from now (negative = past), at the given UTC hour. */
export function dayAt(days: number, hourUtc = 9): Date {
  const date = new Date(NOW.getTime() + days * DAY_MS);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date;
}

export function emailKey(email: string): string {
  return email.split("@")[0];
}
