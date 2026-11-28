import type { PoolClient } from "pg";
import { query } from "@/lib/db";
import { nextId } from "./ids";

export type Course = {
  course_id: number;
  code: string;
  title: string;
  description: string | null;
  credits: number;
  semester: string;
  year: number;
  section: string;
  capacity: number;
  is_archived: number;
  teacher_name: string;
  occupied: number;
};

export type Catalog = Pick<Course, "code" | "title" | "description" | "credits">;
export type Enrollment = {
  enrollment_id: number;
  student_id: number;
  course_id: number;
  enrollment_date: string;
  seat_number: number;
  status: string;
  final_grade: string | null;
};
export type RosterEntry = Enrollment & { name: string; student_number: string; major: string | null };
export type Assistant = {
  assistant_id: number;
  student_id: number;
  name: string;
  student_number: string;
  job_type: string;
  start_date: string;
  end_date: string | null;
};
export type Module = { module_id: number; title: string };
export type Resource = {
  resource_id: number;
  course_id: number;
  title: string;
  description: string | null;
  type: string;
  content: string;
  upload_date: string;
  module_id: number | null;
};

const courses = `
  SELECT c.course_id, c.code, c.semester, c.year, c.section, c.capacity, c.is_archived,
    cc.title, cc.description, cc.credits, concat_ws(' ',p.per_fname,p.per_lname) AS teacher_name,
    (SELECT count(*)::int FROM enrollment e WHERE e.course_id = c.course_id) AS occupied
  FROM course c JOIN course_catalog cc USING (code)
  JOIN teacher t ON t.per_id = c.teacher_id JOIN person p USING (per_id)`;

export async function listCatalog() {
  return (await query<Catalog>("SELECT code, title, description, credits FROM course_catalog ORDER BY code")).rows;
}

export async function listCourses(person: number, role: "student" | "teacher") {
  return (await query<Course & { final_grade: string | null; enrollment_status: string | null }>(
    `SELECT visible.*, e.final_grade, e.status AS enrollment_status
     FROM (${courses}) visible JOIN course c USING (course_id)
     LEFT JOIN enrollment e ON e.course_id = c.course_id AND e.student_id = $1
     WHERE ($2 = 'teacher' AND c.teacher_id = $1)
        OR ($2 = 'student' AND (e.status = 'Enrolled' OR e.final_grade IS NOT NULL))
     ORDER BY visible.is_archived, visible.year DESC, visible.semester, visible.code, visible.section`,
    [person, role],
  )).rows;
}

export async function courseDetails(courseId: number) {
  return (await query<Course>(`${courses} WHERE c.course_id = $1`, [courseId])).rows[0] ?? null;
}

export async function findEnrollment(studentId: number, courseId: number) {
  return (await query<Enrollment>(
    `SELECT enrollment_id, student_id, course_id, enrollment_date::text, seat_number, status, final_grade
     FROM enrollment WHERE student_id = $1 AND course_id = $2 AND status = 'Enrolled'`, [studentId, courseId],
  )).rows[0] ?? null;
}

export async function ownedCourse(teacherId: number, courseId: number, client?: PoolClient) {
  const sql = "SELECT course_id, capacity FROM course WHERE teacher_id = $1 AND course_id = $2";
  const result = client
    ? await client.query<{ course_id: number; capacity: number }>(sql + " FOR UPDATE", [teacherId, courseId])
    : await query<{ course_id: number; capacity: number }>(sql, [teacherId, courseId]);
  return result.rows[0] ?? null;
}

export async function listRoster(courseId: number) {
  return (await query<RosterEntry>(
    `SELECT e.enrollment_id, e.student_id, e.course_id, e.enrollment_date::text, e.seat_number,
       e.status, e.final_grade, concat_ws(' ',p.per_fname,p.per_lname) AS name, s.student_number, s.std_major AS major
     FROM enrollment e JOIN student s ON s.per_id = e.student_id JOIN person p USING (per_id)
     WHERE e.course_id = $1 ORDER BY e.seat_number`, [courseId],
  )).rows;
}

export async function listAssistants(courseId: number) {
  return (await query<Assistant>(
    `SELECT ca.assistant_id, ca.student_id, concat_ws(' ',p.per_fname,p.per_lname) AS name,
       s.student_number, ca.job_type, ca.start_date::text, ca.end_date::text
     FROM course_assistant ca JOIN student s ON s.per_id = ca.student_id JOIN person p USING (per_id)
     WHERE ca.course_id = $1 ORDER BY ca.end_date NULLS FIRST, ca.start_date DESC, ca.assistant_id`, [courseId],
  )).rows;
}

export async function listModules(courseId: number) {
  return (await query<Module>(
    "SELECT module_id, title FROM module WHERE course_id = $1 ORDER BY module_id", [courseId],
  )).rows;
}

export async function listResources(courseId: number, moduleId?: number) {
  return (await query<Resource>(
    `SELECT r.resource_id, r.course_id, r.title, r.description, r.type, r.content, r.upload_date::text, m.module_id FROM resource r
     LEFT JOIN module_resource mr USING (resource_id)
     LEFT JOIN module m ON m.module_id = mr.module_id AND m.course_id = r.course_id
     WHERE r.course_id = $1 AND ($2::int IS NULL OR m.module_id = $2)
     ORDER BY m.module_id NULLS LAST, r.title, r.resource_id`, [courseId, moduleId ?? null],
  )).rows;
}

export async function findResource(resourceId: number, personId: number) {
  return (await query<Resource>(
    `SELECT r.resource_id, r.course_id, r.title, r.description, r.type, r.content, r.upload_date::text, m.module_id
     FROM resource r JOIN course c ON c.course_id = r.course_id
     LEFT JOIN module_resource mr USING (resource_id)
     LEFT JOIN module m ON m.module_id = mr.module_id AND m.course_id = r.course_id
     WHERE r.resource_id = $1 AND (c.teacher_id = $2 OR EXISTS (
       SELECT 1 FROM enrollment e WHERE e.course_id = r.course_id AND e.student_id = $2 AND e.status = 'Enrolled'
     ))`, [resourceId, personId],
  )).rows[0] ?? null;
}

export async function catalogExists(client: PoolClient, code: string) {
  return (await client.query("SELECT 1 FROM course_catalog WHERE code = $1", [code])).rowCount === 1;
}

export async function insertCatalog(client: PoolClient, data: Catalog) {
  await client.query(
    "INSERT INTO course_catalog (code, title, description, credits) VALUES ($1, $2, $3, $4)",
    [data.code, data.title, data.description, data.credits],
  );
}

export async function insertOffering(
  client: PoolClient, teacherId: number, data: Pick<Course, "code" | "semester" | "year" | "section" | "capacity">,
) {
  const id = await nextId(client, "course");
  await client.query(
    "INSERT INTO course (course_id, code, teacher_id, semester, year, section, capacity) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [id, data.code, teacherId, data.semester, data.year, data.section, data.capacity],
  );
  return id;
}

export async function highestSeat(client: PoolClient, courseId: number) {
  const { rows } = await client.query<{ seat: number }>(
    "SELECT coalesce(max(seat_number), 0) AS seat FROM enrollment WHERE course_id = $1", [courseId],
  );
  return rows[0].seat;
}

export async function updateOffering(client: PoolClient, courseId: number, capacity: number, archived: boolean) {
  await client.query("UPDATE course SET capacity = $2, is_archived = $3 WHERE course_id = $1",
    [courseId, capacity, Number(archived)]);
}

export async function studentByNumber(client: PoolClient, studentNumber: string) {
  const { rows } = await client.query<{ per_id: number }>(
    `SELECT s.per_id FROM student s JOIN person p USING (per_id) JOIN login l USING (login_id)
     WHERE s.student_number = $1 AND l.is_active = 1 AND NOT EXISTS (SELECT 1 FROM teacher t WHERE t.per_id = s.per_id)`,
    [studentNumber],
  );
  return rows[0]?.per_id;
}

export async function seatAvailable(client: PoolClient, courseId: number, seat: number, enrollmentId: number | null) {
  return !(await client.query(
    "SELECT 1 FROM enrollment WHERE course_id = $1 AND seat_number = $2 AND enrollment_id IS DISTINCT FROM $3",
    [courseId, seat, enrollmentId],
  )).rowCount;
}

export async function insertEnrollment(client: PoolClient, courseId: number, studentId: number, seat: number) {
  const id = await nextId(client, "enrollment");
  await client.query(
    `INSERT INTO enrollment (enrollment_id, student_id, course_id, enrollment_date, seat_number, status)
     VALUES ($1,$2,$3,(now() AT TIME ZONE 'UTC')::date,$4,'Enrolled')`, [id, studentId, courseId, seat],
  );
  return id;
}

export async function updateEnrollment(
  client: PoolClient, courseId: number, id: number, seat: number, status: string, grade: number | null,
) {
  return (await client.query(
    `UPDATE enrollment SET seat_number = $3, status = $4, final_grade = $5
     WHERE enrollment_id = $1 AND course_id = $2`, [id, courseId, seat, status, grade],
  )).rowCount === 1;
}

export async function saveAssistant(
  client: PoolClient, courseId: number, studentId: number, type: string, start: string, end: string | null,
) {
  const id = await nextId(client, "course_assistant");
  await client.query(
    `INSERT INTO course_assistant (assistant_id, course_id, student_id, job_type, start_date, end_date)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (student_id, course_id) DO UPDATE
     SET job_type = excluded.job_type, start_date = excluded.start_date, end_date = excluded.end_date`,
    [id, courseId, studentId, type, start, end],
  );
}

export async function saveModule(client: PoolClient, courseId: number, moduleId: number | null, title: string) {
  if (moduleId !== null) {
    return (await client.query("UPDATE module SET title = $3 WHERE module_id = $1 AND course_id = $2",
      [moduleId, courseId, title])).rowCount === 1;
  }
  await client.query("INSERT INTO module (module_id, course_id, title) VALUES ($1,$2,$3)",
    [await nextId(client, "module"), courseId, title]);
  return true;
}

export async function moduleInCourse(client: PoolClient, moduleId: number, courseId: number) {
  return (await client.query("SELECT 1 FROM module WHERE module_id = $1 AND course_id = $2",
    [moduleId, courseId])).rowCount === 1;
}

export async function saveResource(
  client: PoolClient, courseId: number, resourceId: number | null,
  data: Pick<Resource, "title" | "description" | "type" | "content" | "module_id">,
) {
  const id = resourceId ?? await nextId(client, "resource");
  if (resourceId === null) {
    await client.query(
      `INSERT INTO resource (resource_id, course_id, title, description, type, content, upload_date)
       VALUES ($1,$2,$3,$4,$5,$6,(now() AT TIME ZONE 'UTC')::date)`,
      [id, courseId, data.title, data.description, data.type, data.content],
    );
  } else {
    const row = await client.query(
      `UPDATE resource SET title=$3, description=$4, type=$5, content=$6
       WHERE resource_id=$1 AND course_id=$2`, [id, courseId, data.title, data.description, data.type, data.content],
    );
    if (!row.rowCount) return false;
  }
  if (data.module_id === null) {
    await client.query("DELETE FROM module_resource WHERE resource_id = $1", [id]);
  } else {
    await client.query(
      `INSERT INTO module_resource (resource_id, module_id) VALUES ($1,$2)
       ON CONFLICT (resource_id) DO UPDATE SET module_id = excluded.module_id`, [id, data.module_id],
    );
  }
  return true;
}
