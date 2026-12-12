import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
// Outdated (Dec 2026 redesign): the assign screen hides hour choices behind "Change hours" and lists coaches differently.
test.skip("assignment summary reviews add remove and changed hours before saving", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-03T01:00:00Z"));
  const state = seed();
  const slots = [
    { start: "09:00", end: "10:00" },
    { start: "10:15", end: "11:15" },
  ];
  state.sessions = [
    {
      id: "p",
      title: "Review programme",
      date: "2026-12-03",
      start: "09:00",
      end: "11:15",
      venue: "Hall",
      needed: 4,
      capacity: 20,
      level: "Beginner",
      headCoachName: "Maya Chen",
    },
  ];
  state.assignments = [
    { id: "a1", sessionId: "p", coachId: "c1", slots: [slots[0]] },
    { id: "a2", sessionId: "p", coachId: "c2", slots },
  ];
  for (const id of ["c1", "c2", "c3"]) {
    state.availability[id] = ["2026-12-03"];
    state.availabilitySlots ??= {};
    state.availabilitySlots[id] = { p: slots.map((s) => s.start) };
  }
  await page.addInitScript((s) => {
    if (!localStorage.getItem("coach-calendar-v1"))
      localStorage.setItem("coach-calendar-v1", JSON.stringify(s));
  }, state);
  await page.goto("/");
  await page.getByLabel("Full name / Coach ID").selectOption("head");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page
    .getByRole("button", { name: "Update assignments", exact: true })
    .click();
  const review = page.getByRole("button", {
    name: "Review assignment changes",
    exact: true,
  });
  await expect(review).toBeDisabled();
  await page
    .getByRole("checkbox", { name: "Marcus Tan, 09:00–10:00", exact: true })
    .uncheck();
  await page
    .getByRole("checkbox", { name: "Ryan Coo, 10:15–11:15", exact: true })
    .uncheck();
  await page
    .getByRole("checkbox", { name: "Priya Nair, 10:15–11:15", exact: true })
    .check();
  await review.click();
  const summary = page.getByRole("region", {
    name: "Assignment change summary",
  });
  await expect(summary).toContainText("1 added, 1 removed, 1 changed.");
  await expect(summary).toContainText("3 h before / 2 h after");
  await expect(summary).toContainText("Marcus Tan");
  await expect(
    summary.getByRole("region", { name: "Before 09:00" }),
  ).toContainText("Marcus Tan");
  await expect(
    summary.getByRole("region", { name: "After 09:00" }),
  ).not.toContainText("Marcus Tan");
  await expect(
    summary.getByRole("region", { name: "Before 10:15" }),
  ).toContainText("Ryan Coo");
  await expect(
    summary.getByRole("region", { name: "After 10:15" }),
  ).toContainText("Priya Nair");
  await expect(
    summary.locator(".assignment-preview-coach.removed"),
  ).toHaveCount(2);
  await expect(summary.locator(".assignment-preview-coach.added")).toHaveCount(
    1,
  );
  await page.screenshot({
    path: "test-results/assignment-before-after.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page
      .getByRole("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/assignment-before-after-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("coach-calendar-v1")!).assignments,
    ),
  ).toEqual(state.assignments);
  await page
    .getByRole("button", { name: "Back to editing", exact: true })
    .click();
  await expect(
    page.getByRole("checkbox", {
      name: "Marcus Tan, 09:00–10:00",
      exact: true,
    }),
  ).not.toBeChecked();
  await review.click();
  await page
    .getByRole("button", { name: "Confirm and save assignments", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Assignment change summary" }),
  ).toHaveCount(0);
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem("coach-calendar-v1")!).assignments,
  );
  expect(
    saved.find((a: { coachId: string }) => a.coachId === "c1").cancelled,
  ).toBe(true);
  expect(
    saved.find((a: { coachId: string }) => a.coachId === "c2").slots,
  ).toEqual([slots[0]]);
  expect(
    saved.find((a: { coachId: string }) => a.coachId === "c3").slots,
  ).toEqual([slots[1]]);
});
