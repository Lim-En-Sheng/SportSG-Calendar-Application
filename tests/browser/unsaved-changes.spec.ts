import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
test("unsaved attendance blocks navigation, back and refresh until saved or discarded", async ({
  page,
}) => {
  const state = seed();
  state.sessions = [
    {
      id: "p",
      title: "Programme",
      date: "2026-12-03",
      start: "09:00",
      end: "10:00",
      venue: "Hall",
      needed: 1,
      capacity: 20,
      level: "Beginner",
      headCoachName: "Maya Chen",
    },
  ];
  state.assignments = [
    {
      id: "a",
      sessionId: "p",
      coachId: "c2",
      slots: [{ start: "09:00", end: "10:00" }],
    },
  ];
  await page.clock.setFixedTime(new Date("2026-12-03T02:00:00Z"));
  await page.addInitScript((s) => {
    if (!localStorage.getItem("coach-calendar-v1"))
      localStorage.setItem("coach-calendar-v1", JSON.stringify(s));
  }, state);
  await page.goto("/");
  await page.getByLabel("Full name / Coach ID").selectOption("head");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page
    .getByRole("link", { name: "Take attendance", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Ryan Coo 09:00-10:00 Present", exact: true })
    .click();
  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("link", { name: "Calendar", exact: true }).click();
  await expect(page).toHaveURL(/attendance/);
  await expect(
    page.getByRole("button", {
      name: "Ryan Coo 09:00-10:00 Present",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    await page.evaluate(() => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    }),
  ).toBe(true);
  page.once("dialog", (d) => d.dismiss());
  await page.goBack();
  await expect(page).toHaveURL(/attendance/);
  await page
    .getByRole("button", { name: "Save attendance", exact: true })
    .click();
  await expect(
    page.getByText("Attendance saved", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    }),
  ).toBe(false);
  await page.getByRole("link", { name: "Calendar", exact: true }).click();
  await expect(page).toHaveURL(/calendar/);
});
test("programme close and Escape preserve edits unless discard is confirmed", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Full name / Coach ID").selectOption("admin");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.goto("/programmes?add=1");
  const modal = page.getByRole("dialog");
  await page
    .getByLabel("Programme name *", { exact: true })
    .fill("Unsaved programme");
  page.once("dialog", (d) => d.dismiss());
  await modal
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await expect(modal).toBeVisible();
  await expect(
    page.getByLabel("Programme name *", { exact: true }),
  ).toHaveValue("Unsaved programme");
  page.once("dialog", (d) => d.dismiss());
  await page.keyboard.press("Escape");
  await expect(modal).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await modal.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(modal).toHaveCount(0);
});
