import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { type Role } from "@/lib/roles";
import { findProfile } from "@/server/repositories/identity";
import { enrollmentIn, teachesCourse } from "@/server/access";
import { validId } from "@/lib/lms";

export const getCurrentUser = cache(async () => {
  await connection();
  const session = await auth();
  const id = validId(session?.user?.id);
  if (id === null) return null;
  const profile = await findProfile(id);
  return profile?.active ? profile : null;
});

export async function requireRole(role: Role) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in?error=session");
  if (user.role !== role) redirect("/sign-in?error=session");
  return user;
}

export async function requireEnrollment(courseId: number) {
  const user = await requireRole("STUDENT");
  const enrollment = await enrollmentIn(user.id, courseId);
  if (!enrollment) notFound();
  return { user, enrollment };
}

export async function requireCourseInstructor(courseId: number) {
  const user = await requireRole("INSTRUCTOR");
  if (!(await teachesCourse(user.id, courseId))) notFound();
  return user;
}
