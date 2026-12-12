import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
for (const account of ["head", "c2"])
  // Outdated (Dec 2026 redesign): "My sessions" was renamed "Attendance" and the page was redesigned (month view, To confirm / Completed tabs).
  test.skip(`session month controls for ${account}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-03T01:00:00Z"));
    const state = seed();
    for (const [id, date] of [
      ["dec", "2026-12-05"],
      ["jan", "2027-01-05"],
      ["past", "2026-11-05"],
    ]) {
      state.sessions.push({
        id,
        title: id + " programme",
        date,
        start: "09:00",
        end: "10:00",
        venue: "Hall",
        capacity: 20,
        needed: 1,
        level: "Beginner",
        headCoachName: "Maya Chen",
      });
      state.assignments.push({
        id,
        sessionId: id,
        coachId: "c2",
        slots: [{ start: "09:00", end: "10:00" }],
      });
    }
    await page.addInitScript(
      (s) => localStorage.setItem("coach-calendar-v1", JSON.stringify(s)),
      state,
    );
    await page.goto("/");
    await page.getByLabel("Full name / Coach ID").selectOption(account);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page
      .getByRole("link", {
        name: account === "head" ? "My sessions" : "My sessions",
        exact: true,
      })
      .click();
    await expect(
      page.getByText("dec programme", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("jan programme", { exact: true })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Next month", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "January 2027", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("jan programme", { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByText("jan programme", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Current month", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Previous month", exact: true })
      .click();
    await page.getByRole("button", { name: "Completed", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "November 2026", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "past programme", exact: true }),
    ).toBeVisible();
    await page.goto("/sessions?session=jan");
    await expect(
      page.getByRole("heading", { name: "January 2027", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("jan programme", { exact: true }),
    ).toBeVisible();
  });
