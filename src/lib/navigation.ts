import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  LayoutDashboard,
  Settings,
  Target,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/roles";

export type NavItem = { label: string; icon: LucideIcon; href?: string };

// Menus from the wireframes (WF-02 student, WF-08 instructor). Items without
// an href are built in later phases and show as "Soon" until then.
export const NAV: Record<Role, NavItem[]> = {
  STUDENT: [
    { label: "Dashboard", icon: LayoutDashboard, href: "/student" },
    { label: "My Courses", icon: BookOpen, href: "/student/courses" },
    { label: "Assignments", icon: ClipboardList, href: "/student/assignments" },
    { label: "Grades", icon: ClipboardCheck, href: "/student/grades" },
    { label: "Practice", icon: Target, href: "/student/practice" },
    { label: "Progress", icon: TrendingUp, href: "/student/progress" },
    { label: "Settings", icon: Settings, href: "/student/settings" },
  ],
  INSTRUCTOR: [
    { label: "Dashboard", icon: LayoutDashboard, href: "/instructor" },
    { label: "My Courses", icon: BookOpen, href: "/instructor/courses" },
    { label: "Assignments", icon: ClipboardList, href: "/instructor/assignments" },
    { label: "Grade review", icon: ClipboardCheck, href: "/instructor/grading" },
    { label: "Class insights", icon: BarChart3, href: "/instructor/insights" },
    { label: "Students", icon: Users, href: "/instructor/students" },
    { label: "Settings", icon: Settings, href: "/instructor/settings" },
  ],
};
