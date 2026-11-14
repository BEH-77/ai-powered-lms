import { AppShell } from "@/components/layout/app-shell";

export default function InstructorLayout({ children }: LayoutProps<"/instructor">) {
  return <AppShell role="INSTRUCTOR">{children}</AppShell>;
}
