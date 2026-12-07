import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
import { sessionStatus } from "../../src/getSessionStatus";
test("session status follows availability, assignment, completion and cancellation", () => {
  const state = seed();
  const s = {
    id: "p",
    title: "Programme",
    date: "2026-12-05",
    start: "09:00",
    end: "10:00",
    venue: "Hall",
    needed: 2,
    capacity: 20,
    level: "Beginner",
    headCoachName: "Maya Chen",
  };
  state.sessions = [s];
  const now = "2026-12-03T12:00:00";
  const status = () => sessionStatus(state, s, "Assistant Coach", "c2", now);
  expect(status()).toBe("");
  state.availability.c2 = [s.date];
  state.availabilitySubmissions = { c2: { "2026-12": { submittedAt: now } } };
  expect(status()).toBe("");
  state.assignments = [
    {
      id: "a",
      sessionId: s.id,
      coachId: "c2",
      slots: [{ start: "09:00", end: "10:00" }],
    },
  ];
  expect(status()).toBe("Assigned");
  state.assignments[0].cancelled = true;
  expect(status()).toBe("Cancelled");
  state.assignments[0].cancelled = false;
  expect(status()).toBe("Assigned");
  expect(
    sessionStatus(state, s, "Assistant Coach", "c2", "2026-12-05T10:00:00"),
  ).toBe("Completed");
  expect(
    sessionStatus(state, { ...s, cancelled: true }, "Head Coach", "c2", now),
  ).toBe("Cancelled");
  expect(sessionStatus(state, s, "Head Coach", "c2", now)).toBe("Assigned");
  expect(sessionStatus(state, s, "Admin", "c2", now)).toBe("Scheduled");
});
