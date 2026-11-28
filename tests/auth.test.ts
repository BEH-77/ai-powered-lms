import assert from "node:assert/strict";
import { it } from "node:test";
import { matchesDemoPassword } from "@/server/credentials";

it("checks the case-sensitive email prefix only in opted-in development", () => {
  const email = "Demo.Student@example.test";
  assert.equal(matchesDemoPassword(email, "Demo.Student", "development", "1"), true);
  assert.equal(matchesDemoPassword(email, "demo.student", "development", "1"), false);
  assert.equal(matchesDemoPassword(email, email, "development", "1"), false);
  assert.equal(matchesDemoPassword(email, "Demo.Student", "development", "0"), false);
  assert.equal(matchesDemoPassword(email, "Demo.Student", "production", "1"), false);
  assert.equal(matchesDemoPassword("Demo.Student", "Demo.Student", "development", "1"), false);
});
