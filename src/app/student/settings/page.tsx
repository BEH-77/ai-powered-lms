import type { Metadata } from "next";
import { AppearanceOptions } from "@/components/layout/theme-controls";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Flash, PageHeader } from "@/components/shared/ui";
import { requireRole } from "@/lib/authz";
import { db } from "@/lib/db";
import { setReminders } from "./actions";

export const metadata: Metadata = { title: "Settings · Schola" };

// Student settings: reminder opt-in (FR-033).
export default async function StudentSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const user = await requireRole("STUDENT");
  const { notice, error } = await searchParams;
  const settings = await db.user.findUnique({
    where: { id: user.id },
    select: { remindersOptIn: true },
  });

  return (
    <>
      <PageHeader title="Settings" subtitle="Your account, appearance and reminders" />
      <Flash notice={notice} error={error} />

      <div className="grid max-w-3xl gap-4">
        <Card title="Account">
          <dl className="grid gap-2 text-sm sm:grid-cols-[8rem_1fr]">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="font-medium">{user.name}</dd>
            <dt className="text-muted-foreground">University email</dt>
            <dd className="font-medium">{user.email}</dd>
            <dt className="text-muted-foreground">Role</dt>
            <dd className="font-medium">Student</dd>
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            Your name and role come from the university account records.
          </p>
        </Card>

        <Card title="Appearance">
          <AppearanceOptions />
        </Card>

        <Card title="Assessment reminders">
          <form action={setReminders} className="space-y-4">
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                name="optIn"
                defaultChecked={settings?.remindersOptIn ?? false}
                className="mt-0.5 size-4 accent-primary"
              />
              <span>
                <span className="font-semibold">Remind me 48 hours before each assessment</span>
                <span className="block text-muted-foreground">
                  Reminders appear on your dashboard and show how many of your weak concepts
                  the assessment covers.
                </span>
              </span>
            </label>
            <SubmitButton>Save</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}
