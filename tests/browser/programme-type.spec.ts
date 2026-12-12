import { test, expect } from "@playwright/test";
test("programme type shows the coaching blocks and warns on a short last block", async ({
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
    .getByLabel("Programme name *", { exact: true })
    .fill("Academy Coaching - Seasonal Programme");
  // The type follows the name until chosen.
  const type = page.getByRole("combobox", { name: "Programme type *" });
  await expect(type).toHaveValue("Academy Coaching - Seasonal Programme");
  await type.fill("Academy Coaching - DC Programme");
  await page.getByLabel("Start time *").fill("09:00");
  await page.getByLabel("End time *").fill("12:00");
  await expect(page.locator(".block-preview")).toContainText(
    "1.5-hour blocks with a 15-minute unpaid break between",
  );
  await expect(
    page.getByText("The last block is only 1 h 15 min"),
  ).toBeVisible();
  await page.getByLabel("End time *").fill("12:15");
  await expect(page.locator(".block-preview")).toContainText(
    "09:00–10:30 · break · 10:45–12:15 = 3 h paid",
  );
  await expect(page.getByText("The last block is only")).toHaveCount(0);
});

test("saving times that don't fit the blocks asks for OK first", async ({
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
    .fill("Academy Coaching - Seasonal Programme (Group Z)");
  await page.getByLabel("Location *", { exact: true }).fill("Bishan Stadium");
  await page.getByLabel("Date *", { exact: true }).fill("2026-12-10");
  await page.getByLabel("Start time *").fill("16:15");
  await page.getByLabel("End time *").fill("18:00");
  await page.getByRole("button", { name: "Create programme" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Times don't fit the blocks evenly",
  });
  await expect(dialog).toContainText("The last block is only 30 min");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Create programme" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create programme" }).click();
  await dialog.getByRole("button", { name: "Save anyway" }).click();
  await expect(
    page.getByRole("cell", {
      name: /^Academy Coaching - Seasonal Programme \(Group Z\)/,
    }),
  ).toHaveCount(1);
});

test("Admin types a new programme type and uses it straight away", async ({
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
    .fill("Adult Group A");
  await page
    .getByRole("combobox", { name: "Programme type *" })
    .fill("Academy Coaching - Adult Programme");
  await expect(
    page.getByText("New programme type: set its blocks"),
  ).toBeVisible();
  await page
    .getByLabel("Block length (new type)")
    .selectOption({ label: "2 hours" });
  await page
    .getByLabel("Unpaid break between blocks (new type)")
    .selectOption({ label: "30 minutes" });
  await page.getByLabel("Location *", { exact: true }).fill("Bishan Stadium");
  await page.getByLabel("Date *", { exact: true }).fill("2026-12-10");
  await page.getByLabel("Start time *").fill("09:00");
  await page.getByLabel("End time *").fill("13:30");
  await expect(page.locator(".block-preview")).toContainText(
    "2-hour blocks with a 30-minute unpaid break between",
  );
  await expect(page.locator(".block-preview")).toContainText(
    "09:00–11:00 · break · 11:30–13:30 = 4 h paid",
  );
  await page.getByRole("button", { name: "Create programme" }).click();
  await expect(page.getByRole("cell", { name: /^Adult Group A/ })).toHaveCount(
    1,
  );
  await expect(page.locator(".programme-legend")).toContainText(
    "Academy Coaching - Adult Programme",
  );
  // The new type is now in the list for the next programme.
  await page.getByRole("button", { name: "Add programme" }).click();
  await expect(
    page.locator(
      '#programme-types option[value="Academy Coaching - Adult Programme"]',
    ),
  ).toHaveCount(1);
});

test("a Girls Only session can run straight through without its break", async ({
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
    .getByLabel("Programme name *", { exact: true })
    .fill("Academy Coaching - Girls Only Seasonal Programme");
  await page.getByLabel("Start time *").fill("13:00");
  await page.getByLabel("End time *").fill("15:00");
  await expect(page.locator(".block-preview")).toContainText(
    "13:00–14:00 · break · 14:15–15:00",
  );
  await expect(page.getByText("The last block is only 45 min")).toBeVisible();
  await page
    .getByRole("checkbox", { name: "No break this session (straight through)" })
    .check();
  await expect(page.locator(".block-preview")).toContainText(
    "13:00–14:00 · 14:00–15:00 = 2 h paid",
  );
  await expect(page.getByText("The last block is only")).toHaveCount(0);
});
