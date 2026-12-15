import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
test("head coach week plan shows who is on each block and what is short", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T01:00:00Z"));
  const state = seed();
  const base = {
    venue: "Hall",
    capacity: 20,
    level: "Beginner",
    headCoachName: "Maya Chen",
  };
  state.sessions = [
    {
      ...base,
      id: "dc",
      title: "Development Centre (DC) Training",
      type: "dc" as const,
      date: "2026-12-09",
      start: "09:00",
      end: "12:15",
      needed: 2,
    },
    {
      ...base,
      id: "school",
      title: "School Programme",
      type: "school" as const,
      date: "2026-12-12",
      start: "14:00",
      end: "16:00",
      needed: 1,
    },
    // Next week: not on this week's plan.
    {
      ...base,
      id: "later",
      title: "Later Programme",
      type: "school" as const,
      date: "2026-12-16",
      start: "14:00",
      end: "16:00",
      needed: 1,
    },
  ];
  state.assignments = [
    {
      id: "a1",
      sessionId: "dc",
      coachId: "c1",
      slots: [
        { start: "09:00", end: "10:30" },
        { start: "10:45", end: "12:15" },
      ],
    },
    {
      id: "a2",
      sessionId: "dc",
      coachId: "c2",
      slots: [{ start: "09:00", end: "10:30" }],
    },
    {
      id: "a3",
      sessionId: "school",
      coachId: "c3",
      slots: [{ start: "14:00", end: "15:00" }],
    },
  ];
  state.requests = [
    {
      id: "r1",
      assignmentId: "a3",
      originalSlots: [{ start: "14:00", end: "15:00" }],
      requestedSlots: [],
      reason: "Exams",
      status: "Pending",
    },
  ];
  await page.addInitScript(
    (state) => localStorage.setItem("coach-calendar-v1", JSON.stringify(state)),
    state,
  );
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Full name / Coach ID" })
    .selectOption("head");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.goto("/calendar?date=2026-12-09");
  await page.getByRole("tab", { name: "Week plan" }).click();
  await expect(page).toHaveURL(/view=week/);
  const plan = page.getByRole("region", { name: "Week plan" });
  await expect(plan).toContainText("7 Dec – 13 Dec 2026");
  await expect(plan).toContainText(
    "2 sessions this week · 2 still need coaches",
  );
  const dc = plan.getByRole("article", { name: /Development Centre/ });
  // DC: two 1.5 h blocks with a break; the second block is one coach short.
  const blocksList = dc.getByRole("listitem");
  await expect(blocksList.nth(0)).toContainText("09:00–10:30");
  await expect(blocksList.nth(0)).toContainText("Marcus Tan");
  await expect(blocksList.nth(0)).toContainText("Ryan Coo");
  await expect(blocksList.nth(1)).toContainText("10:45–12:15");
  await expect(blocksList.nth(1)).toContainText("Marcus Tan");
  await expect(blocksList.nth(1)).toContainText("1 more needed");
  // School: hour blocks; one coach on the first, asking to be taken off.
  const school = plan.getByRole("article", { name: /School Programme/ });
  await expect(school.getByRole("listitem").nth(0)).toContainText(
    "Priya Nair · asked off",
  );
  await expect(school.getByRole("listitem").nth(1)).toContainText(
    "1 more needed",
  );
  await expect(plan).not.toContainText("Later Programme");
  await plan.getByRole("button", { name: "Next week" }).click();
  await expect(plan).toContainText("Later Programme");
  await plan.getByRole("button", { name: "Later Programme" }).click();
  await expect(
    page.getByRole("dialog", { name: "Session details" }),
  ).toBeVisible();
});
