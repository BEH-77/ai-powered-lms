"use server";

import { redirect } from "next/navigation";
import { MAX_THRESHOLD, MIN_THRESHOLD, normalizeThreshold } from "@/lib/alerts";
import { requireRole } from "@/lib/authz";
import { db } from "@/lib/db";

/** FR-039: change the weak-concept alert threshold of one section. */
export async function setAlertThreshold(formData: FormData) {
  const user = await requireRole("INSTRUCTOR");
  const sectionId = String(formData.get("sectionId") ?? "");
  const threshold = normalizeThreshold(formData.get("threshold"));
  if (threshold === null) {
    redirect(
      `/instructor/settings?error=${encodeURIComponent(
        `Enter a whole number between ${MIN_THRESHOLD} and ${MAX_THRESHOLD}.`
      )}`
    );
  }
  // The filter on `instructors` makes this a no-op for sections of courses
  // the instructor does not teach (NFR-08).
  const result = await db.section.updateMany({
    where: { id: sectionId, course: { instructors: { some: { userId: user.id } } } },
    data: { weakAlertThreshold: threshold },
  });
  if (result.count === 0) {
    redirect(`/instructor/settings?error=${encodeURIComponent("Section not found.")}`);
  }
  redirect(
    `/instructor/settings?notice=${encodeURIComponent(`Alert threshold saved: ${threshold}%.`)}`
  );
}
