import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
test("assistant coach asks to be taken off a day and all later days", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-01T00:00:00Z"));
  const state = seed();
  const base = {
    title: "Academy Coaching - Seasonal Programme (Group A)",
    type: "seasonal" as const,
    start: "16:15",
    end: "18:30",
    venue: "Hall",
    capacity: 20,
    needed: 1,
    level: "Beginner",
    headCoachName: "Maya Chen",
  };
  const dates = ["2026-12-08", "2026-12-15", "2026-12-22"];
  state.sessions = dates.map((date, i) => ({ ...base, id: `s${i}`, date }));
  state.assignments = dates.map((_, i) => ({
    id: `a${i}`,
    sessionId: `s${i}`,
    coachId: "c2",
    slots: [
      { start: "16:15", end: "17:15" },
      { start: "17:30", end: "18:30" },
    ],
  }));
  state.requests = [];
  await page.addInitScript(
    (state) => localStorage.setItem("coach-calendar-v1", JSON.stringify(state)),
    state,
  );
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Full name / Coach ID" })
    .selectOption("c2");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page
    .getByRole("link", { name: "Programmes & Availability", exact: true })
    .click();
  await page.getByRole("button", { name: "Can't make it" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Can't make it" });
  await dialog
    .getByRole("checkbox", { name: /Also for all my later days/ })
    .check();
  await dialog.getByLabel("Reason *").fill("Exams this month");
  await dialog.getByRole("button", { name: "Send for 3 days" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Can't make it" })).toHaveCount(
    0,
  );
  await expect(
    page.getByText("Change requested · waiting for head coach"),
  ).toHaveCount(3);
});

test("Can't make it from the Calendar and every upcoming day on Attendance", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-01T00:00:00Z"));
  const state = seed();
  const base = {
    title: "Academy Coaching - Seasonal Programme (Group A)",
    type: "seasonal" as const,
    start: "16:15",
    end: "18:30",
    venue: "Hall",
    capacity: 20,
    needed: 1,
    level: "Beginner",
    headCoachName: "Maya Chen",
  };
  // Upcoming days across two months.
  const dates = ["2026-12-08", "2026-12-15", "2027-01-05"];
  state.sessions = dates.map((date, i) => ({ ...base, id: `s${i}`, date }));
  state.assignments = dates.map((_, i) => ({
    id: `a${i}`,
    sessionId: `s${i}`,
    coachId: "c2",
    slots: [{ start: "16:15", end: "17:15" }],
  }));
  state.requests = [];
  await page.addInitScript(
    (state) => localStorage.setItem("coach-calendar-v1", JSON.stringify(state)),
    state,
  );
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Full name / Coach ID" })
    .selectOption("c2");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  // Attendance lists every upcoming day in one place, across months.
  await page.goto("/sessions");
  await expect(
    page
      .locator("section", {
        has: page.getByRole("heading", { name: "Coming up" }),
      })
      .getByRole("button", { name: "Can't make it" }),
  ).toHaveCount(3);
  // The Calendar day panel has the button too.
  await page.goto("/calendar?date=2026-12-15");
  await page
    .locator(".daily-panel")
    .getByRole("button", { name: /Can't make it/ })
    .click();
  const dialog = page.getByRole("dialog", { name: "Can't make it" });
  await expect(dialog).toContainText("15 Dec 2026");
  await dialog.getByLabel("Reason *").fill("Family event");
  await dialog.getByRole("button", { name: "Send to head coach" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".daily-panel")).toContainText(
    "change requested · waiting for head coach",
  );
});
