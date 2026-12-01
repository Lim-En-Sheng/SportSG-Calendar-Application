import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
test("HC tabs and AC attendance confirmation only requests a reason after mismatch", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-01T06:00:00Z"));
  const state = seed();
  state.sessions.push({
    id: "p",
    title: "Attendance session",
    date: "2026-12-01",
    start: "09:00",
    end: "11:30",
    venue: "Hall",
    capacity: 20,
    needed: 2,
    level: "Beginner",
  });
  state.assignments.push({
    id: "a",
    sessionId: "p",
    coachId: "c2",
    slots: [
      { start: "09:00", end: "10:00" },
      { start: "10:15", end: "11:15" },
    ],
  });
  state.attendance.a = {
    marks: { "09:00-10:00": "Present", "10:15-11:15": "Absent" },
    savedAt: "2026-12-01T11:30:00+08:00",
    notes: "",
  };
  await page.addInitScript((state) => {
    if (!localStorage.getItem("coach-calendar-v1"))
      localStorage.setItem("coach-calendar-v1", JSON.stringify(state));
  }, state);
  async function login(id: string) {
    if(page.url() !== "about:blank") await page.evaluate(()=>sessionStorage.removeItem("coach-calendar-signed-in"));
    await page.goto("/");
    await page
      .getByRole("combobox", { name: "Full name / Coach ID" })
      .selectOption(id);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  }
  await login("head");
  await page.getByRole("link", { name: "My programmes", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pending", exact: true }),
  ).toHaveCount(0);
  for (const name of ["Assigned", "Completed", "Cancelled"])
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  await login("c2");
  await page.getByRole("link", { name: "My sessions", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pending", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Verify worked hours", exact: true })
    .click();
  await page.getByRole("button", { name: "Review hours", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("textarea")).toHaveCount(0);
  await expect(dialog.getByLabel("Start time", { exact: true })).toHaveCount(1);
  await expect(dialog.getByLabel("End time", { exact: true })).toHaveValue(
    "10:00",
  );
  await dialog.getByRole("checkbox").check();
  await dialog
    .getByRole("button", { name: "Verify these hours", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Review hours", exact: true }).click();
  await dialog.getByLabel("End time", { exact: true }).fill("09:30");
  await expect(dialog.locator("textarea")).toHaveCount(0);
  await dialog.getByRole("checkbox").check();
  await dialog
    .getByRole("button", { name: "Verify these hours", exact: true })
    .click();
  await expect(
    dialog.getByLabel("Reason for different attended timeslots (required)"),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", {
      name: "Submit reason and verify",
      exact: true,
    }),
  ).toBeDisabled();
  let draft = await page.evaluate(
    () => JSON.parse(localStorage.getItem("coach-calendar-v1")!).drafts.a,
  );
  expect(draft.slots).toEqual([{ start: "09:00", end: "10:00" }]);
  expect(draft.explanation).toBe("");
  await dialog
    .getByLabel("Reason for different attended timeslots (required)")
    .fill("I left at 09:30.");
  await dialog
    .getByRole("button", { name: "Submit reason and verify", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  draft = await page.evaluate(
    () => JSON.parse(localStorage.getItem("coach-calendar-v1")!).drafts.a,
  );
  expect(draft.slots).toEqual([{ start: "09:00", end: "09:30" }]);
  expect(draft.explanation).toBe("I left at 09:30.");
});
