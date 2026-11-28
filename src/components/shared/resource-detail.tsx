import { notFound } from "next/navigation";
import { requireRole } from "@/lib/authz";
import { safeWebUrl } from "@/lib/lms";
import type { Role } from "@/lib/roles";
import { routeId } from "@/server/actions";
import { findResource, listModules } from "@/server/repositories/courses";
import { DetailList, ExternalLink, Stack, Text } from "./layout";
import { Card, PageHeader } from "./ui";

export async function ResourceDetail({ role, params }: {
  role: Role; params: Promise<{ courseId: string; resourceId: string }>;
}) {
  const { id } = await requireRole(role);
  const route = await params;
  const course = routeId(route.courseId);
  const resource = await findResource(routeId(route.resourceId), id);
  if (!resource || resource.course_id !== course) notFound();
  const modules = await listModules(course);
  const url = safeWebUrl(resource.content);
  const back = role === "STUDENT" ? `/student/courses/${course}` : `/instructor/courses/${course}/materials`;
  return <>
    <PageHeader title={resource.title} subtitle={resource.description ?? undefined} back={{ href: back, label: "Course resources" }} />
    <Card title="Resource details"><Stack>
      <DetailList items={[
        { label: "Type", value: resource.type },
        { label: "Added on", value: resource.upload_date },
        { label: "Module", value: modules.find((module) => module.module_id === resource.module_id)?.title ?? "Course-wide" },
      ]} />
      {url ? <ExternalLink href={url}>Open resource</ExternalLink> : <Text preserve>{resource.content}</Text>}
    </Stack></Card>
  </>;
}
