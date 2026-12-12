import { test, expect } from "@playwright/test";
test("CSV import: No break = Yes runs a session straight through", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-01T00:00:00Z"));
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Full name / Coach ID" })
    .selectOption("admin");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByRole("link", { name: "Programmes", exact: true }).click();
  await page
    .getByRole("button", { name: "Import programmes", exact: true })
    .click();
  const csv = [
    "Programme name,Date,Programme type,Start time,End time,No break,Location,Participant capacity,Coaches needed,Level,Head coach name",
    "Girls Only Group A,2027-01-09,Academy Coaching - Girls Only Seasonal Programme,13:00,15:00,Yes,Hall,20,2,Beginner,Maya Chen",
    "Girls Only Group B,2027-01-16,Academy Coaching - Girls Only Seasonal Programme,13:00,15:00,,Hall,20,2,Beginner,Maya Chen",
  ].join("\n");
  await page.locator("input[type=file]").setInputFiles({
    name: "programmes.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  const straight = page.getByRole("row").filter({ hasText: "Group A" });
  await expect(straight).toContainText("No break");
  await expect(straight).not.toContainText("The last block is only");
  // Without "No break", the usual 15-minute break leaves a short last block.
  const usual = page.getByRole("row").filter({ hasText: "Group B" });
  await expect(usual).toContainText("The last block is only 45 min");
  await expect(page.getByText("1 with times to check")).toBeVisible();
});
