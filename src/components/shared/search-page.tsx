import { requireRole } from "@/lib/authz";
import { ROLE_HOME, type Role } from "@/lib/roles";
import { searchSchola } from "@/server/repositories/search";
import { Button } from "@/components/ui/button";
import { Input, type PageQuery } from "./lms";
import { Inline, RowText, Stack, Text } from "./layout";
import { Card, PageHeader, Pill, RowLink, param } from "./ui";

export async function SearchPage({ role, searchParams }: { role: Role; searchParams: PageQuery }) {
  const user = await requireRole(role);
  const term = (param((await searchParams).q) ?? "").trim().slice(0, 100);
  const rows = await searchSchola(user.id, role, term);
  const base = ROLE_HOME[role];
  return <>
    <PageHeader title="Search" subtitle="Find courses, modules, assignments, and resources" />
    <Stack>
      <Card title="Search Schola"><form action={`${base}/search`}><Inline>
        <Input label="Search terms" name="q" defaultValue={term} maxLength={100} required />
        <Button type="submit">Search</Button>
      </Inline></form></Card>
      {term && <Card title="Results">
        {!rows.length && <Text tone="muted">No matching items.</Text>}
        <ul>{rows.map((row) => {
          const course = `${base}/courses/${row.course_id}`;
          const path = row.kind === "Assignment" ? role === "STUDENT" ? `${base}/assignments?open=${row.item_id}` : `${base}/assignments/${row.item_id}`
            : row.kind === "Resource" ? `${course}/materials/${row.item_id}`
            : row.kind === "Module" && role === "INSTRUCTOR" ? `${course}/materials` : course;
          return <li key={`${row.kind}-${row.item_id}`}><RowLink href={path}><RowText title={row.title} detail={`${row.code}${row.detail ? ` · ${row.detail}` : ""}`} /><Pill>{row.kind}</Pill></RowLink></li>;
        })}</ul>
      </Card>}
    </Stack>
  </>;
}
