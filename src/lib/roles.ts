export type Role = "STUDENT" | "INSTRUCTOR";

export const ROLE_HOME: Record<Role, string> = {
  STUDENT: "/student",
  INSTRUCTOR: "/instructor",
};

export const ROLE_LABEL: Record<Role, string> = {
  STUDENT: "Student",
  INSTRUCTOR: "Instructor",
};
