import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
test("home Head Coach sees their coaches booked by another Head Coach", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-01T00:00:00Z"));
  const state = seed();
  const session = {
    id: "other",
    title: "Seasonal Group B",
    date: "2026-12-08",
    start: "09:00",
    end: "11:15",
    venue: "Hall",
    capacity: 20,
    needed: 2,
    level: "Advanced",
    headCoachName: "Someone Else",
  };
  state.sessions = [session, { ...session, id: "other-2", date: "2026-12-15" }];
  const coach = state.coaches.find((c) => c.id === "c2")!;
  coach.headCoaches = ["Maya Chen"];
  state.assignments = ["other", "other-2"].map((sessionId) => ({
    id: `a-${sessionId}`,
    sessionId,
    coachId: "c2",
    slots: [{ start: "09:00", end: "10:00" }],
  }));
  await page.addInitScript(
    (state) => localStorage.setItem("coach-calendar-v1", JSON.stringify(state)),
    state,
  );
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Full name / Coach ID" })
    .selectOption("head");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByRole("link", { name: /Assign coaches/ }).click();
  await page.getByRole("button", { name: /To do/ }).click();
  const card = page
    .locator(".card")
    .filter({ hasText: "Your coaches booked by other Head Coaches" });
  await expect(card).toContainText(
    `${coach.name} · Seasonal Group B with Someone Else · 2 sessions from 8 Dec`,
  );
});

test("Admin sets who an assistant coach reports to", async ({ page }) => {
  const state = seed();
  const coach = state.coaches[0];
  await page.addInitScript(
    (state) => localStorage.setItem("coach-calendar-v1", JSON.stringify(state)),
    state,
  );
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Full name / Coach ID" })
    .selectOption("admin");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByRole("link", { name: "Coaches", exact: true }).click();
  const add = page.getByRole("combobox", {
    name: `Add head coach for ${coach.name}`,
  });
  await add.selectOption("Maya Chen");
  const row = page.getByRole("row").filter({ hasText: coach.name });
  await expect(row).toContainText("Maya Chen");
  const second = await add.locator("option").nth(1).textContent();
  await add.selectOption(second!);
  await expect(row).toContainText(second!);
  await page
    .getByRole("button", { name: `Remove Maya Chen for ${coach.name}` })
    .click();
  await expect(row.locator(".chip")).not.toContainText(["Maya Chen"]);
  await expect(row.locator(".chip")).toHaveCount(1);
  await page
    .getByRole("combobox", { name: "Reports to" })
    .selectOption(second!);
  await expect(
    page.getByRole("row").filter({ hasText: coach.name }),
  ).toBeVisible();
});
