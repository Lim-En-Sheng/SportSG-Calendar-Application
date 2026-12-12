import { test, expect } from "@playwright/test";
for (const [account, routes] of [
  [
    "admin",
    [
      "/calendar",
      "/programmes",
      "/coaches",
      "/reports",
      "/reports?sheet=deployment",
      "/reports?sheet=differences",
      "/reports?sheet=final",
      "/reports?month=",
      "/reports?month=2026-13",
      "/reports?month=invalid&sheet=deployment",
    ],
  ],
  [
    "head",
    [
      "/calendar",
      "/sessions",
      "/programmes",
      "/coaches",
      "/attendance/missing",
    ],
  ],
  ["c2", ["/calendar", "/sessions", "/programmes", "/timesheet"]],
] as const) {
  test(`empty pages and direct links for ${account}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await page.getByLabel("Full name / Coach ID").selectOption(account);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    for (const route of routes) {
      await page.goto(route);
      await expect(
        page.getByRole("navigation", { name: "Primary navigation" }),
        route,
      ).toBeVisible();
      expect(errors, route).toEqual([]);
      // Outdated (Dec 2026 redesign): the Timesheet page was merged into
      // Attendance, so /timesheet now redirects there.
      // if (route === "/timesheet") {
      //   await page.getByLabel("Month", { exact: true }).fill("");
      //   await expect(
      //     page.getByRole("heading", { name: "Verify my worked hours" }),
      //   ).toBeVisible();
      // }
    }
  });
}
