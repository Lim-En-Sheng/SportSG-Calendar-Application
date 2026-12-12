import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
for (const account of ["head", "admin", "c2", "c5", "c1"]) {
  // Outdated (Dec 2026 redesign): "My sessions" was renamed "Attendance" and the page was redesigned (month view, To confirm / Completed tabs); block counts also changed with the programme-type break rules.
  test.skip(`session details visibility for ${account}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-02T04:00:00Z"));
    const state = seed();
    const date = "2026-12-05";
    state.sessions = [
      {
        id: "p",
        title: "Team session",
        date,
        start: "09:00",
        end: "11:15",
        venue: "Hall",
        capacity: 20,
        needed: 3,
        level: "Beginner",
        headCoachName: "Maya Chen",
      },
    ];
    state.assignments = ["c2", "c3", "c4"].map((coachId) => ({
      id: coachId,
      coachId,
      sessionId: "p",
      slots: [{ start: "09:00", end: "10:00" }],
      cancelled: coachId === "c4",
    }));
    if (account === "c1")
      state.assignments.push({
        id: "cancelled-marcus",
        coachId: "c1",
        sessionId: "p",
        slots: [{ start: "09:00", end: "10:00" }],
        cancelled: true,
      });
    for (const id of ["c1", "c4"]) {
      state.availability[id] = [date];
      state.availabilitySlots ??= {};
      state.availabilitySlots[id] = { p: ["09:00"] };
      state.availabilitySubmissions ??= {};
      state.availabilitySubmissions[id] = { "2026-12": { submittedAt: date } };
    }
    await page.addInitScript(
      (state) =>
        localStorage.setItem("coach-calendar-v1", JSON.stringify(state)),
      state,
    );
    await page.goto("/");
    await page.getByLabel("Full name / Coach ID").selectOption(account);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page
      .getByRole("link", {
        name:
          account === "head"
            ? "My sessions"
            : account === "c2" || account === "c1"
              ? "My sessions"
              : "Programmes",
        exact: true,
      })
      .click();
    if (account === "c1")
      await page
        .getByRole("button", { name: "Cancelled sessions", exact: true })
        .click();
    await page
      .getByRole("button", { name: "View details", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Ryan Coo");
    await expect(dialog).toContainText("Priya Nair");
    await expect(dialog).not.toContainText("Aisyah Rahman");
    if (account === "c1") {
      await expect(dialog).toContainText("Reason: Unassigned to the session");
      await expect(
        dialog.getByRole("heading", { name: "Current team", exact: true }),
      ).toBeVisible();
    } else {
      await expect(dialog).not.toContainText(
        "Reason: Unassigned to the session",
      );
      await expect(
        dialog.getByRole("heading", { name: "Current team", exact: true }),
      ).toHaveCount(0);
    }
    const timeline = dialog.getByRole("region", {
      name: "Team session timeline",
    });
    if (account === "c5") await expect(timeline).toHaveCount(0);
    else {
      await expect(timeline).toBeVisible();
      await expect(
        timeline.locator(".timeline-row:not(.timeline-break)"),
      ).toHaveCount(2);
      await expect(dialog.locator(".coach-list")).toHaveCount(0);
      if (account === "c2" || account === "c1") {
        await expect(timeline).not.toContainText("Marcus Tan");
        await expect(timeline.locator(".timeline-available")).toHaveCount(0);
      } else await expect(timeline).toContainText("Marcus Tan");
    }
  });
}
