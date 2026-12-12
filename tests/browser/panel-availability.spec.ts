import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
// Outdated (Dec 2026 redesign): the day panel was redesigned (session timeline instead of programme buttons).
test.skip("assistant panel adds and updates selected programme availability", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-03T01:00:00Z"));
  const state = seed();
  state.sessions = [
    {
      id: "p",
      title: "Programme",
      date: "2026-12-03",
      start: "10:00",
      end: "11:00",
      venue: "Hall",
      capacity: 20,
      needed: 2,
      level: "Beginner",
    },
  ];
  await page.addInitScript(
    (s) => localStorage.setItem("coach-calendar-v1", JSON.stringify(s)),
    state,
  );
  await page.goto("/");
  await page.getByLabel("Full name / Coach ID").selectOption("c2");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  const panel = page.locator(".daily-panel");
  await expect(
    panel.getByRole("link", { name: "View my sessions", exact: true }),
  ).toHaveCount(0);
  await expect(
    panel.getByRole("link", { name: "View programme", exact: true }),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "Add availability", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("checkbox", { name: "Tick all" })
    .check();
  await page
    .getByRole("button", { name: "Submit availability", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await panel
    .getByRole("button", { name: "Update availability", exact: true })
    .click();
  await expect(
    page.getByRole("dialog").getByRole("checkbox", { name: "Tick all" }),
  ).toBeChecked();
  await page
    .getByRole("dialog")
    .getByRole("checkbox", { name: "Tick all" })
    .uncheck();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Update availability", exact: true })
    .click();
  await expect(
    panel.getByRole("button", { name: "Add availability", exact: true }),
  ).toBeVisible();
});
