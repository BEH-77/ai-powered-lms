import { requireRole } from "@/lib/authz";
import type { Role } from "@/lib/roles";
import { DetailList } from "./layout";
import { Card, PageHeader, Pill } from "./ui";

export async function ProfilePage({ role }: { role: Role }) {
  const profile = await requireRole(role);
  return <>
    <PageHeader title="Settings" subtitle="Your university profile and Schola account" />
    <Card title="Profile" action={<Pill tone="green">Active</Pill>}>
      <DetailList items={[
        { label: "Name", value: profile.name },
        { label: "AUI sign-in", value: `${profile.username}@aui.ma` },
        { label: "Contact email", value: profile.email },
        ...(role === "STUDENT" ? [
          { label: "Student number", value: profile.student_number },
          { label: "Major", value: profile.major ?? "—" },
        ] : [
          { label: "Department", value: profile.department },
          { label: "Speciality", value: profile.speciality ?? "—" },
        ]),
      ]} />
    </Card>
  </>;
}
