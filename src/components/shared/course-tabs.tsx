import Link from "next/link";
import { cn } from "@/lib/utils";

// Tabs shown at the top of every instructor course page. Each phase adds
// the tab for the screen it builds.
const TABS = [
  { key: "setup", label: "Setup and roster", path: "" },
  { key: "materials", label: "Modules and resources", path: "/materials" },
  { key: "questions", label: "Question bank", path: "/questions" },
  { key: "assignments", label: "Assignments", path: "/assignments" },
  { key: "insights", label: "Insights", path: "/insights" },
  { key: "assistant", label: "Teaching assistants", path: "/assistant" },
] as const;

export type CourseTab = (typeof TABS)[number]["key"];

export function CourseTabs({ courseId, current }: { courseId: string; current: CourseTab }) {
  return (
    // On the shell glass (like the page header above it), so the tabs never
    // sit directly on the campus photo. The focus ring is inset: the strip
    // scrolls sideways on narrow screens and would clip an outer ring.
    <nav
      aria-label="Course pages"
      className="mb-page overflow-x-auto rounded-xl border glass-shell px-2 text-sidebar-foreground shadow-card"
    >
      <ul className="flex min-w-max gap-1">
        {TABS.map((tab) => (
          <li key={tab.key}>
            <Link
              href={`/instructor/courses/${courseId}${tab.path}`}
              aria-current={tab.key === current ? "page" : undefined}
              className={cn(
                "block rounded-t-md border-b-2 px-3 py-3 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-inset",
                tab.key === current
                  ? "border-sidebar-primary font-semibold text-sidebar-primary"
                  : "border-transparent text-sidebar-muted hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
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
