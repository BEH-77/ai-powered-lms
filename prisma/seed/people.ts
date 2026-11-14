// Demo people, courses, sections and enrollments. Everyone is made up and
// uses the reserved test domain schola.test.
import { Role } from "../../src/generated/prisma/client";
import { db, TERM } from "./db";

export const COURSES = [
  { code: "CSC 1401", title: "Introduction to Programming", sections: ["Section A", "Section B"] },
  { code: "CSC 2302", title: "Data Structures & Algorithms", sections: ["Section A"] },
  { code: "ACC 2301", title: "Principles of Accounting", sections: ["Section A"] },
  { code: "IR 1301", title: "Intro to International Relations", sections: ["Section A"] },
] as const;

export type CourseCode = (typeof COURSES)[number]["code"];

export const INSTRUCTORS: { email: string; name: string; courses: CourseCode[] }[] = [
  {
    email: "leila.benali@schola.test",
    name: "Dr. Leila Benali",
    courses: ["CSC 1401", "CSC 2302", "ACC 2301", "IR 1301"],
  },
  // Co-teaches one course only: used to show that instructors cannot open
  // courses they are not assigned to (NFR-08).
  { email: "hassan.mernissi@schola.test", name: "Dr. Hassan Mernissi", courses: ["ACC 2301"] },
];

/** "CSC 1401/B" means Section B; no suffix means Section A. */
export const STUDENTS: { email: string; name: string; sections: string[]; reminders?: boolean }[] = [
  { email: "amine.tazi@schola.test", name: "Amine Tazi", sections: ["CSC 1401", "CSC 2302", "ACC 2301"], reminders: true },
  { email: "sara.idrissi@schola.test", name: "Sara Idrissi", sections: ["CSC 1401", "IR 1301"], reminders: true },
  { email: "omar.chraibi@schola.test", name: "Omar Chraibi", sections: ["CSC 2302", "ACC 2301"] },
  { email: "nadia.berrada@schola.test", name: "Nadia Berrada", sections: ["ACC 2301", "IR 1301"] },
  { email: "karim.fassi@schola.test", name: "Karim Fassi", sections: ["CSC 1401", "CSC 2302"] },
  { email: "lina.amrani@schola.test", name: "Lina Amrani", sections: ["CSC 1401", "IR 1301"] },
  { email: "yasmine.alaoui@schola.test", name: "Yasmine Alaoui", sections: ["CSC 1401", "CSC 2302"] },
  { email: "hamza.bennani@schola.test", name: "Hamza Bennani", sections: ["CSC 1401", "CSC 2302"] },
  { email: "salma.kettani@schola.test", name: "Salma Kettani", sections: ["CSC 1401", "IR 1301"] },
  { email: "youssef.elamrani@schola.test", name: "Youssef El Amrani", sections: ["CSC 1401", "CSC 2302"] },
  { email: "imane.lahlou@schola.test", name: "Imane Lahlou", sections: ["CSC 2302", "IR 1301"] },
  { email: "mehdi.sqalli@schola.test", name: "Mehdi Sqalli", sections: ["CSC 2302", "ACC 2301"] },
  { email: "rania.benjelloun@schola.test", name: "Rania Benjelloun", sections: ["IR 1301"] },
  { email: "anas.tahiri@schola.test", name: "Anas Tahiri", sections: ["IR 1301", "CSC 1401/B"] },
  { email: "hiba.zniber@schola.test", name: "Hiba Zniber", sections: ["CSC 1401/B"] },
  { email: "ilyas.cherkaoui@schola.test", name: "Ilyas Cherkaoui", sections: ["CSC 1401/B"] },
];

export type SeedPeople = {
  courseId: Map<CourseCode, string>;
  /** Key: "CSC 1401/Section A". */
  sectionId: Map<string, string>;
  userId: Map<string, string>;
  /** Student emails per section key. */
  roster: Map<string, string[]>;
};

export function sectionKey(spec: string): { code: CourseCode; name: string; key: string } {
  const [code, letter] = spec.split("/");
  const name = `Section ${letter ?? "A"}`;
  return { code: code as CourseCode, name, key: `${code}/${name}` };
}

export async function seedPeople(): Promise<SeedPeople> {
  const out: SeedPeople = {
    courseId: new Map(),
    sectionId: new Map(),
    userId: new Map(),
    roster: new Map(),
  };

  for (const c of COURSES) {
    const course = await db.course.upsert({
      where: { code: c.code },
      update: { title: c.title, term: TERM },
      create: { code: c.code, title: c.title, term: TERM },
    });
    out.courseId.set(c.code, course.id);
    for (const name of c.sections) {
      const section = await db.section.upsert({
        where: { courseId_name: { courseId: course.id, name } },
        update: {},
        create: { courseId: course.id, name },
      });
      out.sectionId.set(`${c.code}/${name}`, section.id);
      out.roster.set(`${c.code}/${name}`, []);
    }
  }

  for (const person of INSTRUCTORS) {
    const user = await db.user.upsert({
      where: { email: person.email },
      update: { name: person.name, role: Role.INSTRUCTOR },
      create: { email: person.email, name: person.name, role: Role.INSTRUCTOR },
    });
    out.userId.set(person.email, user.id);
    for (const code of person.courses) {
      const courseId = out.courseId.get(code)!;
      await db.courseInstructor.upsert({
        where: { courseId_userId: { courseId, userId: user.id } },
        update: {},
        create: { courseId, userId: user.id },
      });
    }
  }

  for (const person of STUDENTS) {
    const user = await db.user.upsert({
      where: { email: person.email },
      // Re-seeding puts the demo accounts back to their demo defaults.
      update: {
        name: person.name,
        role: Role.STUDENT,
        ...(person.reminders ? { remindersOptIn: true } : {}),
      },
      create: {
        email: person.email,
        name: person.name,
        role: Role.STUDENT,
        remindersOptIn: person.reminders ?? false,
      },
    });
    out.userId.set(person.email, user.id);
    for (const spec of person.sections) {
      const { key } = sectionKey(spec);
      const sectionId = out.sectionId.get(key)!;
      await db.enrollment.upsert({
        where: { sectionId_userId: { sectionId, userId: user.id } },
        update: {},
        create: { sectionId, userId: user.id },
      });
      out.roster.get(key)!.push(person.email);
    }
  }

  return out;
}
