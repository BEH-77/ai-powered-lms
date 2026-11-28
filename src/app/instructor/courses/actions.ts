"use server";
import { requireRole } from "@/lib/authz";
import { saveAndRedirect } from "@/server/actions";
import { createOffering, editOffering, manageAssistant, manageEnrollment, manageModule, manageResource } from "@/server/courses";

export async function createCourseAction(form: FormData) {
  const user = await requireRole("INSTRUCTOR");
  await saveAndRedirect("/instructor/courses", "Course offering created.", async () => {
    return `/instructor/courses/${await createOffering(user.id, form)}`;
  });
}

export async function courseAction(course: number, operation: "offering" | "enrollment" | "assistant" | "module" | "resource", form: FormData) {
  const user = await requireRole("INSTRUCTOR");
  const commands = {
    offering: { service: editOffering, tab: "", notice: "Offering saved." },
    enrollment: { service: manageEnrollment, tab: "", notice: "Enrollment saved." },
    assistant: { service: manageAssistant, tab: "/assistant", notice: "Teaching assistant saved." },
    module: { service: manageModule, tab: "/materials", notice: "Module saved." },
    resource: { service: manageResource, tab: "/materials", notice: "Resource saved." },
  } as const;
  const command = commands[operation];
  await saveAndRedirect(`/instructor/courses/${course}${command.tab}`, command.notice, async () => {
    await command.service(user.id, course, form);
  });
}
