import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  testMatch: ["auth-login.spec.ts", "auth-accounts.spec.ts"],
  workers: 1,
  use: { baseURL: "http://127.0.0.1:5175", channel: "msedge", headless: true },
  webServer: {
    command: "npm.cmd run dev -- --host 127.0.0.1 --port 5175",
    url: "http://127.0.0.1:5175",
    reuseExistingServer: false,
    env: { VITE_DATA_MODE: "cloud" },
  },
});
