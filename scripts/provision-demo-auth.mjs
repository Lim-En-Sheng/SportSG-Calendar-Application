// Run only on a trusted administrator machine. Never put the service key in VITE_* variables.
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
const records = JSON.parse(
  (
    await readFile(
      new URL("../supabase/demo-accounts.json", import.meta.url),
      "utf8",
    )
  ).replace(/^\uFEFF/, ""),
);
if (!process.argv.includes("--apply")) {
  console.log(
    "Dry run: creates " +
      records.length +
      " approved demo accounts with password SportSG. Existing accounts are left unchanged. Run with --apply after configuring SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
  );
  process.exit(0);
}
const url = process.env.SUPABASE_URL,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key)
  throw new Error(
    "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in this terminal, not in client .env files.",
  );
const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
for (const profile of records) {
  if (!profile.sportsync_id.startsWith("DEMO-"))
    throw new Error(
      "This script only provisions explicitly labelled demo accounts.",
    );
  const existing = await client
    .from("coach_calendar_profiles")
    .select("id")
    .eq("sportsync_id_normalized", profile.sportsync_id.toLowerCase());
  if (existing.error) {
    if (/fetch failed|network|failed to fetch/i.test(existing.error.message))
      throw new Error(
        "Could not connect to Supabase. Check SUPABASE_URL, your internet connection, VPN/proxy and firewall, then retry. This error does not mean setup-auth.sql is missing.",
      );
    if (["42P01", "PGRST205"].includes(existing.error.code))
      throw new Error("Run setup-auth.sql first: " + existing.error.message);
    throw new Error("Could not read auth profiles: " + existing.error.message);
  }
  if (existing.data.length) {
    console.log("Already provisioned: " + profile.sportsync_id);
    continue;
  }
  const { data, error } = await client.auth.admin.createUser({
    email: randomUUID() + "@coach-calendar.example",
    password: "SportSG",
    email_confirm: true,
  });
  if (error)
    throw new Error(
      "Could not provision " + profile.sportsync_id + ": " + error.message,
    );
  const saved = await client
    .from("coach_calendar_profiles")
    .insert({ ...profile, id: data.user.id, active: true });
  if (saved.error) {
    await client.auth.admin.deleteUser(data.user.id);
    throw new Error(
      "Could not save profile " +
        profile.sportsync_id +
        ": " +
        saved.error.message,
    );
  }
  console.log("Provisioned: " + profile.sportsync_id);
}
