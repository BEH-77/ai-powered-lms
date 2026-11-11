import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const metadata: Metadata = { title: "Dashboard · Schola" };

// WF-08 · Instructor home — content arrives in #4.
export default function InstructorHome() {
  return (
    <PagePlaceholder
      subtitle="Courses, sections and tasks"
      comingIn="Your courses, sections, alerts and review queue will appear here (#4)."
    />
  );
}
