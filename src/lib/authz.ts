import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import type { Role } from "@/lib/roles";
import { enrollmentIn, teachesCourse } from "@/server/access";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

/**
 * The signed-in user, read fresh from the database (null when signed out).
 * Wrapped in React `cache` so several components in one request share a
 * single lookup.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Reading the session is per-request work (Auth.js also creates a random
  // token while doing it), so it must never be part of a prerendered shell.
  await connection();
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  return db.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, role: true },
  });
});

/**
 * Server-side guard for a role's pages. The proxy already filters by the role
 * in the session cookie; this checks the database too, so a deleted user or a
 * changed role cannot keep using an old cookie.
 */
export async function requireRole(role: Role): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in?error=session");
  if (user.role !== role) redirect("/sign-in?error=session");
  return user;
}

/**
 * A student may only open courses they are enrolled in (NFR-07). Anything
 * else looks exactly like a page that does not exist.
 */
export async function requireEnrollment(courseId: string) {
  const user = await requireRole("STUDENT");
  const enrollment = await enrollmentIn(user.id, courseId);
  if (!enrollment) notFound();
  return { user, enrollment };
}

/** An instructor may only open courses they are assigned to (NFR-08). */
export async function requireCourseInstructor(courseId: string): Promise<CurrentUser> {
  const user = await requireRole("INSTRUCTOR");
  if (!(await teachesCourse(user.id, courseId))) notFound();
  return user;
}
