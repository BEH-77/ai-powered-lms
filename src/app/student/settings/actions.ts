"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/authz";
import { db } from "@/lib/db";

/** FR-033: a student turns the 48-hour assessment reminders on or off. */
export async function setReminders(formData: FormData) {
  const user = await requireRole("STUDENT");
  const optIn = formData.get("optIn") === "on";
  await db.user.update({ where: { id: user.id }, data: { remindersOptIn: optIn } });
  redirect(
    `/student/settings?notice=${encodeURIComponent(
      optIn ? "48-hour alerts are on." : "48-hour alerts are off."
    )}`
  );
}

/** Hides one reminder. Only the owner's own notification can be changed (NFR-07). */
export async function dismissReminder(formData: FormData) {
  const user = await requireRole("STUDENT");
  const id = String(formData.get("id") ?? "");
  await db.notification.updateMany({
    where: { id, userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  refresh();
}
