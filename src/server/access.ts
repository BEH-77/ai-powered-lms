import { findEnrollment, ownedCourse } from "./repositories/courses";

export const enrollmentIn = findEnrollment;

export async function teachesCourse(instructorId: number, courseId: number) {
  return (await ownedCourse(instructorId, courseId)) !== null;
}
