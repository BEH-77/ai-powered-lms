import type { Metadata } from "next";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Card,
  EmphasisStar,
  EmptyState,
  Flash,
  PageHeader,
  RatingBadge,
  param,
} from "@/components/shared/ui";
import { requireEnrollment } from "@/lib/authz";
import { ratingFor } from "@/lib/rating";
import { MAX_CHECK_CONCEPTS, checkableConcepts } from "@/server/checks";
import { startCheckAction } from "../../../check/actions";

export const metadata: Metadata = { title: "Check your understanding · Schola" };

// WF-04, step 1 · Choose the topics for an understanding check (FR-016).
export default async function StartCheckPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { courseId } = await params;
  const { user, enrollment } = await requireEnrollment(courseId);
  const query = await searchParams;
  const concepts = await checkableConcepts(user.id, courseId);

  // Pre-select the concepts named in the link, otherwise the weak ones.
  const asked = [query.concept].flat().filter((v): v is string => typeof v === "string");
  const available = concepts.filter((c) => c.available);
  const preselected = new Set(
    (asked.length > 0
      ? available.filter((c) => asked.includes(c.id))
      : available.filter((c) => c.mastery !== null && ratingFor(c.mastery) === "WEAK")
    )
      .slice(0, MAX_CHECK_CONCEPTS)
      .map((c) => c.id)
  );

  return (
    <>
      <PageHeader
        title="Check your understanding"
        subtitle={`Explain concepts in your own words · ${enrollment.courseTitle}`}
        back={{ href: `/student/courses/${courseId}`, label: enrollment.courseTitle }}
      />
      <Flash notice={param(query.notice)} error={param(query.error)} />

      <Card title="Choose your topics" className="max-w-3xl">
        {available.length === 0 ? (
          <EmptyState title="No check available yet">
            Your instructor has not approved explanation questions for this course yet.
          </EmptyState>
        ) : (
          <form action={startCheckAction}>
            <input type="hidden" name="courseId" value={courseId} />
            <fieldset>
              <legend className="mb-3 text-sm text-muted-foreground">
                Pick one to {MAX_CHECK_CONCEPTS} topics. You get one question per topic and
                answer it in your own words (up to 300 words).
              </legend>
              <ul className="divide-y border-y">
                {concepts.map((concept) => (
                  <li key={concept.id}>
                    <label className="flex items-center justify-between gap-3 py-3 text-sm">
                      <span className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          name="conceptId"
                          value={concept.id}
                          defaultChecked={preselected.has(concept.id)}
                          disabled={!concept.available}
                          className="size-4 accent-primary"
                        />
                        <span className="flex items-center gap-1.5 font-semibold">
                          {concept.emphasized && <EmphasisStar />}
                          {concept.name}
                        </span>
                        {!concept.available && (
                          <span className="text-muted-foreground">(no question approved yet)</span>
                        )}
                      </span>
                      <RatingBadge value={concept.mastery} />
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
            <div className="mt-5 flex justify-end">
              <SubmitButton pendingLabel="Starting…">Start check</SubmitButton>
            </div>
          </form>
        )}
      </Card>
    </>
  );
}
