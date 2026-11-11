import type { Role } from "@/generated/prisma/enums";

export type { Role };

/** Where each role lands after sign-in, and the only area it may open. */
export const ROLE_HOME: Record<Role, "/student" | "/instructor"> = {
  STUDENT: "/student",
  INSTRUCTOR: "/instructor",
};

export const ROLE_LABEL: Record<Role, string> = {
  STUDENT: "Student",
  INSTRUCTOR: "Instructor",
};
