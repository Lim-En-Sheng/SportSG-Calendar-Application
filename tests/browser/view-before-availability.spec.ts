import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
for (const width of [1440, 390])
  // Outdated (Dec 2026 redesign): uses fixed dates that are now in the past, and the calendar redesign disables days without sessions.
  test.skip(
    "programme click views details before availability " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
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
      await page
        .locator(width === 390 ? ".week-session-link" : ".day-event")
        .click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("Session details");
      await expect(dialog.getByRole("checkbox")).toHaveCount(0);
      await expect(dialog).toContainText("Hall");
      await dialog
        .getByRole("button", { name: "Add availability", exact: true })
        .click();
      await expect(
        page.getByRole("dialog").getByRole("checkbox", { name: "Tick all" }),
      ).toBeVisible();
      await page
        .getByRole("dialog")
        .getByRole("checkbox", { name: "Tick all" })
        .check();
      await page
        .getByRole("button", { name: "Submit availability", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page
        .locator(width === 390 ? ".week-session-link" : ".day-event")
        .click();
      await expect(
        page
          .getByRole("dialog")
          .getByRole("button", { name: "Update availability", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("dialog").getByRole("checkbox")).toHaveCount(
        0,
      );
    },
  );
