import { query } from "@/lib/db";
import { type Role } from "@/lib/roles";

type Result = { kind: string; item_id: number; course_id: number; code: string; title: string; detail: string | null };

export async function searchSchola(person: number, role: Role, term: string) {
  if (!term) return [];
  return (await query<Result>(
    `WITH visible AS (
      SELECT c.course_id,c.code,cc.title,cc.description FROM course c JOIN course_catalog cc USING(code)
      WHERE ($2='INSTRUCTOR' AND c.teacher_id=$1) OR ($2='STUDENT' AND EXISTS
        (SELECT 1 FROM enrollment e WHERE e.course_id=c.course_id AND e.student_id=$1 AND e.status='Enrolled'))
    ), entries AS (
      SELECT 'Course' AS kind,course_id AS item_id,course_id,code,title,description AS detail FROM visible
      UNION ALL SELECT 'Assignment',a.assign_id,a.course_id,v.code,a.title,a.description FROM assignment a JOIN visible v USING(course_id)
        WHERE $2='INSTRUCTOR' OR a.status IN ('Published','Closed')
      UNION ALL SELECT 'Module',m.module_id,m.course_id,v.code,m.title,NULL FROM module m JOIN visible v USING(course_id)
      UNION ALL SELECT 'Resource',r.resource_id,r.course_id,v.code,r.title,r.description FROM resource r JOIN visible v USING(course_id)
    )
    SELECT * FROM entries WHERE strpos(lower(concat_ws(' ',code,title,detail)), lower($3))>0
    ORDER BY kind,title,item_id LIMIT 50`, [person, role, term],
  )).rows;
}
