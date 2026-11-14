import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeThreshold, weakAlerts } from "@/lib/alerts";
import { daysUntil, dueLabel, fromLocalInput, greeting, inDays, toLocalInput } from "@/lib/dates";
import { MIN_GROUP_SIZE, aggregatePercent, canShowAggregate } from "@/lib/privacy";
import { clampMastery, countRatings, ratingFor } from "@/lib/rating";
import { dueForReminder } from "@/lib/reminder-rule";

describe("ratings", () => {
  it("maps a 0–100 value to Strong / Okay / Weak", () => {
    assert.equal(ratingFor(100), "STRONG");
    assert.equal(ratingFor(80), "STRONG");
    assert.equal(ratingFor(79), "OKAY");
    assert.equal(ratingFor(60), "OKAY");
    assert.equal(ratingFor(59), "WEAK");
    assert.equal(ratingFor(0), "WEAK");
  });

  it("counts ratings and keeps unrated concepts apart", () => {
    assert.deepEqual(countRatings([90, 65, 30, null, 81, undefined]), {
      weak: 1,
      okay: 1,
      strong: 2,
      unrated: 2,
    });
  });

  it("keeps mastery inside 0–100", () => {
    assert.equal(clampMastery(-4), 0);
    assert.equal(clampMastery(104.6), 100);
    assert.equal(clampMastery(61.5), 62);
  });
});

describe("privacy minimum (NFR-11)", () => {
  it("hides aggregates for groups under five students", () => {
    assert.equal(MIN_GROUP_SIZE, 5);
    assert.equal(canShowAggregate(4), false);
    assert.equal(canShowAggregate(5), true);
    assert.equal(aggregatePercent(3, 4), null);
    assert.equal(aggregatePercent(0, 0), null);
  });

  it("shows a rounded percentage for groups of five or more", () => {
    assert.equal(aggregatePercent(3, 5), 60);
    assert.equal(aggregatePercent(18, 30), 60);
    assert.equal(aggregatePercent(1, 8), 13);
  });
});

describe("dates", () => {
  const now = new Date("2026-11-11T15:00:00Z");

  it("counts calendar days, not 24-hour blocks", () => {
    assert.equal(daysUntil(new Date("2026-11-11T22:00:00Z"), now), 0);
    assert.equal(daysUntil(new Date("2026-11-12T01:00:00Z"), now), 1);
    assert.equal(daysUntil(new Date("2026-11-13T09:00:00Z"), now), 2);
    assert.equal(daysUntil(new Date("2026-11-09T09:00:00Z"), now), -2);
  });

  it("labels due dates the way the dashboard shows them", () => {
    assert.equal(dueLabel(new Date("2026-11-11T20:00:00Z"), now), "Today");
    assert.equal(dueLabel(new Date("2026-11-12T09:00:00Z"), now), "Tomorrow");
    assert.equal(dueLabel(new Date("2026-11-13T09:00:00Z"), now), "2 days");
    assert.equal(dueLabel(new Date("2026-11-16T09:00:00Z"), now), "Mon");
    assert.equal(dueLabel(new Date("2026-11-24T09:00:00Z"), now), "Nov 24");
    assert.equal(inDays(new Date("2026-11-13T09:00:00Z"), now), "in 2 days");
  });

  it("greets by time of day in the app time zone", () => {
    assert.equal(greeting(new Date("2026-11-11T08:00:00Z")), "Good morning");
    assert.equal(greeting(new Date("2026-11-11T14:00:00Z")), "Good afternoon");
    assert.equal(greeting(new Date("2026-11-11T20:00:00Z")), "Good evening");
  });

  it("round-trips datetime-local values", () => {
    const date = new Date("2026-11-13T22:59:00Z");
    assert.equal(fromLocalInput(toLocalInput(date))?.getTime(), date.getTime());
    assert.equal(fromLocalInput("not a date"), null);
  });
});

describe("48-hour reminders (FR-033)", () => {
  const now = new Date("2026-11-11T12:00:00Z");

  it("is due only inside the 48 hours before the assessment", () => {
    assert.equal(dueForReminder(new Date("2026-11-13T12:00:00Z"), now), true);
    assert.equal(dueForReminder(new Date("2026-11-12T08:00:00Z"), now), true);
    assert.equal(dueForReminder(new Date("2026-11-13T12:00:01Z"), now), false);
    assert.equal(dueForReminder(new Date("2026-11-11T11:59:00Z"), now), false);
  });
});

describe("weak-concept alerts (FR-039)", () => {
  const concepts = [
    { conceptId: "a", conceptName: "Nested loops", weak: 5 },
    { conceptId: "b", conceptName: "Recursion", weak: 3 },
    { conceptId: "c", conceptName: "Binary trees", weak: 4 },
  ];

  it("alerts only when the weak share is above the threshold", () => {
    const alerts = weakAlerts(8, 40, concepts);
    assert.deepEqual(
      alerts.map((a) => [a.conceptName, a.percent]),
      [
        ["Nested loops", 63],
        ["Binary trees", 50],
      ]
    );
  });

  it("does not alert at exactly the threshold", () => {
    assert.equal(weakAlerts(10, 40, [{ conceptId: "a", conceptName: "X", weak: 4 }]).length, 0);
  });

  it("follows a changed threshold", () => {
    assert.equal(weakAlerts(8, 60, concepts).length, 1);
    assert.equal(weakAlerts(8, 30, concepts).length, 3);
  });

  it("never alerts for sections under the privacy minimum", () => {
    assert.deepEqual(weakAlerts(4, 40, [{ conceptId: "a", conceptName: "X", weak: 4 }]), []);
  });

  it("accepts only whole thresholds from 5 to 95", () => {
    assert.equal(normalizeThreshold("40"), 40);
    assert.equal(normalizeThreshold("4"), null);
    assert.equal(normalizeThreshold("96"), null);
    assert.equal(normalizeThreshold("12.5"), null);
    assert.equal(normalizeThreshold("abc"), null);
  });
});
