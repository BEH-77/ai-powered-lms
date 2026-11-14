import Link from "next/link";
import { cn } from "@/lib/utils";

// Tabs shown at the top of every instructor course page. Each phase adds
// the tab for the screen it builds.
const TABS = [
  { key: "setup", label: "Setup and roster", path: "" },
  { key: "materials", label: "Materials and concepts", path: "/materials" },
  { key: "questions", label: "Question review", path: "/questions" },
  { key: "assessments", label: "Assessments", path: "/assessments" },
  { key: "assistant", label: "Teaching assistant", path: "/assistant" },
] as const;

export type CourseTab = (typeof TABS)[number]["key"];

export function CourseTabs({ courseId, current }: { courseId: string; current: CourseTab }) {
  return (
    <nav aria-label="Course pages" className="mb-6 overflow-x-auto border-b">
      <ul className="flex min-w-max gap-1">
        {TABS.map((tab) => (
          <li key={tab.key}>
            <Link
              href={`/instructor/courses/${courseId}${tab.path}`}
              aria-current={tab.key === current ? "page" : undefined}
              className={cn(
                "-mb-px block border-b-2 px-3 py-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/30",
                tab.key === current
                  ? "border-primary font-semibold text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
