import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
test("programme removal retains cancellation history for both coach roles", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-03T01:00:00Z"));
  const state = seed();
  state.sessions = [
    {
      id: "p",
      title: "Cancelled programme",
      date: "2026-12-05",
      start: "10:00",
      end: "11:00",
      venue: "Hall",
      capacity: 20,
      needed: 2,
      level: "Beginner",
      headCoachName: "Maya Chen",
    },
  ];
  state.assignments = [
    {
      id: "a",
      sessionId: "p",
      coachId: "c2",
      slots: [{ start: "10:00", end: "11:00" }],
    },
  ];
  await page.addInitScript((s) => {
    if (!localStorage.getItem("coach-calendar-v1"))
      localStorage.setItem("coach-calendar-v1", JSON.stringify(s));
  }, state);
  await page.goto("/");
  await page.getByLabel("Full name / Coach ID").selectOption("admin");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.goto("/programmes");
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove programme", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByText("Cancelled programme", { exact: true }),
  ).toHaveCount(0);
  for (const account of ["c2", "head"]) {
    await page.goto("/login");
    await page.getByLabel("Full name / Coach ID").selectOption(account);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.locator("main")).not.toContainText("Cancelled programme");
    await page.goto("/sessions");
    // With nothing to do the page opens on All sessions, where the
    // cancelled session is listed with its reason.
    await expect(
      page.getByRole("tab", { name: "All sessions" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(".session-row")).toContainText(
      "Reason: Cancelled session",
    );
    await expect(
      page.getByRole("link", { name: "Take attendance", exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "View details", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toContainText(
      "Reason: Cancelled session",
    );
    await expect(
      page
        .getByRole("dialog")
        .getByRole("region", { name: "Team session timeline" }),
    ).toHaveCount(0);
  }
});
