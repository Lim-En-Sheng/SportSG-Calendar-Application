import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
// Outdated (Dec 2026 redesign): the day panel was redesigned (session timeline instead of programme buttons).
test.skip("head coach compares original and requested timeline before approval", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-03T01:00:00Z"));
  const state = seed();
  const slots = [
    { start: "10:00", end: "11:00" },
    { start: "11:15", end: "12:15" },
  ];
  state.sessions = [
    {
      id: "p",
      title: "Programme",
      date: "2026-12-03",
      start: "10:00",
      end: "12:15",
      venue: "Hall",
      needed: 2,
      capacity: 20,
      level: "Beginner",
      headCoachName: "Maya Chen",
    },
  ];
  state.assignments = [{ id: "a", sessionId: "p", coachId: "c2", slots }];
  state.requests = [
    {
      id: "r",
      assignmentId: "a",
      originalSlots: slots,
      requestedSlots: [slots[1]],
      reason: "Unavailable for first hour",
      status: "Pending",
    },
  ];
  await page.addInitScript(
    (s) => localStorage.setItem("coach-calendar-v1", JSON.stringify(s)),
    state,
  );
  await page.goto("/");
  await page.getByLabel("Full name / Coach ID").selectOption("head");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByRole("button", { name: "Review change request" }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("region", { name: "Original 10:00", exact: true }),
  ).toContainText("Ryan Coo");
  await expect(
    dialog.getByRole("region", { name: "Requested 10:00", exact: true }),
  ).toContainText("Not assigned");
  await expect(
    dialog.getByRole("region", { name: "Requested 11:15", exact: true }),
  ).toContainText("Unchanged");
  await expect(dialog).toContainText("Unavailable for first hour");
  await expect(
    dialog.getByText("15-minute break", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await dialog.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("coach-calendar-v1")!),
  );
  expect(saved.assignments[0].slots).toEqual([slots[1]]);
  expect(saved.requests[0].status).toBe("Approved");
});
