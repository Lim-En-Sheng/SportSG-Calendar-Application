import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
for (const account of ["head", "admin"])
  test(`date arrows skip empty days and stay within month for ${account}`, async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2026-12-03T01:00:00Z"));
    const state = seed();
    for (const [id, date] of [
      ["first", "2026-12-01"],
      ["second", "2026-12-08"],
      ["duplicate", "2026-12-08"],
      ["last", "2026-12-20"],
      ["outside", "2027-01-04"],
    ])
      state.sessions.push({
        id,
        title: id + " programme",
        date,
        start: "09:00",
        end: "10:00",
        venue: "Hall",
        needed: 1,
        capacity: 20,
        level: "Beginner",
        headCoachName: "Maya Chen",
      });
    await page.addInitScript(
      (s) => localStorage.setItem("coach-calendar-v1", JSON.stringify(s)),
      state,
    );
    await page.goto("/");
    await page.getByLabel("Full name / Coach ID").selectOption(account);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    const panel = page.locator(".daily-panel");
    const next = panel.getByRole("button", {
        name: "Next session date",
        exact: true,
      }),
      prev = panel.getByRole("button", {
        name: "Previous session date",
        exact: true,
      });
    await next.click();
    await expect(
      panel.getByRole("heading", {
        name: "Tuesday, 8 December 2026",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      panel.getByText("second programme", { exact: true }),
    ).toBeVisible();
    await expect(
      panel.getByText("duplicate programme", { exact: true }),
    ).toBeVisible();
    await next.click();
    await expect(
      panel.getByRole("heading", {
        name: "Sunday, 20 December 2026",
        exact: true,
      }),
    ).toBeVisible();
    await expect(next).toBeDisabled();
    await prev.click();
    await prev.click();
    await expect(
      panel.getByRole("heading", {
        name: "Tuesday, 1 December 2026",
        exact: true,
      }),
    ).toBeVisible();
    await expect(prev).toBeDisabled();
    await page.getByRole("button", { name: "Next month", exact: true }).click();
    await next.click();
    await expect(
      panel.getByRole("heading", {
        name: "Monday, 4 January 2027",
        exact: true,
      }),
    ).toBeVisible();
    await expect(next).toBeDisabled();
    await expect(prev).toBeDisabled();
    await page.getByRole("button", { name: "Next month", exact: true }).click();
    await expect(next).toBeDisabled();
    await expect(prev).toBeDisabled();
  });
