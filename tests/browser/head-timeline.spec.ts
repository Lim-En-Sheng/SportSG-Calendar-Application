import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
// Outdated (Dec 2026 redesign): the Head Coach timeline panel was removed from the Assign coaches page.
test.skip("head coach programmes and availability timeline", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-01T00:00:00Z"));
  const state = seed();
  const programme = {
    id: "p",
    title: "Seasonal morning coaching",
    date: "2026-12-01",
    start: "09:00",
    end: "11:15",
    venue: "Hall",
    capacity: 20,
    needed: 2,
    level: "Beginner",
    headCoachName: "Maya Chen",
  };
  state.sessions = [
    programme,
    {
      ...programme,
      id: "empty",
      title: "No assistants yet",
      start: "14:00",
      end: "15:00",
    },
    {
      ...programme,
      id: "other",
      title: "Other head coach",
      headCoachName: "Someone Else",
    },
  ];
  state.availability = { c1: [programme.date], c2: [programme.date] };
  state.availabilitySlots = {
    c1: { p: ["09:00"] },
    c2: { p: ["09:00", "10:15"] },
  };
  state.availabilitySubmissions = {
    c1: { "2026-12": { submittedAt: "2026-12-01" } },
    c2: { "2026-12": { submittedAt: "2026-12-01" } },
  };
  state.assignments = [
    {
      id: "a",
      sessionId: "p",
      coachId: "c2",
      slots: [{ start: "09:00", end: "10:00" }],
    },
  ];
  state.sessions.push({
    ...programme,
    id: "later",
    title: "Next month session",
    date: "2027-01-04",
  });
  state.assignments.push({
    id: "later-assignment",
    sessionId: "later",
    coachId: "c2",
    slots: [{ start: "09:00", end: "10:00" }],
  });
  await page.addInitScript(
    (state) => localStorage.setItem("coach-calendar-v1", JSON.stringify(state)),
    state,
  );
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Full name / Coach ID" })
    .selectOption("head");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  const timeline = page.getByRole("region", {
    name: "Seasonal morning coaching timeline",
  });
  await expect(timeline.getByText("15-minute break")).toBeVisible();
  await expect(timeline.locator(".timeline-assigned")).toContainText(
    "Ryan Coo",
  );
  await expect(
    timeline.locator(".timeline-available").filter({ hasText: "Marcus Tan" }),
  ).toHaveCount(1);
  await expect(
    timeline.locator(".timeline-available").filter({ hasText: "Ryan Coo" }),
  ).toHaveCount(1);
  await expect(page.locator(".legend-swatch")).toHaveCount(3);
  for (const swatch of await page.locator(".legend-swatch").all()) {
    expect(
      await swatch.evaluate((el) => getComputedStyle(el).backgroundColor),
    ).not.toBe("rgba(0, 0, 0, 0)");
  }
  const picker = page.getByRole("combobox", { name: "Programme", exact: true });
  await picker.selectOption("empty");
  await expect(
    page.getByRole("region", { name: "No assistants yet timeline" }),
  ).toBeVisible();
  await expect(timeline).toHaveCount(0);
  await picker.selectOption("p");
  await timeline.getByRole("button", { name: "Update assignments" }).click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("heading", { name: "Assign coaches by timeslot" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.getByRole("link", { name: "My sessions", exact: true }).click();
  await expect(
    page.getByText("No assistants yet", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Other head coach", { exact: true })).toHaveCount(
    0,
  );
  await page.evaluate(() =>
    sessionStorage.removeItem("coach-calendar-signed-in"),
  );
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Full name / Coach ID" })
    .selectOption("admin");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(timeline).toBeVisible();
  await expect(
    page.getByRole("link", { name: "View reports", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Update assignments", exact: true }),
  ).toHaveCount(0);
  await expect(picker.locator("option").first()).toContainText(
    "09:00\u201311:15",
  );
  await page.getByRole("link", { name: "Programmes", exact: true }).click();
  await page
    .getByRole("button", { name: "Add programme", exact: true })
    .click();
  await expect(
    page
      .getByRole("combobox", { name: "Head coach *" })
      .locator('option[value="Maya Chen"]'),
  ).toHaveCount(1);
  await page.evaluate(() =>
    sessionStorage.removeItem("coach-calendar-signed-in"),
  );
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "Full name / Coach ID" })
    .selectOption("c2");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(timeline).toBeVisible();
  await expect(timeline.locator(".timeline-assigned")).toContainText(
    "Ryan Coo",
  );
  await expect(timeline.getByText("Marcus Tan", { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Update assignments" }),
  ).toHaveCount(0);
  await picker.selectOption("empty");
  await expect(timeline).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "No assistants yet timeline" }),
  ).toBeVisible();
  const previous = page.getByRole("button", {
    name: "Previous availability or assigned date",
  });
  const next = page.getByRole("button", {
    name: "Next availability or assigned date",
  });
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(
    page.getByRole("region", { name: "Next month session timeline" }),
  ).toBeVisible();
  await expect(next).toBeDisabled();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await previous.click();
  await expect(timeline).toBeVisible();
});
