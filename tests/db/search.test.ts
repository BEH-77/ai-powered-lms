import assert from "node:assert/strict";
import { after, it } from "node:test";
import { searchSchola } from "@/server/search";
import { AMINE, LEILA, demoUser, disconnect } from "./helpers";

after(disconnect);

it("finds published work for its student and keeps drafts and other sections out of search", async () => {
  const student = await demoUser(AMINE);
  const instructor = await demoUser(LEILA);
  const [mine, draft, other, instructorDraft] = await Promise.all([
    searchSchola(student, "pRoBlEm SeT"),
    searchSchola(student, "Lab 4 report"),
    searchSchola(student, "Response Paper 2"),
    searchSchola(instructor, "Lab 4 report"),
  ]);
  assert.ok(mine.some(g => g.matches.some(m => m.href.startsWith("/student/assignments?open="))));
  assert.deepEqual(draft, []);
  assert.deepEqual(other, []);
  assert.ok(instructorDraft.some(g => g.matches.some(m => m.href.startsWith("/instructor/assignments/"))));
});
