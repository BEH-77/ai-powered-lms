import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";
import { displayTimestamp, points, utcTimestamp } from "@/lib/lms";
import { Field, Pill, Row, RowLink } from "./ui";
import { Select, TextArea, TextInput } from "./form";
import { Inline, RowText, Text } from "./layout";
import type { Course } from "@/server/repositories/courses";
import type { TeacherAssignment, StudentAssignment } from "@/server/repositories/assignments";

export function Input({ label, hint, ...props }: ComponentProps<typeof TextInput> & { label: string; hint?: string }) {
  const key = useId();
  return <Field label={label} htmlFor={key} hint={hint}><TextInput {...props} id={key} /></Field>;
}

export function Area({ label, hint, ...props }: ComponentProps<typeof TextArea> & { label: string; hint?: string }) {
  const key = useId();
  return <Field label={label} htmlFor={key} hint={hint}><TextArea {...props} id={key} /></Field>;
}

export function Picker({ label, ...props }: ComponentProps<typeof Select> & { label: string }) {
  const key = useId();
  return <Field label={label} htmlFor={key}><Select {...props} id={key} /></Field>;
}

export function Choices({ items }: { items: readonly string[] }) {
  return items.map((item) => <option key={item}>{item}</option>);
}

export type PageQuery = Promise<Record<string, string | string[] | undefined>>;

export function Fold({ label, children }: { label: string; children: ReactNode }) {
  return <details className="rounded-lg border bg-background/60 p-4">
    <summary className="cursor-pointer text-sm font-semibold">{label}</summary>
    <div className="pt-4">{children}</div>
  </details>;
}

export function OfferingRows({ courses, area }: { courses: Course[]; area: "student" | "instructor" }) {
  if (!courses.length) return <Text tone="muted">No course offerings to display.</Text>;
  return <ul className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
    {courses.map((course) => <li key={course.course_id} className="min-w-0">
      <Link href={`/${area}/courses/${course.course_id}`} prefetch={false}
        className="group flex h-full flex-col rounded-xl border bg-background p-4 text-sm outline-none transition-colors hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring">
        <span className="flex flex-wrap items-center justify-between gap-2"><Pill>{course.code}</Pill><ArrowRight size={16} className="text-primary" aria-hidden /></span>
        <span className="mt-3 font-heading text-lg font-semibold leading-tight">{course.title}</span>
        <span className="mt-1 text-xs text-muted-foreground">{course.semester} {course.year} · Section {course.section}</span>
        {(course.is_archived !== 0 || area === "instructor") && <span className="mt-3 text-xs font-semibold text-muted-foreground">
          {course.is_archived ? "Archived" : `${course.occupied} of ${course.capacity} seats`}
        </span>}
      </Link>
    </li>)}
  </ul>;
}

type AssignmentRowsProps =
  | { area: "student"; assignments: StudentAssignment[] }
  | { area: "instructor"; assignments: TeacherAssignment[] };

export function AssignmentRows({ assignments, area }: AssignmentRowsProps) {
  if (!assignments.length) return <Text tone="muted">No assignments to display.</Text>;
  const now = utcTimestamp();
  return <ul>{assignments.map((assignment) => {
    const student = "submission_status" in assignment ? assignment : null;
    const status = student?.submission_status === "Graded" ? "Graded"
      : student?.submitted_at ? "Submitted"
      : student && (assignment.is_archived === 1 || (assignment.status === "Published" && assignment.due_at < now))
        ? "Closed"
        : assignment.status;
    const href = area === "student" ? `/student/assignments?open=${assignment.assign_id}`
      : `/instructor/assignments/${assignment.assign_id}`;
    return <li key={assignment.assign_id}>
      <RowLink href={href}>
        <RowText title={assignment.title} detail={`${assignment.code} · ${assignment.type} · ${displayTimestamp(assignment.due_at)}`} />
        <Inline>
          {student?.submission_status === "Graded" && <Pill tone="green">{points(student.final_score)}/{points(assignment.maximum_score)}</Pill>}
          <Pill tone={status === "Published" ? "blue" : "neutral"}>{status}</Pill>
        </Inline>
      </RowLink>
    </li>;
  })}</ul>;
}

export function InfoRow({ title, detail, children }: { title: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  return <Row><RowText title={title} detail={detail} />{children}</Row>;
}
