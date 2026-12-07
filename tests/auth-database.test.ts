import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { seed } from "../src/model.ts";
const sql = (file: string) =>
  readFileSync(new URL("../supabase/" + file, import.meta.url), "utf8");
test("auth migration preserves records and enforces profile and role boundaries", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;",
    );
    await db.exec(sql("setup-demo.sql"));
    const state = seed();
    state.sessions = [
      {
        id: "p",
        title: "Programme",
        date: "2026-12-04",
        start: "09:00",
        end: "10:00",
        venue: "Hall",
        needed: 2,
        capacity: 20,
        level: "Beginner",
        headCoachName: "Maya Chen",
      },
      {
        id: "other",
        title: "Other",
        date: "2026-12-04",
        start: "11:00",
        end: "12:00",
        venue: "Hall",
        needed: 2,
        capacity: 20,
        level: "Beginner",
        headCoachName: "Someone Else",
      },
    ];
    state.assignments = [
      {
        id: "a",
        sessionId: "p",
        coachId: "c2",
        slots: [{ start: "09:00", end: "10:00" }],
      },
    ];
    await db.query("select public.coach_calendar_save(0,$1::jsonb)", [
      JSON.stringify(state),
    ]);
    const ids = [
      "00000000-0000-0000-0000-000000000001",
      "00000000-0000-0000-0000-000000000002",
      "00000000-0000-0000-0000-000000000003",
    ];
    for (const id of ids)
      await db.query("insert into auth.users values($1)", [id]);
    await db.exec(sql("setup-auth.sql"));
    await db.exec(sql("setup-auth.sql"));
    for (const [i, role, name, coach] of [
      [0, "Admin", "Admin", null],
      [1, "Head Coach", "Maya Chen", null],
      [2, "Assistant Coach", "Ryan Coo", "c2"],
    ] as const)
      await db.query(
        "insert into public.coach_calendar_profiles(id,full_name,sportsync_id,role,coach_id) values($1,$2,$3,$4,$5)",
        [ids[i], name, "DEMO-" + i, role, coach],
      );
    await db.exec("set role anon");
    await assert.rejects(
      db.query("select public.coach_calendar_read()"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select * from public.coach_calendar_profiles"),
      /permission denied/,
    );
    await db.exec("reset role;set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ids[2],
    ]);
    const read = async () =>
      (
        await db.query<{
          v: { revision: number; state: ReturnType<typeof seed> };
        }>("select public.coach_calendar_read() v")
      ).rows[0].v;
    assert.equal((await read()).state.sessions.length, 2);
    assert.equal(
      (await db.query("select * from public.coach_calendar_profiles")).rows
        .length,
      1,
    );
    await assert.rejects(
      db.query("update public.coach_calendar_profiles set role='Admin'"),
      /permission denied/,
    );
    const change = async (fn: (s: ReturnType<typeof seed>) => void) => {
      const old = await read();
      fn(old.state);
      old.state.audit.unshift({
        at: new Date().toISOString(),
        actor: "spoof",
        action: "test",
        detail: "test",
      });
      return db.query("select public.coach_calendar_save($1,$2::jsonb)", [
        old.revision,
        JSON.stringify(old.state),
      ]);
    };
    await change((s) => {
      s.availability.c2 = ["2026-12-04"];
    });
    assert.equal((await read()).state.audit[0].actor, "Ryan Coo");
    await assert.rejects(
      change((s) => {
        s.availability.c1 = ["2026-12-04"];
      }),
      /another coach/,
    );
    await assert.rejects(
      change((s) => {
        s.sessions[0].title = "tampered";
      }),
      /Only admin/,
    );
    await assert.rejects(
      change((s) => {
        s.assignments[0].cancelled = true;
      }),
      /head coach/,
    );
    await change((s) => {
      s.drafts.a = { slots: [], explanation: "test", verifiedAt: "now" };
    });
    await assert.rejects(
      change((s) => {
        s.requests.push({
          id: "r",
          assignmentId: "a",
          reason: "test",
          status: "Approved",
        });
      }),
      /Invalid change request/,
    );
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ids[1],
    ]);
    await change((s) => {
      s.attendance.a = {
        marks: { "09:00-10:00": "Present" },
        notes: "",
        savedAt: "now",
      };
    });
    await assert.rejects(
      change((s) => {
        s.assignments.push({
          id: "bad",
          sessionId: "other",
          coachId: "c1",
          slots: [{ start: "11:00", end: "12:00" }],
        });
      }),
      /outside your programmes/,
    );
    // A head coach confirms their own attendance only for their own programmes.
    await change((s) => {
      s.attendance["hc:p"] = {
        marks: { "09:00-10:00": "Present" },
        notes: "",
        savedAt: "now",
        headCoach: "Maya Chen",
      };
    });
    await assert.rejects(
      change((s) => {
        s.attendance["hc:other"] = { marks: {}, notes: "", savedAt: "now" };
      }),
      /outside your programmes/,
    );
    // A lead head coach may manage every programme, including other head coaches'.
    await db.exec("reset role");
    await db.query(
      "update public.coach_calendar_profiles set lead=true where id=$1",
      [ids[1]],
    );
    await db.exec("set role authenticated");
    await assert.rejects(
      change((s) => {
        s.attendance["hc:other"] = { marks: {}, notes: "", savedAt: "now" };
      }),
      /outside your programmes/,
    );
    await change((s) => {
      s.assignments.push({
        id: "lead",
        sessionId: "other",
        coachId: "c1",
        slots: [{ start: "11:00", end: "12:00" }],
      });
    });
    await assert.rejects(
      change((s) => {
        s.drafts.a = { slots: [], explanation: "tamper", verifiedAt: "now" };
      }),
      /submissions/,
    );
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ids[0],
    ]);
    await change((s) => {
      s.sessions[0].title = "Admin edit";
    });
    await db.exec("reset role");
    await db.query(
      "update public.coach_calendar_profiles set active=false where id=$1",
      [ids[0]],
    );
    await db.exec("set role authenticated");
    await assert.rejects(read(), /Approved account/);
  } finally {
    await db.close();
  }
});
