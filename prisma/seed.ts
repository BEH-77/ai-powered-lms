// Demo data for local development. All people are made up and use the
// reserved test domain schola.test. Safe to run more than once (upserts).
//
// Run with: npx prisma db seed

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Role } from "../src/generated/prisma/client";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const TERM = "Fall 2026";

const instructor = {
  email: "leila.benali@schola.test",
  name: "Dr. Leila Benali",
};

const courses = [
  { code: "CSC 1401", title: "Introduction to Programming" },
  { code: "CSC 2302", title: "Data Structures & Algorithms" },
  { code: "ACC 2301", title: "Principles of Accounting" },
  { code: "IR 1301", title: "Intro to International Relations" },
] as const;

type CourseCode = (typeof courses)[number]["code"];

const students: { email: string; name: string; courses: CourseCode[] }[] = [
  { email: "amine.tazi@schola.test", name: "Amine Tazi", courses: ["CSC 1401", "CSC 2302", "ACC 2301"] },
  { email: "sara.idrissi@schola.test", name: "Sara Idrissi", courses: ["CSC 1401", "IR 1301"] },
  { email: "omar.chraibi@schola.test", name: "Omar Chraibi", courses: ["CSC 2302", "ACC 2301"] },
  { email: "nadia.berrada@schola.test", name: "Nadia Berrada", courses: ["ACC 2301", "IR 1301"] },
  { email: "karim.fassi@schola.test", name: "Karim Fassi", courses: ["CSC 1401", "CSC 2302"] },
  { email: "lina.amrani@schola.test", name: "Lina Amrani", courses: ["CSC 1401", "IR 1301"] },
];

async function main() {
  const teacher = await db.user.upsert({
    where: { email: instructor.email },
    update: { name: instructor.name, role: Role.INSTRUCTOR },
    create: { ...instructor, role: Role.INSTRUCTOR },
  });

  // Each course gets one section, "Section A", taught by the instructor.
  const sectionByCourse = new Map<CourseCode, string>();
  for (const c of courses) {
    const course = await db.course.upsert({
      where: { code: c.code },
      update: { title: c.title, term: TERM },
      create: { code: c.code, title: c.title, term: TERM },
    });
    await db.courseInstructor.upsert({
      where: { courseId_userId: { courseId: course.id, userId: teacher.id } },
      update: {},
      create: { courseId: course.id, userId: teacher.id },
    });
    const section = await db.section.upsert({
      where: { courseId_name: { courseId: course.id, name: "Section A" } },
      update: {},
      create: { courseId: course.id, name: "Section A" },
    });
    sectionByCourse.set(c.code, section.id);
  }

  for (const s of students) {
    const student = await db.user.upsert({
      where: { email: s.email },
      update: { name: s.name, role: Role.STUDENT },
      create: { email: s.email, name: s.name, role: Role.STUDENT },
    });
    for (const code of s.courses) {
      const sectionId = sectionByCourse.get(code)!;
      await db.enrollment.upsert({
        where: { sectionId_userId: { sectionId, userId: student.id } },
        update: {},
        create: { sectionId, userId: student.id },
      });
    }
  }

  const [users, courseCount, enrollments] = await Promise.all([
    db.user.count(),
    db.course.count(),
    db.enrollment.count(),
  ]);
  console.log(
    `Seed complete: ${users} users, ${courseCount} courses, ${enrollments} enrollments.`
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
