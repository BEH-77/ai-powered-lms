import { requireCourseInstructor } from "@/lib/authz";
import { routeId } from "@/server/actions";
import { resourceTypes } from "@/server/courses";
import { listModules, listResources, type Module, type Resource } from "@/server/repositories/courses";
import { CourseTabs } from "@/components/shared/course-tabs";
import { Area, Choices, Fold, Input, Picker, type PageQuery } from "@/components/shared/lms";
import { Split, Stack, Text, TextLink } from "@/components/shared/layout";
import { SubmitButton } from "@/components/shared/submit-button";
import { Card, Flash, PageHeader } from "@/components/shared/ui";
import { courseAction } from "../../actions";

export default async function Materials({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: PageQuery }) {
  const course = routeId((await params).courseId);
  await requireCourseInstructor(course);
  const [modules, resources, { notice, error }] = await Promise.all([listModules(course), listResources(course), searchParams]);
  return <>
    <PageHeader title="Modules and resources" subtitle="Organize study material by chapter" />
    <CourseTabs courseId={String(course)} current="materials" />
    <Flash notice={notice} error={error} />
    <Split>
      <Stack>
        {modules.map((module) => <Card key={module.module_id} title={module.title}><Stack gap="sm">
          <Fold label="Rename module">
            <form action={courseAction.bind(null, course, "module")}><Stack gap="sm">
              <input type="hidden" name="moduleId" value={module.module_id} />
              <Input name="title" label="Module title" defaultValue={module.title} maxLength={100} required />
              <SubmitButton pendingLabel="Saving…">Save title</SubmitButton>
            </Stack></form>
          </Fold>
          <ResourceEntries course={course} resources={resources.filter((r) => r.module_id === module.module_id)} modules={modules} />
        </Stack></Card>)}
        <Card title="Unassigned resources"><ResourceEntries course={course} resources={resources.filter((r) => r.module_id === null)} modules={modules} /></Card>
      </Stack>
      <Stack>
        <Card title="Add module">
          <form action={courseAction.bind(null, course, "module")}><Stack gap="sm">
            <Input name="title" label="Module title" maxLength={100} required />
            <SubmitButton pendingLabel="Adding…">Add module</SubmitButton>
          </Stack></form>
        </Card>
        <Card title="Add resource"><ResourceForm course={course} modules={modules} /></Card>
      </Stack>
    </Split>
  </>;
}

function ResourceEntries({ course, resources, modules }: { course: number; resources: Resource[]; modules: Module[] }) {
  return resources.length ? <Stack gap="sm">{resources.map((resource) => <Fold key={resource.resource_id} label={`${resource.title} · ${resource.type}`}>
    <Stack gap="sm">
      <TextLink href={`/instructor/courses/${course}/materials/${resource.resource_id}`}>Resource details</TextLink>
      <ResourceForm course={course} modules={modules} resource={resource} />
    </Stack>
  </Fold>)}</Stack> : <Text tone="muted">No resources here yet.</Text>;
}

function ResourceForm({ course, modules, resource }: { course: number; modules: Module[]; resource?: Resource }) {
  return <form action={courseAction.bind(null, course, "resource")}><Stack gap="sm">
    {resource && <input type="hidden" name="resourceId" value={resource.resource_id} />}
    <Input name="title" label="Resource title" maxLength={100} defaultValue={resource?.title} required />
    <Area name="description" label="Description" maxLength={500} defaultValue={resource?.description ?? ""} />
    <Picker name="type" label="Resource type" defaultValue={resource?.type}><Choices items={resourceTypes} /></Picker>
    <Area name="content" label="Resource URL or document text" maxLength={1000} defaultValue={resource?.content} required />
    <Picker name="moduleId" label="Module" defaultValue={resource?.module_id ?? ""}>
      <option value="">Unassigned</option>
      {modules.map((module) => <option key={module.module_id} value={module.module_id}>{module.title}</option>)}
    </Picker>
    <SubmitButton pendingLabel="Saving…">{resource ? "Save resource" : "Add resource"}</SubmitButton>
  </Stack></form>;
}
