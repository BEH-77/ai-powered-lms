BEGIN READ ONLY;
SELECT label, violations FROM (
 SELECT 'role cardinality' AS label, count(*) AS violations FROM person p LEFT JOIN student s USING (per_id) LEFT JOIN teacher t USING (per_id) WHERE (s.per_id IS NULL) = (t.per_id IS NULL)
 UNION ALL SELECT 'subtype cardinality', count(*) FROM question q LEFT JOIN mcq_question m USING (question_id) LEFT JOIN short_answer_question a USING (question_id) LEFT JOIN essay_question e USING (question_id) WHERE num_nonnulls(m.question_id,a.question_id,e.question_id) <> 1
 UNION ALL SELECT 'resource module course', count(*) FROM module_resource mr JOIN resource r USING (resource_id) JOIN module m USING (module_id) WHERE r.course_id <> m.course_id
 UNION ALL SELECT 'assignment module course', count(*) FROM module_assignment ma JOIN assignment a USING (assign_id) JOIN module m USING (module_id) WHERE a.course_id <> m.course_id
 UNION ALL SELECT 'submission course', count(*) FROM submission s JOIN assignment a USING (assign_id) JOIN enrollment e USING (enrollment_id) WHERE a.course_id <> e.course_id
 UNION ALL SELECT 'attempt assignment question', count(*) FROM attempt t JOIN submission s USING (submission_id) WHERE NOT EXISTS (SELECT 1 FROM assignment_question x WHERE x.assign_id=s.assign_id AND x.question_id=t.question_id)
 UNION ALL SELECT 'attempt option question', count(*) FROM attempt_selected_option x JOIN attempt t USING (attempt_id) JOIN question_option o USING (option_id) WHERE o.question_id<>t.question_id
 UNION ALL SELECT 'hint session question', count(*) FROM hint_session_output out JOIN hint h USING (hint_id) JOIN hint_authoring_session hs USING (session_id) WHERE h.question_id<>hs.question_id
 UNION ALL SELECT 'hint attempt submission/question', count(*) FROM hint_request_attempt x JOIN hint_request r USING (request_id) JOIN hint h USING(hint_id) JOIN attempt t USING (attempt_id) WHERE r.submission_id<>t.submission_id OR h.question_id<>t.question_id
 UNION ALL SELECT 'hint requested assignment question', count(*) FROM hint_request r JOIN hint h USING (hint_id) JOIN submission s USING (submission_id) WHERE NOT EXISTS (SELECT 1 FROM assignment_question x WHERE x.assign_id=s.assign_id AND x.question_id=h.question_id)
 UNION ALL SELECT 'seats over capacity', count(*) FROM enrollment e JOIN course c USING(course_id) WHERE e.seat_number>c.capacity
 UNION ALL SELECT 'MCQ selections above single mode', count(*) FROM (SELECT t.attempt_id FROM mcq_question q JOIN attempt t USING(question_id) JOIN attempt_selected_option so USING(attempt_id) WHERE q.allows_multiple_answers=0 GROUP BY t.attempt_id HAVING count(*)>1) invalid
 UNION ALL SELECT 'attempt scores over question maximum', count(*) FROM attempt t JOIN question q USING(question_id) WHERE greatest(t.final_score,t.ai_score)>q.points
 UNION ALL SELECT 'submission scores over assignment maximum', count(*) FROM submission s JOIN assignment a USING(assign_id) WHERE greatest(s.final_score,s.ai_score)>a.maximum_score
 UNION ALL SELECT 'unvalidated constraints', count(*) FROM pg_constraint c JOIN pg_namespace ns ON ns.oid=c.connamespace WHERE ns.nspname='public' AND NOT c.convalidated
) checks ORDER BY label;
SELECT name, rows, fingerprint FROM (
  SELECT table_name AS name FROM information_schema.tables
  WHERE table_schema='public' AND table_type='BASE TABLE'
) t CROSS JOIN LATERAL (
  SELECT ((xpath('/table/row/rows/text()',x))[1])::text AS rows,
         ((xpath('/table/row/digest/text()',x))[1])::text AS fingerprint
  FROM (SELECT query_to_xml(format('SELECT count(*) AS rows, md5(coalesce(string_agg(row_hash,'''' ORDER BY row_hash),'''')) AS digest FROM (SELECT md5(to_jsonb(x)::text) AS row_hash FROM public.%I x) t',t.name),false,false,'') AS x) d
) evidence ORDER BY name;
ROLLBACK;
