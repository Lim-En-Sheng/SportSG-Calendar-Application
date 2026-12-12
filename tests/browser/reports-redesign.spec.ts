import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { seed } from "../../src/model";
async function setup(page: Page, missing = true, total = 7) {
  await page.clock.setFixedTime(new Date("2026-12-02T06:00:00Z"));
  const state = seed();
  const slots = [
    { start: "09:00", end: "10:00" },
    { start: "10:15", end: "11:15" },
  ];
  const records: (typeof state.submissions)[number]["records"] = {};
  for (let i = 0; i < total; i++) {
    const id = "r" + i;
    state.sessions.push({
      id,
      title: "Programme " + i,
      date: "2026-12-01",
      start: "09:00",
      end: "11:15",
      venue: "Hall",
      capacity: 20,
      needed: 2,
      level: "Beginner",
      headCoachName: "Maya Chen",
    });
    state.assignments.push({ id, sessionId: id, coachId: "c2", slots });
    if (!(missing && [0, 2].includes(i)))
      state.attendance[id] = {
        marks: { "09:00-10:00": "Present", "10:15-11:15": "Present" },
        savedAt: "2026-12-01T12:00:00Z",
        notes: "",
      };
    if (!(missing && [1, 2].includes(i)))
      records[id] = {
        slots: [3, 4].includes(i) ? [slots[0]] : slots,
        explanation: "Worked first slot only",
        verifiedAt: "2026-12-01T12:00:00Z",
      };
  }
  state.submissions.push({
    coachId: "c2",
    month: "2026-12",
    version: 1,
    sentAt: "2026-12-01T13:00:00Z",
    records,
  });
  await page.addInitScript((s) => {
    if (!localStorage.getItem("coach-calendar-v1"))
      localStorage.setItem("coach-calendar-v1", JSON.stringify(s));
  }, state);
  await page.goto("/");
  await page.getByLabel("Full name / Coach ID").selectOption("admin");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page
    .getByRole("link", { name: "Attendance/Timesheet Reports", exact: true })
    .click();
}
// Outdated (Dec 2026 redesign): the old Reports page (status tiles, Resolve / Approval tabs, record pagination) was replaced by the per-coach Attendance/Timesheet Reports.
test.skip("missing sources, one table, filtering and draft export", async ({
  page,
}) => {
  await setup(page);
  await expect(page.getByRole("table")).toHaveCount(1);
  await expect(
    page.getByRole("button", {
      name: "3 Awaiting records coach-session records",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "2 Needs review coach-session records" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "2 Ready for approval coach-session records",
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "3 Awaiting records coach-session records" })
    .click();
  await expect(page.getByRole("row")).toHaveCount(4);
  await expect(
    page.getByText("Awaiting HC attendance", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Awaiting AC timesheet", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Awaiting HC and AC records", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "View missing records" })
    .first()
    .click();
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Save resolution" }),
  ).toHaveCount(0);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await expect(page.getByLabel("Status", { exact: true })).toHaveValue(
    "awaiting",
  );
  await page.getByText("Export draft sheet", { exact: true }).click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download .csv", exact: true })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("draft-attendance-2026-12.csv");
  const csv = await readFile((await file.path())!, "utf8");
  expect(csv.trim().split(/\r?\n/)).toHaveLength(4);
  expect(csv).toContain("Not submitted");
  expect(csv).toContain("Draft");
  await page.getByRole("button", { name: "All rows (7)", exact: true }).click();
  const allDownload = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download .csv", exact: true })
    .click();
  expect(
    (await readFile((await (await allDownload).path())!, "utf8"))
      .trim()
      .split(/\r?\n/),
  ).toHaveLength(8);
  await page.getByRole("button", { name: "Approval", exact: true }).click();
  await expect(
    page.getByText(
      "Cannot approve yet: 3 missing records and 2 timeslot differences.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Approve final attendance", exact: true }),
  ).toBeDisabled();
});
// Outdated (Dec 2026 redesign): the old Reports page (status tiles, Resolve / Approval tabs, record pagination) was replaced by the per-coach Attendance/Timesheet Reports.
test.skip("resolve next, approve all and invalidate approval after source revision", async ({
  page,
}) => {
  await setup(page, false);
  await page
    .getByRole("button", { name: "2 Needs review coach-session records" })
    .click();
  await page
    .getByRole("button", { name: "Resolve", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".report-slot-difference")).toHaveCount(1);
  await page.screenshot({
    path: "test-results/reports-comparison.png",
    fullPage: true,
  });
  await dialog.getByLabel("Admin decision").selectOption("head");
  await dialog
    .getByLabel("Reason / evidence (required)")
    .fill("Confirmed with attendance record");
  await dialog.getByRole("button", { name: "Save and review next" }).click();
  await expect(
    dialog.getByRole("heading", { name: "Ryan Coo · Programme 4" }),
  ).toBeVisible();
  await dialog.getByLabel("Admin decision").selectOption("coach");
  await dialog
    .getByLabel("Reason / evidence (required)")
    .fill("Coach left after first slot");
  await dialog
    .getByRole("button", { name: "Save resolution", exact: true })
    .click();
  await page.getByRole("button", { name: "Approval", exact: true }).click();
  await page
    .getByRole("button", { name: "Approve final attendance", exact: true })
    .click();
  await expect(dialog).toContainText(
    "7 completed coach-session records and 13 accepted hours",
  );
  await dialog.getByRole("button", { name: "Approve all 7 records" }).click();
  await expect(
    page.getByRole("heading", { name: "Final attendance approved" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "7 Approved coach-session records" }),
  ).toBeVisible();
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("coach-calendar-v1")!);
    s.attendance.r0.marks["09:00-10:00"] = "Absent";
    localStorage.setItem("coach-calendar-v1", JSON.stringify(s));
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Approve final attendance", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText(
      "Cannot approve yet: 0 missing records and 1 timeslot differences.",
    ),
  ).toBeVisible();
});
// Outdated (Dec 2026 redesign): the old Reports page (status tiles, Resolve / Approval tabs, record pagination) was replaced by the per-coach Attendance/Timesheet Reports.
test.skip("1001 records paginate and preserve filters on refresh", async ({
  page,
}) => {
  await setup(page, false, 1001);
  await expect(page.getByText("Showing 1–50 of 1001 records")).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Showing 51–100 of 1001 records")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Showing 51–100 of 1001 records")).toBeVisible();
  await page.getByLabel("Search", { exact: true }).fill("Programme 999");
  await expect(page.getByRole("row")).toHaveCount(2);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/reports-mobile.png",
    fullPage: true,
  });
});
// Outdated (Dec 2026 redesign): the old Reports page (status tiles, Resolve / Approval tabs, record pagination) was replaced by the per-coach Attendance/Timesheet Reports.
test.skip("future sessions are deployment-only and zero hours are distinct from missing evidence", async ({
  page,
}) => {
  await setup(page, false, 1);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("coach-calendar-v1")!);
    s.attendance.r0.marks = {
      "09:00-10:00": "Absent",
      "10:15-11:15": "Absent",
    };
    s.submissions[0].records.r0.slots = [];
    s.sessions.push({
      ...s.sessions[0],
      id: "future",
      date: "2026-12-20",
      title: "Future programme",
    });
    s.assignments.push({
      ...s.assignments[0],
      id: "future",
      sessionId: "future",
    });
    localStorage.setItem("coach-calendar-v1", JSON.stringify(s));
  });
  await page.reload();
  await expect(
    page.getByRole("button", {
      name: "1 Ready for approval coach-session records",
    }),
  ).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(2);
  await page.getByRole("button", { name: "Approval", exact: true }).click();
  await page
    .getByRole("button", { name: "Approve final attendance", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "1 completed coach-session records and 0 accepted hours",
  );
  await page.getByRole("button", { name: "Approve all 1 records" }).click();
  await page.getByRole("button", { name: "Approval", exact: true }).click();
  await expect(page.getByRole("row")).toHaveCount(3);
  await expect(
    page.locator(".report-status").filter({ hasText: "Upcoming" }),
  ).toBeVisible();
  await page.getByText("Export draft sheet", { exact: true }).click();
  const workbook = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Open in Excel", exact: true })
    .click();
  expect((await workbook).suggestedFilename()).toBe(
    "draft-deployment-attendance-2026-12.xlsx",
  );
});
// Outdated (Dec 2026 redesign): the old Reports page (status tiles, Resolve / Approval tabs, record pagination) was replaced by the per-coach Attendance/Timesheet Reports.
test.skip("last-minute deployment shows actual slots and keeps reason separate", async ({
  page,
}) => {
  await setup(page, false, 1);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("coach-calendar-v1")!);
    s.assignments[0].lastMinute = true;
    s.assignments[0].reason = "Replacement for an unavailable coach";
    localStorage.setItem("coach-calendar-v1", JSON.stringify(s));
  });
  await page.reload();
  await page.getByRole("button", { name: "Approval", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: "Programme 0" });
  await expect(row).toContainText("09:00–10:00, 10:15–11:15");
  await expect(row).not.toContainText("Replacement for an unavailable coach");
  await row.getByRole("button", { name: "View details", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Last-minute addition reason: Replacement for an unavailable coach",
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page.getByText("Export draft sheet", { exact: true }).click();
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download .csv", exact: true })
    .click();
  const csv = await readFile((await (await pending).path())!, "utf8");
  expect(csv).toContain("Addition reason");
  expect(csv).toContain("09:00–10:00, 10:15–11:15");
  expect(csv).toContain("Replacement for an unavailable coach");
});
// Outdated (Dec 2026 redesign): the old Reports page (status tiles, Resolve / Approval tabs, record pagination) was replaced by the per-coach Attendance/Timesheet Reports.
test.skip("combined sheet highlights different slots even when total hours match", async ({
  page,
}) => {
  await setup(page, false, 1);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("coach-calendar-v1")!);
    s.assignments[0].slots = [{ start: "09:00", end: "10:00" }];
    s.attendance.r0.marks = { "09:00-10:00": "Present" };
    s.submissions[0].records.r0.slots = [{ start: "10:15", end: "11:15" }];
    localStorage.setItem("coach-calendar-v1", JSON.stringify(s));
  });
  await page.reload();
  await page.getByRole("button", { name: "Resolve", exact: true }).click();
  await page.getByLabel("Admin decision").selectOption("coach");
  await page
    .getByLabel("Reason / evidence (required)")
    .fill("Confirmed coach covered the later hour");
  await page
    .getByRole("button", { name: "Save resolution", exact: true })
    .click();
  await page.getByRole("button", { name: "Approval", exact: true }).click();
  await expect(page.locator(".report-tabs button")).toHaveCount(2);
  const row = page.getByRole("row").filter({ hasText: "Programme 0" });
  await expect(row).toContainText("09:00–10:00");
  await expect(row).toContainText("10:15–11:15");
  await expect(row.locator(".report-deployment-difference")).toContainText(
    "0 h",
  );
  await expect(row.locator(".report-deployment-difference")).toContainText(
    "Timeslots differ",
  );
  await page.getByText("Export draft sheet", { exact: true }).click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download .csv", exact: true })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(
    "draft-deployment-attendance-2026-12.csv",
  );
  const csv = await readFile((await file.path())!, "utf8");
  expect(csv).toContain("Accepted worked slots");
  expect(csv).toContain("Hours difference");
  expect(csv).toContain("Timeslots differ");
  await page.screenshot({
    path: "test-results/combined-report.png",
    fullPage: true,
  });
});
