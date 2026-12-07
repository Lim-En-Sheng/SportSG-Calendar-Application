import { test, expect } from "@playwright/test";
test("Admin repeats a programme every Tuesday for a number of sessions", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-01T00:00:00Z"));
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Full name / Coach ID" })
    .selectOption("admin");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByRole("link", { name: "Programmes", exact: true }).click();
  await page.getByRole("button", { name: "Add programme" }).click();
  await page
    .getByRole("combobox", { name: "Head coach *" })
    .selectOption("Maya Chen");
  await page
    .getByLabel("Programme name *", { exact: true })
    .fill("Brand new programme");
  await expect(
    page.getByText("New programme name: it will be added"),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Programme type *" })
    .selectOption({ label: "Academy Admin Hours" });
  await page.getByLabel("Location *", { exact: true }).fill("Brand new hall");
  await expect(page.getByText("New location: it will be added")).toBeVisible();
  await page.getByLabel("Date *", { exact: true }).fill("2027-01-05");
  await page.getByLabel("Start time *").fill("16:00");
  await page.getByLabel("End time *").fill("17:00");
  await page.getByRole("combobox", { name: "Repeat" }).selectOption("custom");
  await page.getByRole("checkbox", { name: "Repeat on Thu" }).check();
  await page.getByRole("spinbutton", { name: "Number of sessions" }).fill("4");
  await expect(
    page.getByText("4 sessions: Tue 5 Jan, Thu 7 Jan, Tue 12 Jan, Thu 14 Jan"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create programme" }).click();
  await expect(
    page.getByRole("cell", { name: /^Brand new programme/ }),
  ).toHaveCount(4);
});
