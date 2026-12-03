import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
for (const account of ["head", "admin", "c2"])
  test(`responsive review ${account}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-03T01:00:00Z"));
    const state = seed();
    state.sessions = [
      {
        id: "p",
        title: "Basketball coaching programme with a longer descriptive title",
        date: "2026-12-03",
        start: "10:00",
        end: "12:15",
        venue: "Community sports hall",
        capacity: 20,
        needed: 3,
        level: "Beginner",
        headCoachName: "Maya Chen",
      },
    ];
    await page.addInitScript(
      (s) => localStorage.setItem("coach-calendar-v1", JSON.stringify(s)),
      state,
    );
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await page.getByLabel("Full name / Coach ID").selectOption(account);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const route of [
        "/calendar",
        "/programmes",
        account === "admin" ? "/reports" : "/sessions",
      ]) {
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          `${route} at ${width}`,
        ).toBe(true);
        await page.screenshot({
          path: `test-results/review-${account}-${route.slice(1)}-${width}.png`,
          fullPage: true,
        });
      }
    }
    await page.goto("/calendar");
    await page.getByRole("button", { name: "Next week", exact: true }).click();
    await expect(page.locator(".timeline-date-navigation h2")).toContainText(
      "7 December 2026",
    );
    expect(errors).toEqual([]);
  });
