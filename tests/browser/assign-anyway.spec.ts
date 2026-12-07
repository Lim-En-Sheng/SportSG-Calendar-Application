import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
test("head coach can add a coach without availability after a warning", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-01T00:00:00Z"));
  const state = seed();
  const session = {
    id: "s1",
    title: "Academy Coaching - Seasonal Programme (Group A)",
    type: "seasonal" as const,
    date: "2026-12-08",
    start: "16:15",
    end: "18:30",
    venue: "Hall",
    capacity: 20,
    needed: 1,
    level: "Beginner",
    headCoachName: "Maya Chen",
  };
  state.sessions = [session, { ...session, id: "s2", date: "2026-12-15" }];
  state.assignments = [];
  state.availability = {};
  state.availabilitySlots = {};
  const coach = state.coaches[0];
  await page.addInitScript(
    (state) => localStorage.setItem("coach-calendar-v1", JSON.stringify(state)),
    state,
  );
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Full name / Coach ID" })
    .selectOption("head");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByRole("link", { name: /Assign coaches/ }).click();
  await page.getByRole("button", { name: "Edit team" }).click();
  await page.getByText(/No availability for these weeks/).click();
  await page.getByRole("checkbox", { name: coach.name }).click();
  const warning = page.getByRole("dialog", { name: `Assign ${coach.name}?` });
  await expect(warning).toContainText(
    "hasn't said they are available for any of these 2 weeks",
  );
  await warning.getByRole("button", { name: "All 2 weeks anyway" }).click();
  await expect(warning).toHaveCount(0);
  await expect(
    page.getByText("Adding every week, available or not"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save team" }).click();
  await expect(
    page.getByRole("row").filter({ hasText: coach.name }),
  ).toContainText(coach.name);
});
