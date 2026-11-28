import { transaction } from "@/lib/db";
import { choose, dateField, FormError, id, must, numberField, optionalNumber, safeWebUrl, text } from "@/lib/lms";
import * as repo from "./repositories/courses";

export const resourceTypes = ["pdf", "video", "link", "document"] as const;
export const assistantJobs = ["Teaching Assistant", "Grader", "Lab Assistant"] as const;
export const enrollmentStatuses = ["Enrolled", "Withdrawn"] as const;

export async function createOffering(teacher: number, form: FormData) {
  const code = text(form, "code", "Course code", 12).toUpperCase();
  const data = {
    code,
    semester: text(form, "semester", "Semester", 20),
    year: numberField(form, "year", "Year", 1900, 32767),
    section: text(form, "section", "Section", 10),
    capacity: numberField(form, "capacity", "Capacity", 36, 45),
  };
  return transaction(async (client) => {
    if (!(await repo.catalogExists(client, code))) {
      await repo.insertCatalog(client, {
        code,
        title: text(form, "catalogTitle", "Title for the new catalog entry", 100),
        description: text(form, "catalogDescription", "Catalog description", 500, false) || null,
        credits: numberField(form, "credits", "Credits", 3, 4),
      });
    } else if (form.get("catalogTitle")) {
      throw new FormError("That catalog code already exists. Use its existing title and credits.");
    }
    return repo.insertOffering(client, teacher, data);
  });
}

export async function editOffering(teacher: number, course: number, form: FormData) {
  const capacity = numberField(form, "capacity", "Capacity", 36, 45);
  return transaction(async (client) => {
    must(await repo.ownedCourse(teacher, course, client));
    if (capacity < await repo.highestSeat(client, course)) {
      throw new FormError("Move reserved seats above the new capacity before reducing it.");
    }
    await repo.updateOffering(client, course, capacity, form.get("archived") === "1");
  });
}

export async function manageEnrollment(teacher: number, course: number, form: FormData) {
  return transaction(async (client) => {
    const { capacity } = must(await repo.ownedCourse(teacher, course, client));
    const seat = numberField(form, "seat", "Seat", 1, capacity);
    const enrollment = form.get("enrollment") ? id(form.get("enrollment")) : null;
    must(await repo.seatAvailable(client, course, seat, enrollment), "This seat is already reserved.");
    if (enrollment !== null) {
      must(await repo.updateEnrollment(
        client, course, enrollment, seat, choose(form.get("status"), enrollmentStatuses),
        optionalNumber(form, "grade", "Final grade", 0, 100, 2),
      ));
    } else {
      const student = must(await repo.studentByNumber(client, text(form, "student", "Student number", 12)),
        "No active student has that number.");
      await repo.insertEnrollment(client, course, student, seat);
    }
  });
}

export async function manageAssistant(teacher: number, course: number, form: FormData) {
  const start = dateField(form.get("start"));
  const end = form.get("end") ? dateField(form.get("end")) : null;
  if (end && end < start) throw new FormError("End date must be on or after the start date.");
  return transaction(async (client) => {
    must(await repo.ownedCourse(teacher, course, client));
    const student = must(await repo.studentByNumber(client, text(form, "student", "Student number", 12)),
      "No active student has that number.");
    await repo.saveAssistant(client, course, student, choose(form.get("job"), assistantJobs), start, end);
  });
}

export async function manageModule(teacher: number, course: number, form: FormData) {
  return transaction(async (client) => {
    must(await repo.ownedCourse(teacher, course, client));
    must(await repo.saveModule(client, course, form.get("moduleId") ? id(form.get("moduleId")) : null,
      text(form, "title", "Module title", 100)));
  });
}

export async function manageResource(teacher: number, course: number, form: FormData) {
  const moduleId = form.get("moduleId") ? id(form.get("moduleId")) : null;
  const type = choose(form.get("type"), resourceTypes);
  const content = text(form, "content", "Resource URL or content", 1000);
  if (type !== "document" && !safeWebUrl(content)) throw new FormError("Use an http or https resource URL.");
  return transaction(async (client) => {
    must(await repo.ownedCourse(teacher, course, client));
    if (moduleId !== null) must(await repo.moduleInCourse(client, moduleId, course), "Choose a module in this course.");
    must(await repo.saveResource(client, course, form.get("resourceId") ? id(form.get("resourceId")) : null, {
      title: text(form, "title", "Resource title", 100),
      description: text(form, "description", "Description", 500, false) || null,
      type,
      content,
      module_id: moduleId,
    }));
  });
}
