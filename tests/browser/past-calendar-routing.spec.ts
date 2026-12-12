import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
for (const account of ["c2", "c3", "head", "admin"])
  // Outdated (Dec 2026 redesign): clicking a calendar session now opens its details instead of jumping to the Completed tab.
  test.skip("past calendar session routing " + account, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-03T06:00:00Z"));
    const state = seed();
    state.sessions = [
      {
        id: "past",
        title: "Finished programme",
        date: "2026-12-03",
        start: "09:00",
        end: "10:00",
        venue: "Hall",
        capacity: 20,
        needed: 2,
        level: "Beginner",
        headCoachName: "Maya Chen",
      },
    ];
    state.assignments = [
      {
        id: "a",
        sessionId: "past",
        coachId: "c2",
        slots: [{ start: "09:00", end: "10:00" }],
      },
    ];
    await page.addInitScript(
      (s) => localStorage.setItem("coach-calendar-v1", JSON.stringify(s)),
      state,
    );
    await page.goto("/");
    await page.getByLabel("Full name / Coach ID").selectOption(account);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page
      .locator(".day-event")
      .getByText("Finished programme", { exact: true })
      .click();
    if (account === "c2" || account === "head") {
      await expect(page).toHaveURL(/sessions\?tab=Completed/);
      await expect(
        page.getByRole("button", { name: "Completed", exact: true }),
      ).toHaveClass(/primary/);
    } else await expect(page).toHaveURL(/programmes\?session=past/);
    await expect(
      page
        .locator(
          account === "c2" || account === "head" ? ".session-row" : "table",
        )
        .getByText("Finished programme", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
