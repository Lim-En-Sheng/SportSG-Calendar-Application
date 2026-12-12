import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
test("name/ID login authenticates, restores session, ignores demo role spoofing and signs out", async ({
  page,
}) => {
  const id = "00000000-0000-0000-0000-000000000003";
  const user = {
    id,
    aud: "authenticated",
    role: "authenticated",
    email: "internal@coach-calendar.example",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  const encode = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const token =
    encode({ alg: "HS256", typ: "JWT" }) +
    "." +
    encode({
      sub: id,
      aud: "authenticated",
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
    }) +
    "." +
    Buffer.alloc(32).toString("base64url");
  let attempts = 0;
  await page.routeWebSocket("**/realtime/**", (ws) => ws.close());
  await page.route(
    "https://dbriqiypbwfsswztdidf.supabase.co/**",
    async (route) => {
      const url = route.request().url();
      if (url.includes("/functions/v1/coach-calendar-login")) {
        attempts++;
        const body = route.request().postDataJSON();
        expect(body.identifier).toBe("DEMO-c2");
        if (body.password !== "SportSG")
          return route.fulfill({
            status: 401,
            json: { error: "Invalid credentials" },
          });
        return route.fulfill({
          json: { access_token: token, refresh_token: "test-refresh" },
        });
      }
      if (url.includes("/auth/v1/user")) return route.fulfill({ json: user });
      if (url.includes("/auth/v1/logout"))
        return route.fulfill({ status: 204, body: "" });
      if (url.includes("/rest/v1/coach_calendar_profiles"))
        return route.fulfill({
          json: {
            id,
            full_name: "Ryan Coo",
            sportsync_id: "DEMO-c2",
            coach_id: "c2",
            role: "Assistant Coach",
            active: true,
          },
        });
      if (url.includes("/rest/v1/rpc/coach_calendar_read"))
        return route.fulfill({ json: { revision: 1, state: seed() } });
      return route.fulfill({
        status: 400,
        json: { error: "Unexpected request" },
      });
    },
  );
  await page.addInitScript(() => {
    sessionStorage.setItem("coach-calendar-signed-in", "true");
    sessionStorage.setItem(
      "coach-calendar-view",
      JSON.stringify({ role: "Admin", coachId: "c2" }),
    );
  });
  await page.goto("/calendar");
  await expect(page.getByLabel("Full name / SportSync ID")).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: "Attendance/Timesheet Reports",
      exact: true,
    }),
  ).toHaveCount(0);
  await page.getByLabel("Full name / SportSync ID").fill("DEMO-c2");
  await page.getByLabel("Password", { exact: true }).fill("wrong");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Unable to sign in");
  await page.getByLabel("Password", { exact: true }).fill("SportSG");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/calendar/);
  await expect(
    page.getByRole("link", { name: "My sessions", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: "Attendance/Timesheet Reports",
      exact: true,
    }),
  ).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("link", { name: "My sessions", exact: true }),
  ).toBeVisible();
  expect(attempts).toBe(2);
  await page.getByRole("button", { name: "Open profile" }).click();
  await expect(page.getByRole("dialog")).toContainText("Ryan Coo");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByLabel("Full name / SportSync ID")).toBeVisible();
  await page.goto("/reports");
  await expect(page.getByLabel("Full name / SportSync ID")).toBeVisible();
});
