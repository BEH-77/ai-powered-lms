import assert from "node:assert/strict";
import { test } from "node:test";
import { institutionalUsername } from "@/lib/institutional-id";
import { matchesDemoPassword } from "@/server/demo-auth";

test("AUI login identifiers normalize to the existing database username", () => {
  assert.equal(institutionalUsername(" First.Last@AUI.MA "), "first.last");
  assert.equal(institutionalUsername("lecturer+lab@aui.ma"), "lecturer+lab");
  for (const invalid of ["first.last", "first.last@lms.ma", "first.last@aui.ma.example", "a@@aui.ma", "a b@aui.ma", "@aui.ma", "a".repeat(151) + "@aui.ma"]) {
    assert.equal(institutionalUsername(invalid), null, invalid);
  }
});

test("demo credentials require explicit development opt-in, an allowlist and a separate password", () => {
  const username = "first.last";
  const secret = "sample-generated-qa-secret";
  const config = { environment: "development", enabled: "1", secret, accounts: "first.last, other.account" };
  assert.equal(matchesDemoPassword(username, secret, config), true);
  assert.equal(matchesDemoPassword(username, username, config), false);
  assert.equal(matchesDemoPassword(username, secret, { ...config, accounts: "someone.else" }), false);
  assert.equal(matchesDemoPassword(username, secret, { ...config, environment: "production" }), false);
  assert.equal(matchesDemoPassword(username, secret, { ...config, enabled: "0" }), false);
  assert.equal(matchesDemoPassword(username, secret, { ...config, secret: undefined }), false);
});
