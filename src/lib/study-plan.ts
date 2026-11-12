import { ratingFor } from "@/lib/rating";

// The study plan on the course overview (WF-03, FR-030): which concepts to
// work on first. The order comes from three things only — how weak the
// student is on the concept, whether the instructor emphasizes it, and how
// soon it is assessed. Pure functions, so the ranking can be explained and tested.

/** An assessment further away than this adds no urgency. */
export const URGENT_WITHIN_DAYS = 14;
export const EMPHASIS_POINTS = 15;
export const MAX_URGENCY_POINTS = 30;
/** Concepts in one plan. */
export const PLAN_CONCEPTS = 3;

export type PlanConcept = {
  id: string;
  name: string;
  /** Current mastery 0–100, or null when not rated yet. */
  mastery: number | null;
  emphasized: boolean;
  /** Calendar days until the next assessment that covers the concept, if any. */
  daysToAssessment: number | null;
};

export type RankedConcept = PlanConcept & {
  priority: number;
  /** Why the concept is on the list, in the student's words. */
  reasons: string[];
};

function urgencyPoints(days: number | null): number {
  if (days === null || days < 0 || days > URGENT_WITHIN_DAYS) return 0;
  return Math.round((MAX_URGENCY_POINTS * (URGENT_WITHIN_DAYS - days)) / URGENT_WITHIN_DAYS);
}

/**
 * Priority = weakness (100 − mastery; 50 when not rated yet)
 *          + 15 when the instructor emphasizes the concept
 *          + up to 30 for an assessment in the next 14 days (30 = today).
 */
export function priorityOf(concept: PlanConcept): number {
  const weakness = concept.mastery === null ? 50 : 100 - concept.mastery;
  return (
    weakness + (concept.emphasized ? EMPHASIS_POINTS : 0) + urgencyPoints(concept.daysToAssessment)
  );
}

function reasonsFor(concept: PlanConcept): string[] {
  const reasons: string[] = [];
  if (concept.mastery === null) reasons.push("not rated yet");
  else reasons.push(ratingFor(concept.mastery) === "WEAK" ? "Weak" : "Okay");
  if (concept.emphasized) reasons.push("emphasized by your instructor");
  const days = concept.daysToAssessment;
  if (days !== null && days >= 0 && days <= URGENT_WITHIN_DAYS) {
    reasons.push(
      days === 0 ? "assessed today" : days === 1 ? "assessed tomorrow" : `assessed in ${days} days`
    );
  }
  return reasons;
}

/** Concepts to study, most important first. Strong concepts need no study time. */
export function rankConcepts(concepts: PlanConcept[]): RankedConcept[] {
  return concepts
    .filter((c) => c.mastery === null || ratingFor(c.mastery) !== "STRONG")
    .map((c) => ({ ...c, priority: priorityOf(c), reasons: reasonsFor(c) }))
    .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name));
}

export type PlanSource = { materialId: string; label: string; page: number };

export type PlanStep =
  | { kind: "PRACTICE"; concept: RankedConcept; minutes: number }
  | { kind: "REVIEW"; concept: RankedConcept; source: PlanSource; minutes: number }
  | { kind: "RECHECK"; conceptIds: string[] };

/**
 * The plan: practise the top concepts (20 minutes for a Weak one, 15
 * otherwise), re-read the source of the most important one, and finish by
 * checking the understanding of everything on the plan again.
 */
export function buildStudyPlan(
  concepts: PlanConcept[],
  sources: Map<string, PlanSource>
): PlanStep[] {
  const top = rankConcepts(concepts).slice(0, PLAN_CONCEPTS);
  const steps: PlanStep[] = [];
  top.forEach((concept, index) => {
    const weak = concept.mastery !== null && ratingFor(concept.mastery) === "WEAK";
    steps.push({ kind: "PRACTICE", concept, minutes: weak ? 20 : 15 });
    const source = sources.get(concept.id);
    if (index === 0 && source) steps.push({ kind: "REVIEW", concept, source, minutes: 15 });
  });
  if (top.length > 0) steps.push({ kind: "RECHECK", conceptIds: top.map((c) => c.id) });
  return steps;
}
