import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { seed } from "../src/model.ts";
const sql = (f: string) =>
  readFileSync(new URL("../supabase/" + f, import.meta.url), "utf8");
test("account management restricts access, creates linked coaches and preserves identity on ID change", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;",
    );
    await db.exec(sql("setup-demo.sql"));
    await db.query("select public.coach_calendar_save(0,$1::jsonb)", [
      JSON.stringify(seed()),
    ]);
    await db.exec(sql("setup-auth.sql"));
    await db.exec(sql("setup-account-management.sql"));
    const admin = "00000000-0000-0000-0000-000000000001",
      coach = "00000000-0000-0000-0000-000000000002",
      head = "00000000-0000-0000-0000-000000000003";
    for (const id of [admin, coach, head])
      await db.query("insert into auth.users values($1)", [id]);
    await db.query(
      "insert into public.coach_calendar_profiles(id,full_name,sportsync_id,role) values($1,'Admin','admin','Admin')",
      [admin],
    );
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query(
        "select public.coach_calendar_manage_account($1,$2,'NEW','New coach','Assistant Coach')",
        [admin, coach],
      ),
      /permission denied/,
    );
    await db.exec("reset role");
    await assert.rejects(
      db.query(
        "select public.coach_calendar_manage_account($1,$2,'NEW','New coach','Assistant Coach')",
        [coach, coach],
      ),
      /Administrator access required/,
    );
    await db.query(
      "select public.coach_calendar_manage_account($1,$2,'NEW','New coach','Assistant Coach')",
      [admin, coach],
    );
    const before = (
      await db.query<{ coach_id: string }>(
        "select coach_id from public.coach_calendar_profiles where id=$1",
        [coach],
      )
    ).rows[0];
    assert.ok(before.coach_id);
    assert.equal(
      (
        await db.query(
          "select * from coach_calendar_private.coaches where id=$1",
          [before.coach_id],
        )
      ).rows.length,
      1,
    );
    await db.query(
      "select public.coach_calendar_manage_account($1,$2,'UPDATED')",
      [admin, coach],
    );
    const after = (
      await db.query<{ coach_id: string; sportsync_id: string }>(
        "select coach_id,sportsync_id from public.coach_calendar_profiles where id=$1",
        [coach],
      )
    ).rows[0];
    assert.equal(after.coach_id, before.coach_id);
    assert.equal(after.sportsync_id, "UPDATED");
    const count = (
      await db.query("select * from coach_calendar_private.coaches")
    ).rows.length;
    await assert.rejects(
      db.query(
        "select public.coach_calendar_manage_account($1,$2,'updated','Duplicate','Assistant Coach')",
        [admin, head],
      ),
      /duplicate key/,
    );
    assert.equal(
      (await db.query("select * from coach_calendar_private.coaches")).rows
        .length,
      count,
    );
    await db.query(
      "select public.coach_calendar_manage_account($1,$2,'HC','New head','Head Coach')",
      [admin, head],
    );
    assert.equal(
      (await db.query("select * from coach_calendar_private.coaches")).rows
        .length,
      count,
    );

    await db.query(
      "select public.coach_calendar_edit_account($1,$2,'RENAMED','Renamed coach','Head Coach',false)",
      [admin, coach],
    );
    const changed = (
      await db.query<{ coach_id: string; role: string; active: boolean }>(
        "select coach_id,role,active from public.coach_calendar_profiles where id=$1",
        [coach],
      )
    ).rows[0];
    assert.equal(changed.coach_id, before.coach_id);
    assert.equal(changed.role, "Head Coach");
    assert.equal(changed.active, false);
    assert.equal(
      (
        await db.query<{ data: { name: string } }>(
          "select data from coach_calendar_private.coaches where id=$1",
          [before.coach_id],
        )
      ).rows[0].data.name,
      "Renamed coach",
    );
    await db.query(
      "insert into coach_calendar_private.sessions(id,data) values('owned',$1::jsonb)",
      [JSON.stringify({ id: "owned", headCoachName: "New head" })],
    );
    await db.query(
      "select public.coach_calendar_edit_account($1,$2,'HC','Renamed head','Assistant Coach',true)",
      [admin, head],
    );
    assert.equal(
      (
        await db.query<{ data: { headCoachName: string } }>(
          "select data from coach_calendar_private.sessions where id='owned'",
        )
      ).rows[0].data.headCoachName,
      "Renamed head",
    );
    assert.ok(
      (
        await db.query<{ coach_id: string }>(
          "select coach_id from public.coach_calendar_profiles where id=$1",
          [head],
        )
      ).rows[0].coach_id,
    );
    await assert.rejects(
      db.query(
        "select public.coach_calendar_edit_account($1,$2,'ADMIN','Admin','Assistant Coach',false)",
        [admin, admin],
      ),
      /Admin role and access/,
    );
    await assert.rejects(
      db.query(
        "select public.coach_calendar_edit_account($1,$2,'ADMIN','Admin','Head Coach',true)",
        [coach, head],
      ),
      /Administrator access required/,
    );
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query(
        "select public.coach_calendar_edit_account($1,$2,'HACK','Hack','Head Coach',true)",
        [admin, head],
      ),
      /permission denied/,
    );
    await db.exec("reset role");
  } finally {
    await db.close();
  }
});
