import test from "node:test";
import assert from "node:assert/strict";
import { seed, clearProgrammeAvailability } from "../src/model.ts";

test("removal clears only its availability and replacement does not inherit same-date availability", () => {
  const s = seed();
  const old = {
    id: "old",
    title: "Old",
    date: "2026-12-08",
    start: "09:00",
    end: "10:00",
    venue: "Hall",
    capacity: 10,
    needed: 1,
    level: "Beginner",
  };
  const other = { ...old, id: "other" };
  s.sessions = [old, other];
  s.availability = { c1: [old.date], c2: [old.date] };
  s.availabilitySlots = {
    c1: { old: ["09:00"], other: ["09:00"] },
    c2: { old: ["09:00"] },
  };
  s.availabilitySubmissions = {
    c1: { "2026-12": { submittedAt: "test" } },
    c2: { "2026-12": { submittedAt: "test" } },
  };
  const history = JSON.stringify([s.assignments, s.attendance, s.submissions]);
  clearProgrammeAvailability(s, old);
  assert.deepEqual(s.availabilitySlots.c1, { other: ["09:00"] });
  assert.deepEqual(s.availability.c1, [old.date]);
  assert.deepEqual(s.availability.c2, []);
  assert.equal(s.availabilitySubmissions.c2["2026-12"], undefined);
  assert.ok(s.availabilitySubmissions.c1["2026-12"]);
  assert.equal(
    JSON.stringify([s.assignments, s.attendance, s.submissions]),
    history,
  );
});
