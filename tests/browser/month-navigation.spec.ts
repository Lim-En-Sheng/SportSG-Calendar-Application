import { test, expect } from "@playwright/test";
for (const account of ["c2", "head", "admin"]) {
  test(`month navigation remains visible for ${account}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.setFixedTime(new Date("2026-12-02T04:00:00Z"));
    await page.goto("/");
    await page.getByLabel("Full name / Coach ID").selectOption(account);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.getByRole("button", { name: "Next month", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "January 2027", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("No programmes on this date.", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Previous month", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "December 2026", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Previous month", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "November 2026", exact: true }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });
}
