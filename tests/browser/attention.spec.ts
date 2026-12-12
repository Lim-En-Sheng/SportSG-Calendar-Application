import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
import { attentionTasks } from "../../src/attentionTasks";
// Outdated (Dec 2026 redesign): "Confirm my hours" now stays until Admin approves the month, instead of expiring when the month ends.
test.skip("attention counts actionable sessions and removes verified attendance", async ({
  page,
}) => {
  const state = seed(),
    now = "2026-12-03T12:00:00";
  state.sessions = [
    {
      id: "p",
      title: "Finished programme",
      date: "2026-12-03",
      start: "09:00",
      end: "10:00",
      venue: "Hall",
      needed: 2,
      capacity: 20,
      level: "Beginner",
      headCoachName: "Maya Chen",
    },
  ];
  state.assignments = [
    {
      id: "a",
      sessionId: "p",
      coachId: "c2",
      slots: [{ start: "09:00", end: "10:00" }],
    },
  ];
  expect(attentionTasks(state, "Assistant Coach", "c2", now)).toHaveLength(1);
  expect(attentionTasks(state, "Assistant Coach", "c3", now)).toHaveLength(0);
  expect(
    attentionTasks(state, "Assistant Coach", "c2", "2027-01-01T12:00:00"),
  ).toHaveLength(0);
  expect(attentionTasks(state, "Head Coach", "c2", now)).toHaveLength(1);
  await page.clock.setFixedTime(new Date("2026-12-03T04:00:00Z"));
  await page.addInitScript(
    (s) => localStorage.setItem("coach-calendar-v1", JSON.stringify(s)),
    state,
  );
  await page.goto("/");
  await page.getByLabel("Full name / Coach ID").selectOption("c2");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  const nav = page.getByRole("link", { name: "My sessions", exact: true });
  await expect(nav.locator(".attention-badge")).toHaveText("1");
  await nav.click();
  await page
    .getByRole("link", { name: "Verify attendance", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Finished programme");
  state.drafts.a = {
    slots: state.assignments[0].slots,
    explanation: "",
    verifiedAt: now,
  };
  expect(attentionTasks(state, "Assistant Coach", "c2", now)).toHaveLength(0);
  state.attendance.a = {
    marks: { "09:00-10:00": "Present" },
    savedAt: now,
    notes: "",
  };
  expect(attentionTasks(state, "Head Coach", "c2", now)).toHaveLength(0);
});
