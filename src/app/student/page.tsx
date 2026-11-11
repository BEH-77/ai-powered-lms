import type { Metadata } from "next";
import { PagePlaceholder } from "@/components/layout/page-placeholder";

export const metadata: Metadata = { title: "Dashboard · Schola" };

// WF-02 · Student home — content arrives in #3.
export default function StudentHome() {
  return (
    <PagePlaceholder
      subtitle="Here is what is happening in your courses"
      comingIn="Your courses, upcoming assessments and reminders will appear here (#3)."
    />
  );
}
