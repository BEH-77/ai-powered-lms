import type { Metadata } from "next";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  BUTTON_SIZE,
  Card,
  EmphasisStar,
  EmptyState,
  Field,
  Flash,
  Meter,
  PageHeader,
  Pill,
  RatingBadge,
  RowLink,
  inputClass,
  param,
  type PillTone,
} from "@/components/shared/ui";
import { buttonVariants } from "@/components/ui/button";
import {
  ASSIGNED_STATUS_LABEL,
  MAX_FEEDBACK_NOTE,
  type AssignedStatus,
} from "@/lib/assigned-practice";
import { requireRole } from "@/lib/authz";
import { dateTime, shortDate } from "@/lib/dates";
import { ratingFor } from "@/lib/rating";
import { cn } from "@/lib/utils";
import { assignableConcepts, listAssigned } from "@/server/assigned-practice";
import { getInstructorCourses } from "@/server/instructor-courses";
import { getRoster, getStudentProfile } from "@/server/student-profiles";
import { assignPracticeAction, withdrawAssignedAction } from "./actions";

export const metadata: Metadata = { title: "Students · Schola" };

const STATUS_TONE: Record<AssignedStatus, PillTone> = {
  NOTE: "neutral",
  TODO: "amber",
  STARTED: "blue",
  DONE: "green",
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// WF-12 · Individual student profile (FR-040, FR-041, FR-059 · NFR-08).
export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole("INSTRUCTOR");
  const query = await searchParams;
  const courses = await getInstructorCourses(user.id);
  // Only the instructor's own courses can be chosen (FR-040, NFR-08).
  const course = courses.find((c) => c.id === param(query.course)) ?? courses[0];

  if (!course) {
    return (
      <>
        <PageHeader title="Student learning profile" subtitle="Private view for authorized instructors" />
        <Card>
          <EmptyState title="No courses yet">Create a course to see its students.</EmptyState>
        </Card>
      </>
    );
  }

  const section = course.sections.find((s) => s.id === param(query.section));
  const studentId = param(query.student);
  const [roster, profile, concepts] = await Promise.all([
    getRoster(course.id, section?.id),
    // A student of another course is simply not found through this one.
    studentId ? getStudentProfile(course.id, studentId) : null,
    assignableConcepts(course.id),
  ]);
  const assigned = await listAssigned(
    course.id,
    profile ? { id: profile.student.id, sectionId: profile.section.id } : undefined
  );

  const pageHref = (student?: string) => {
    const params = new URLSearchParams({ course: course.id });
    if (section) params.set("section", section.id);
    if (student) params.set("student", student);
    return `/instructor/students?${params.toString()}`;
  };
  const hiddenFields = (
    <>
      <input type="hidden" name="courseId" value={course.id} />
      <input type="hidden" name="section" value={section?.id ?? ""} />
      <input type="hidden" name="student" value={profile?.student.id ?? ""} />
    </>
  );

  // The form starts on the concept asked for (e.g. from a class insight),
  // otherwise on the selected student's weakest concept.
  const weakest = profile?.concepts.find(
    (c) => c.mastery !== null && ratingFor(c.mastery) === "WEAK"
  );
  const asked = concepts.find((c) => c.id === param(query.concept));
  const defaultConcept = asked?.id ?? weakest?.id ?? "";
  const sectionTargets = course.sections.filter((s) => s.studentIds.length > 0);
  const defaultSection = section ?? sectionTargets.find((s) => s.id === profile?.section.id);
  const defaultTarget =
    profile && !asked
      ? `student:${profile.student.id}`
      : `section:${(defaultSection ?? sectionTargets[0])?.id ?? ""}`;
  const canAssign = profile !== null || sectionTargets.length > 0;

  return (
    <>
      <PageHeader title="Student learning profile" subtitle="Private view for authorized instructors" />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <form
        method="get"
        className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border glass-shell px-5 py-4 text-sidebar-foreground shadow-card"
      >
        <Field label="Course" htmlFor="course" className="min-w-52">
          <select id="course" name="course" defaultValue={course.id} className={inputClass}>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Section" htmlFor="section" className="min-w-40">
          <select id="section" name="section" defaultValue={section?.id ?? ""} className={inputClass}>
            <option value="">All sections</option>
            {course.sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({plural(s.studentIds.length, "student")})
              </option>
            ))}
          </select>
        </Field>
        <button type="submit" className={cn(buttonVariants({ variant: "default" }), BUTTON_SIZE)}>
          Apply
        </button>
      </form>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.9fr]">
        <Card title="Class roster">
          <p className="-mt-2 mb-4 text-sm text-muted-foreground">
            {course.code} · {section ? section.name : "all sections"} ·{" "}
            {plural(roster.length, "student")} · most weak concepts first
          </p>
          {roster.length === 0 ? (
            <EmptyState title="No students yet">
              Import a roster on the course page to enroll students.
            </EmptyState>
          ) : (
            <ul className="space-y-2">
              {roster.map((row) => (
                <li key={row.id}>
                  <RowLink href={pageHref(row.id)} active={row.id === profile?.student.id}>
                    <span className="min-w-0">
                      <span className="font-semibold">{row.name}</span>
                      {!section && course.sections.length > 1 && (
                        <span className="text-muted-foreground"> · {row.sectionName}</span>
                      )}
                    </span>
                    <span className={row.weak > 0 ? "font-semibold" : "text-muted-foreground"}>
                      {row.rated === 0 ? "not rated yet" : `${row.weak} weak`}
                    </span>
                  </RowLink>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          {/* FR-040: the concept profile of one student of this course. */}
          {profile ? (
            <Card title={profile.student.name}>
              <p className="-mt-2 mb-4 text-sm text-muted-foreground">
                {profile.section.name} · {profile.student.email} · {profile.counts.weak} weak,{" "}
                {profile.counts.okay} okay, {profile.counts.strong} strong
                {profile.counts.unrated > 0 && `, ${profile.counts.unrated} not rated yet`}
              </p>
              {profile.concepts.length === 0 ? (
                <EmptyState title="No concepts published yet">
                  Publish the concept list of this course first.
                </EmptyState>
              ) : (
                <ul className="space-y-4">
                  {profile.concepts.map((concept) => (
                    <li
                      key={concept.id}
                      className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_2.5rem_6.5rem]"
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 font-semibold">
                          {concept.emphasized && <EmphasisStar />}
                          {concept.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {concept.measuredAt
                            ? `last measured ${shortDate(concept.measuredAt)}`
                            : "no measurement yet"}
                        </span>
                      </span>
                      <Meter
                        className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto"
                        value={concept.mastery}
                        label={`${profile.student.name}’s mastery of ${concept.name}`}
                      />
                      <span className="hidden text-right font-semibold sm:block">
                        {concept.mastery ?? "—"}
                      </span>
                      <span className="justify-self-end sm:justify-self-start">
                        <RatingBadge value={concept.mastery} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : (
            <Card>
              <EmptyState title="Choose a student">
                {studentId
                  ? "That student is not enrolled in this course. Choose a student from the class roster."
                  : "Choose a student from the class roster to see their concept profile and hint history."}
              </EmptyState>
            </Card>
          )}

          {/* FR-041: a concept practice set and a feedback note, to a student or a section. */}
          <Card title="Give feedback / assign practice">
            <div id="assign" className="scroll-mt-24">
              {!canAssign ? (
                <EmptyState title="No students yet">
                  Enroll students before assigning practice.
                </EmptyState>
              ) : (
                <form action={assignPracticeAction} className="grid gap-4 sm:grid-cols-2">
                  {hiddenFields}
                  <Field label="For" htmlFor="target">
                    <select
                      id="target"
                      name="target"
                      defaultValue={defaultTarget}
                      key={defaultTarget}
                      className={inputClass}
                    >
                      {profile && (
                        <option value={`student:${profile.student.id}`}>
                          {profile.student.name} only
                        </option>
                      )}
                      {sectionTargets.map((s) => (
                        <option key={s.id} value={`section:${s.id}`}>
                          Everyone in {s.name} ({plural(s.studentIds.length, "student")})
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Concept to practise" htmlFor="conceptId">
                    <select
                      id="conceptId"
                      name="conceptId"
                      defaultValue={defaultConcept}
                      key={defaultConcept}
                      className={inputClass}
                    >
                      <option value="">No practice: feedback note only</option>
                      {concepts.map((c) => (
                        <option key={c.id} value={c.id} disabled={c.questions === 0}>
                          {c.name} (
                          {c.questions === 0
                            ? "no approved questions yet"
                            : plural(c.questions, "question")}
                          )
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label="Feedback note"
                    htmlFor="note"
                    hint="Optional when you assign practice. The student sees it with your name."
                    className="sm:col-span-2"
                  >
                    <textarea
                      id="note"
                      name="note"
                      rows={3}
                      maxLength={MAX_FEEDBACK_NOTE}
                      placeholder="For example: you add the costs of nested loops instead of multiplying them. Work through these questions before the quiz."
                      className={inputClass}
                    />
                  </Field>
                  <div className="flex justify-end sm:col-span-2">
                    <SubmitButton pendingLabel="Assigning…" className="min-w-44">
                      Assign practice
                    </SubmitButton>
                  </div>
                </form>
              )}

              <h3 className="mt-5 border-t pt-4 text-sm font-semibold">
                {profile ? `Given to ${profile.student.name}` : "Given to whole sections"}
              </h3>
              {assigned.length === 0 ? (
                <p className="mt-1.5 text-sm text-muted-foreground">Nothing yet.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {assigned.map((item) => (
                    <li key={item.id} className="rounded-lg border px-4 py-3 text-sm">
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                        <p className="min-w-0 font-semibold">
                          {item.conceptName ? `Practice: ${item.conceptName}` : "Feedback note"}
                        </p>
                        <span className="flex flex-wrap items-center gap-2">
                          {item.forSection && <Pill tone="neutral">{item.recipient}</Pill>}
                          {item.status && item.status !== "NOTE" && (
                            <Pill tone={STATUS_TONE[item.status]}>
                              {ASSIGNED_STATUS_LABEL[item.status]}
                            </Pill>
                          )}
                        </span>
                      </div>
                      {item.note && (
                        <blockquote className="mt-1.5 border-l-2 border-primary/40 pl-3 whitespace-pre-line">
                          {item.note}
                        </blockquote>
                      )}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-muted-foreground">
                          {shortDate(item.createdAt)}
                          {item.assignedBy && ` · by ${item.assignedBy}`}
                        </p>
                        <form action={withdrawAssignedAction}>
                          {hiddenFields}
                          <input type="hidden" name="assignedId" value={item.id} />
                          <button
                            type="submit"
                            className="text-xs font-semibold text-primary underline-offset-4 hover:underline"
                          >
                            Withdraw
                            <span className="sr-only">
                              {" "}
                              {item.conceptName ? `practice on ${item.conceptName}` : "feedback note"}{" "}
                              of {shortDate(item.createdAt)}
                            </span>
                          </button>
                        </form>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          {/* FR-059: which hints the student asked for, attempt by attempt. */}
          {profile && (
            <Card title="Hint history">
              {profile.hints.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {profile.student.name} has not requested a hint in this course.
                </p>
              ) : (
                <>
                  <p className="-mt-2 mb-4 text-sm text-muted-foreground">
                    {plural(profile.hintCount, "hint")} requested in{" "}
                    {plural(profile.hints.length, "attempt")}. Hints are the ones you approved.
                  </p>
                  <ul className="space-y-3">
                    {profile.hints.map((attempt) => (
                      <li key={attempt.key} className="rounded-lg border px-4 py-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold">
                            {attempt.assignmentTitle
                              ? `Assignment · ${attempt.assignmentTitle}`
                              : `Practice · ${attempt.conceptNames.join(", ")}`}
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              · {dateTime(attempt.startedAt)}
                            </span>
                          </p>
                          <Pill>{plural(attempt.hintCount, "hint")}</Pill>
                        </div>
                        <ul className="mt-2 space-y-2.5">
                          {attempt.questions.map((question, index) => (
                            <li key={question.questionId ?? index}>
                              <p className="text-muted-foreground">
                                Question:{" "}
                                <span className="text-foreground">
                                  {question.prompt || "(question no longer available)"}
                                </span>
                              </p>
                              <ol className="mt-1 space-y-1 border-l-2 border-primary/40 pl-3">
                                {question.hints.map((hint, hintIndex) => (
                                  <li key={hintIndex}>
                                    <span className="font-semibold">Hint {hint.number}</span>
                                    <span className="text-muted-foreground">
                                      {" "}
                                      · {dateTime(hint.at)}:
                                    </span>{" "}
                                    {hint.text}
                                  </li>
                                ))}
                              </ol>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
