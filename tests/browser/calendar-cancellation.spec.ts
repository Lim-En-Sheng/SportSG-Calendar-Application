import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
for (const replacement of [true, false])
  test(`calendar distinguishes programme status from cancelled assignment: replacement=${replacement}`, async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2026-12-06T06:00:00Z"));
    const s = seed();
    const old = {
      id: "old",
      title: "Old programme",
      date: "2026-12-08",
      start: "09:00",
      end: "11:00",
      venue: "Hall",
      capacity: 20,
      needed: 5,
      level: "Beginner",
      cancelled: true,
    };
    s.sessions = [
      old,
      {
        ...old,
        id: replacement ? "new" : "active",
        title: "Active programme",
        cancelled: false,
      },
    ];
    s.assignments = [
      {
        id: "cancelled",
        coachId: "c2",
        sessionId: replacement ? "old" : "active",
        slots: [{ start: "09:00", end: "10:00" }],
        cancelled: true,
      },
    ];
    await page.addInitScript(
      (s) => localStorage.setItem("coach-calendar-v1", JSON.stringify(s)),
      s,
    );
    await page.goto("/");
    await page.getByLabel("Full name / Coach ID").selectOption("c2");
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.goto("/calendar?date=2026-12-08");
    // Unassigned programmes show no status for an Assistant Coach.
    await expect(
      page.locator(".daily-panel").locator(".session-status"),
    ).toHaveCount(0);
    await expect(
      page.locator(".daily-panel").getByText("Cancelled", { exact: true }),
    ).toHaveCount(0);
    await page.goto("/sessions");
    // Cancelled sessions are listed under All sessions with their reason.
    await page.getByRole("tab", { name: "All sessions" }).click();
    await expect(
      page.getByText(/Reason: Unassigned to the session/),
    ).toHaveCount(replacement ? 0 : 1);
  });
