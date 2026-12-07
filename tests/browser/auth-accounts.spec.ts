import { test, expect } from "@playwright/test";
import { seed } from "../../src/model";
test("admin creates a coach and edits its login ID", async ({ page }) => {
  const id = "00000000-0000-0000-0000-000000000001";
  const user = {
    id,
    aud: "authenticated",
    role: "authenticated",
    email: "admin@example.test",
    app_metadata: { provider: "email" },
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  const enc = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const token =
    enc({ alg: "HS256", typ: "JWT" }) +
    "." +
    enc({
      sub: id,
      aud: "authenticated",
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
    }) +
    "." +
    Buffer.alloc(32).toString("base64url");
  const accounts = [
    {
      id,
      full_name: "Admin",
      sportsync_id: "DEMO-admin",
      role: "Admin",
      active: true,
    },
  ];
  await page.routeWebSocket("**/realtime/**", (ws) => ws.close());
  await page.route(
    "https://dbriqiypbwfsswztdidf.supabase.co/**",
    async (route) => {
      const url = route.request().url();
      if (url.includes("/functions/v1/coach-calendar-login"))
        return route.fulfill({
          json: { access_token: token, refresh_token: "test-refresh" },
        });
      if (url.includes("/auth/v1/user")) return route.fulfill({ json: user });
      if (url.includes("/rest/v1/coach_calendar_profiles"))
        return route.fulfill({ json: { ...accounts[0], coach_id: null } });
      if (url.includes("/rest/v1/rpc/coach_calendar_read"))
        return route.fulfill({ json: { revision: 1, state: seed() } });
      if (url.includes("/functions/v1/coach-calendar-accounts")) {
        const b = route.request().postDataJSON();
        if (b.action === "list") return route.fulfill({ json: { accounts } });
        if (b.action === "create") {
          expect(b.password).toBe("SportSG");
          expect(b.role).toBe("Assistant Coach");
          accounts.push({
            id: "new",
            full_name: b.full_name,
            sportsync_id: b.sportsync_id,
            role: b.role,
            active: true,
          });
        }
        if (b.action === "update") {
          expect(b.id).toBe("new");
          accounts[1].sportsync_id = b.sportsync_id;
          expect(b.full_name).toBe("Renamed Coach");
          expect(b.role).toBe("Head Coach");
          expect(b.active).toBe(false);
          Object.assign(accounts[1], {
            full_name: b.full_name,
            role: b.role,
            active: b.active,
          });
        }
        return route.fulfill({ json: { ok: true } });
      }
      return route.fulfill({
        status: 400,
        json: { error: "Unexpected request" },
      });
    },
  );
  await page.goto("/");
  await page.getByLabel("Full name / SportSync ID").fill("DEMO-admin");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByRole("link", { name: "Coaches", exact: true }).click();
  await page.getByRole("button", { name: "Add coach", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Full name", { exact: true }).fill("Test Coach");
  await dialog.getByLabel("SportSync ID", { exact: true }).fill("TEST-123");
  await dialog
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("TEST-123", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit coach for Test Coach" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("SportSync ID", { exact: true }).fill("TEST-456");
  await dialog.getByLabel("Full name", { exact: true }).fill("Renamed Coach");
  await dialog
    .getByRole("combobox", { name: "Role", exact: true })
    .selectOption("Head Coach");
  await dialog
    .getByRole("combobox", { name: "Account status", exact: true })
    .selectOption("inactive");
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(page.getByText("TEST-456", { exact: true })).toBeVisible();
  await expect(page.getByText("TEST-123", { exact: true })).toHaveCount(0);
});
