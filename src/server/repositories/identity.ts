import { query } from "@/lib/db";
import type { Role } from "@/lib/roles";

export type Profile = {
  id: number;
  login_id: number;
  name: string;
  email: string;
  username: string;
  role: Role;
  active: boolean;
  student_number: string | null;
  major: string | null;
  department: string | null;
  speciality: string | null;
};

const profileFields = ` p.per_id AS id, l.login_id, concat_ws(' ',p.per_fname,p.per_lname) AS name,
         l.email, l.username, l.is_active = 1 AS active,
         CASE WHEN s.per_id IS NULL THEN 'INSTRUCTOR' ELSE 'STUDENT' END AS role,
         s.student_number, s.std_major AS major, t.department, t.tch_speciality AS speciality`;
const identityFrom = `
  FROM person p JOIN login l USING (login_id)
  LEFT JOIN student s USING (per_id) LEFT JOIN teacher t USING (per_id)
  WHERE (s.per_id IS NULL) <> (t.per_id IS NULL)`;

export async function findProfile(id: number) {
  const { rows } = await query<Profile>(`SELECT ${profileFields} ${identityFrom} AND p.per_id = $1`, [id]);
  return rows[0] ?? null;
}

export async function findCredential(identifier: string) {
  const { rows } = await query<Profile & { password_hash: string }>(
    `SELECT ${profileFields}, l.password_hash ${identityFrom} AND l.username = $1`, [identifier],
  );
  return rows.length === 1 ? rows[0] : null;
}

export async function findProfileByUsername(username: string) {
  const { rows } = await query<Profile>(`SELECT ${profileFields} ${identityFrom} AND l.username = $1`, [username]);
  return rows[0] ?? null;
}
