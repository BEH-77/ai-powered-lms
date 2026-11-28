import { assignmentStatuses, assignmentTypes } from "@/server/assignments";
import type { Assignment } from "@/server/repositories/assignments";
import type { Course, Module } from "@/server/repositories/courses";
import { Area, Choices, Input, Picker } from "./lms";
import { Stack } from "./layout";
import { SubmitButton } from "./submit-button";

export function AssignmentEditor({
  action, assignment, modules, courses,
}: {
  action: (form: FormData) => Promise<void>;
  assignment?: Assignment;
  modules?: Module[];
  courses?: Course[];
}) {
  return <form action={action}><Stack gap="sm">
    {courses && <Picker name="course" label="Course offering" required>
      <option value="">Choose an offering</option>
      {courses.map((course) => <option key={course.course_id} value={course.course_id}>{course.code} · {course.title} · {course.semester} {course.year} · {course.section}</option>)}
    </Picker>}
    <Input name="title" label="Title" maxLength={100} defaultValue={assignment?.title} required />
    <Area name="description" label="Instructions" maxLength={500} defaultValue={assignment?.description ?? ""} />
    <Picker name="type" label="Type" defaultValue={assignment?.type}><Choices items={assignmentTypes} /></Picker>
    <Input name="due" label="Due date and time (UTC)" type="datetime-local" step={1}
      defaultValue={assignment?.due_at.slice(0, 19).replace(" ", "T")} required />
    <Input name="max" label="Maximum score" type="number" min={0} max={9999.99} step="0.01" defaultValue={assignment?.maximum_score} required />
    {modules && <Picker name="module" label="Module" defaultValue={assignment?.module_id ?? ""}>
      <option value="">Unassigned</option>
      {modules.map((module) => <option key={module.module_id} value={module.module_id}>{module.title}</option>)}
    </Picker>}
    {assignment
      ? <Picker name="status" label="Status" defaultValue={assignment.status}><Choices items={assignmentStatuses} /></Picker>
      : <input type="hidden" name="status" value="Draft" />}
    <SubmitButton pendingLabel="Saving…">{assignment ? "Save assignment" : "Create draft"}</SubmitButton>
  </Stack></form>;
}
