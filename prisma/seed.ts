// Demo data for local development. All people are made up and use the
// reserved test domain schola.test. Safe to run more than once: seeded rows
// have fixed ids and are updated in place, and nothing a user created in
// the app is deleted.
//
// Run with: npm run db:seed

import { seedActivity } from "./seed/activity";
import { seedAssigned } from "./seed/assigned";
import { seedAssignments } from "./seed/assignments";
import { seedClassPractice } from "./seed/class-practice";
import { seedCriteria } from "./seed/criteria";
import { seedCourseChat } from "./seed/course-chat";
import { seedGrades } from "./seed/grades";
import { db } from "./seed/db";
import { seedLearning } from "./seed/learning";
import { seedMaterials } from "./seed/materials";
import { seedPeople } from "./seed/people";
import { seedQuestions } from "./seed/questions";
import { seedScores } from "./seed/scores";
import { seedSubmissions } from "./seed/submissions";

async function main() {
  const people = await seedPeople();
  const learning = await seedLearning(people);
  const materials = await seedMaterials(people);
  const questions = await seedQuestions(people);
  const activity = await seedActivity(people);
  const scores = await seedScores(people);
  const classPractice = await seedClassPractice(people);
  const assigned = await seedAssigned(people);
  const assignments = await seedAssignments(people);
  const criteria = await seedCriteria(people);
  const submissions = await seedSubmissions(people);
  const grades = await seedGrades(people);
  // Last: its answers are made from the statistics seeded above.
  const courseChat = await seedCourseChat(people);

  const [users, courses, enrollments, concepts, assessments] = await Promise.all([
    db.user.count(),
    db.course.count(),
    db.enrollment.count(),
    db.concept.count(),
    db.assessment.count(),
  ]);
  console.log(
    `Seed complete: ${users} users, ${courses} courses, ${enrollments} enrollments, ` +
      `${concepts} concepts, ${learning.masteryRecords} seeded mastery records, ${assessments} assessments, ` +
      `${materials.files} demo material files, ${questions.total} questions (${questions.created} new), ` +
      `${activity.checks} finished understanding checks, ${activity.practices} practice sessions, ` +
      `${scores.scores} quiz scores, ${classPractice.attempts} class practice answers in ` +
      `${classPractice.sessions} sessions, ${classPractice.insights.total} class insights ` +
      `(${classPractice.insights.created} new), ${assigned.assigned} assigned practice sets and notes, ` +
      `${assignments.assignments} assignments (${assignments.published} published), ` +
      `${criteria.chats} criteria conversations (${criteria.messages} messages, ${criteria.rubrics} approved rubrics), ` +
      `${submissions.submitted} submissions and ${submissions.drafts} saved drafts, ` +
      `${grades.drafts} draft corrections and ${grades.approved} approved (${grades.released} released), ` +
      `${grades.feedback.drafts} feedback drafts, ${grades.feedback.approved} approved and ${grades.feedback.released} released, ` +
      `${courseChat.messages} course chat messages.`
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
