import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import type { Role } from "@/lib/roles";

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
