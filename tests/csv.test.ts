import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseCsv, toCsv } from "@/lib/csv";
import { parseRoster, sameSectionName } from "@/lib/roster";
import { cleanSectionNames, validateCourseInput } from "@/server/course-setup";

describe("CSV", () => {
  it("reads quoted cells, doubled quotes and Windows line endings", () => {
    const rows = parseCsv('email,name\r\na@x.test,"Tazi, Amine"\r\nb@x.test,"Said ""Sam"" B"\r\n\r\n');
    assert.deepEqual(rows, [
      ["email", "name"],
      ["a@x.test", "Tazi, Amine"],
      ["b@x.test", 'Said "Sam" B'],
    ]);
  });

  it("accepts semicolon-separated files and a byte-order mark", () => {
    assert.deepEqual(parseCsv("﻿email;name\na@x.test;Amine"), [
      ["email", "name"],
      ["a@x.test", "Amine"],
    ]);
  });

  it("writes cells that round-trip", () => {
    const rows = [
      ["concept", "note"],
      ["Loops", 'uses "<=" , wrongly'],
    ];
    assert.deepEqual(parseCsv(toCsv(rows)), rows);
  });
});

describe("roster import (FR-006)", () => {
  it("reads email, name and optional section", () => {
    const { rows, problems } = parseRoster(
      "Email,Name,Section\nA.Tazi@Schola.test,Amine Tazi,B\nsara@schola.test,Sara Idrissi,\n"
    );
    assert.deepEqual(problems, []);
    assert.deepEqual(rows, [
      { line: 2, email: "a.tazi@schola.test", name: "Amine Tazi", section: "B" },
      { line: 3, email: "sara@schola.test", name: "Sara Idrissi", section: null },
    ]);
  });

  it("accepts first name and last name columns", () => {
    const { rows } = parseRoster("first name,last name,email\nAmine,Tazi,a@schola.test");
    assert.equal(rows[0].name, "Amine Tazi");
  });

  it("reports bad rows with their line number and keeps the good ones", () => {
    const { rows, problems } = parseRoster(
      "email,name\nnot-an-email,X\na@schola.test,\nb@schola.test,Good One\nb@schola.test,Twice"
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].email, "b@schola.test");
    assert.equal(problems.length, 3);
    assert.match(problems[0], /Line 2/);
    assert.match(problems[2], /more than once/);
  });

  it("rejects files without the required columns", () => {
    assert.match(parseRoster("name\nAmine").problems[0], /email/);
    assert.match(parseRoster("email\na@schola.test").problems[0], /name/);
    assert.match(parseRoster("").problems[0], /empty/);
  });

  it("matches section names loosely", () => {
    assert.equal(sameSectionName("Section B", "b"), true);
    assert.equal(sameSectionName("section b", "Section B"), true);
    assert.equal(sameSectionName("Section B", "A"), false);
  });
});

describe("course creation (FR-005)", () => {
  it("cleans section names and removes duplicates", () => {
    assert.deepEqual(cleanSectionNames("A, b ,section A,, Lab 1"), [
      "Section A",
      "Section b",
      "Section Lab 1",
    ]);
  });

  it("accepts a valid course and normalizes the code", () => {
    const result = validateCourseInput({
      code: "csc  3324",
      title: "Software Engineering",
      term: "Fall 2026",
      sections: "A, B",
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.input.code, "CSC 3324");
      assert.deepEqual(result.input.sections, ["Section A", "Section B"]);
    }
  });

  it("requires a code, a title and at least one section", () => {
    const base = { code: "CSC 3324", title: "Software Engineering", term: "Fall 2026", sections: "A" };
    assert.equal(validateCourseInput({ ...base, code: "???" }).ok, false);
    assert.equal(validateCourseInput({ ...base, title: "x" }).ok, false);
    assert.equal(validateCourseInput({ ...base, sections: " , " }).ok, false);
  });
});
