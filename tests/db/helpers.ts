// Helpers for tests that use the local database (npm run test:db).
// These tests need the seeded demo data. Anything they create uses the
// marker below and is deleted again when the test file finishes.

import { db } from "@/lib/db";

export const TEST_EMAIL_DOMAIN = "@zz-test.schola.test";
export const TEST_COURSE_PREFIX = "ZZT";

export async function demoUser(email: string) {
  return db.user.findUniqueOrThrow({ where: { email } });
}

export async function demoCourse(code: string) {
  return db.course.findUniqueOrThrow({ where: { code }, include: { sections: true } });
}

/** Removes everything the database tests created. Demo data is untouched. */
export async function cleanUpTestData() {
  await db.course.deleteMany({ where: { code: { startsWith: TEST_COURSE_PREFIX } } });
  await db.user.deleteMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });
}

export async function disconnect() {
  await db.$disconnect();
}

export const AMINE = "amine.tazi@schola.test";
export const SARA = "sara.idrissi@schola.test";
export const LEILA = "leila.benali@schola.test";
export const HASSAN = "hassan.mernissi@schola.test";
