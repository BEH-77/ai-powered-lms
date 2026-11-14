import type { Metadata } from "next";
import { StudentCourseCard } from "@/components/shared/course-card";
import { EmptyState, PageHeader } from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { getStudentCourses } from "@/server/student-courses";

export const metadata: Metadata = { title: "My courses · Schola" };

// List of the student's enrolled courses (FR-003).
export default async function StudentCoursesPage() {
  const user = await requireRole("STUDENT");
  const { courses } = await getStudentCourses(user.id, new Date());

  return (
    <>
      <PageHeader title="My courses" subtitle="Your enrolled courses this term" />
      {courses.length === 0 ? (
        <EmptyState title="You are not enrolled in a course yet">
          Your instructor adds you to a course section.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {courses.map((course) => (
            <StudentCourseCard key={course.sectionId} course={course} />
          ))}
        </div>
      )}
    </>
  );
}
