import { seed } from "./fixture.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  repeatDates,
  blockSummary,
  blockWarning,
  programmeType,
  assignmentBlocks,
  canVerify,
  hours,
  isFinalised,
  normalize,
  reportRows,
  sameSlots,
  sheetFingerprint,
  slotKey,
  timesheetBlocks,
  coveredBlocks,
  blocks,
  seriesSessions,
  seasonOf,
  coachTimesheetRows,
  headCoachTimesheetRows,
  programmeClass,
  maxCoaches,
  coachRange,
  isAvailable,
  headCoachRows,
  toCsv,
  validateSlots,
  attendanceDone,
  headCoachRecord,
  sessionConfirmed,
  stampConfirmed,
} from "../src/model.ts";

test("reconciliation compares worked intervals, not only total hours", () => {
  assert.equal(
    sameSlots(
      [{ start: "09:00", end: "10:00" }],
      [{ start: "10:00", end: "11:00" }],
    ),
    false,
  );
  assert.equal(
    sameSlots(
      [
        { start: "09:00", end: "10:00" },
        { start: "10:00", end: "11:00" },
      ],
      [{ start: "09:00", end: "11:00" }],
    ),
    true,
  );
});
test("normalisation preserves gaps and does not mutate source evidence", () => {
  const original = [
    { start: "11:00", end: "12:00" },
    { start: "09:00", end: "10:00" },
  ];
  const copy = structuredClone(original);
  assert.equal(normalize(original).length, 2);
  assert.deepEqual(original, copy);
});
test("partial cover is split exactly at session hour boundaries", () => {
  const s = seed(),
    session = s.sessions[2];
  const parts = assignmentBlocks(
    {
      id: "cover",
      coachId: "c4",
      sessionId: session.id,
      slots: [{ start: "09:30", end: "10:30" }],
    },
    session,
  );
  assert.deepEqual(parts, [
    { start: "09:30", end: "10:00" },
    { start: "10:15", end: "10:30" },
  ]);
  assert.equal(hours(parts), 0.75);
});
test("invalid, overlapping and out-of-session slots are rejected", () => {
  const session = { start: "09:00", end: "12:00" };
  for (const slots of [
    [{ start: "25:00", end: "26:00" }],
    [{ start: "11:00", end: "10:00" }],
    [{ start: "08:59", end: "10:00" }],
    [
      { start: "09:00", end: "11:00" },
      { start: "10:30", end: "12:00" },
    ],
  ])
    assert.notEqual(validateSlots(slots, session), "");
  assert.equal(validateSlots([], session, true), "");
});
test("hours can be confirmed once the session ends, until Admin approves the month", () => {
  const state = seed();
  const session = state.sessions[2];
  assert.equal(canVerify(session, "2026-09-19T11:59", state), false);
  assert.equal(canVerify(session, "2026-09-19T12:00", state), true);
  assert.equal(canVerify(session, "2026-10-05T09:00", state), true);
  state.finalised["2026-09"] = { fingerprint: "x", at: "2026-10-02" };
  assert.equal(canVerify(session, "2026-10-05T09:00", state), false);
});
test("confirmed hours count straight away; unconfirmed drafts do not", () => {
  const s = seed(),
    a = s.assignments.find((a) => a.sessionId === "s19" && a.coachId === "c2")!;
  s.drafts[a.id].verifiedAt = "";
  assert.equal(reportRows(s).find((r) => r.id === a.id)!.assistant, undefined);
  s.drafts[a.id].verifiedAt = "2026-09-20";
  assert.equal(
    reportRows(s).find((r) => r.id === a.id)!.status,
    "Admin review",
  );
});
test("not marked and missing attendance do not become absent", () => {
  const s = seed(),
    a = s.assignments[0];
  delete s.attendance[a.id].marks[slotKey(a.slots[0])];
  s.attendance[a.id].marks["09:00-10:00"] = "Not marked";
  assert.equal(reportRows(s)[0].head, undefined);
});
test("source revisions invalidate previous admin resolution and verification", () => {
  const s = seed(),
    a = s.assignments.find((a) => a.sessionId === "s19" && a.coachId === "c2")!;
  let rows = reportRows(s).filter((r) => r.date < "2026-09-20"),
    r = rows.find((r) => r.id === a.id)!;
  s.resolutions[a.id] = {
    slots: [{ start: "10:15", end: "11:15" }],
    reason: "Confirmed with coach",
    at: "2026-09-20",
    by: "Admin",
    fingerprint: r.fingerprint,
  };
  rows = reportRows(s).filter((r) => r.date < "2026-09-20");
  s.finalised["2026-09"] = {
    fingerprint: sheetFingerprint(rows),
    at: "2026-09-20",
  };
  assert.equal(isFinalised(s, "2026-09", rows), true);
  s.attendance[a.id].marks["11:30-12:00"] = "Present";
  rows = reportRows(s).filter((r) => r.date < "2026-09-20");
  assert.equal(rows.find((r) => r.id === a.id)!.resolved, undefined);
  assert.equal(isFinalised(s, "2026-09", rows), false);
});
test("CSV quotes commas, newlines and formula-like strings", () => {
  const csv = toCsv([
    ["Name", "Reason"],
    ["=1+1", 'comma, quote"\nline'],
  ]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"\'=1+1"'));
  assert.ok(csv.includes('"comma, quote""\nline"'));
});
test("report reconciliation and export cover 1000 distinct rows", () => {
  const s = seed(),
    template = s.assignments[0],
    att = s.attendance[template.id],
    draft = s.drafts[template.id];
  s.assignments = Array.from({ length: 1000 }, (_, i) => ({
    ...structuredClone(template),
    id: `TEST-${i}`,
  }));
  s.attendance = Object.fromEntries(
    s.assignments.map((a) => [a.id, structuredClone(att)]),
  );
  s.submissions = [
    {
      coachId: template.coachId,
      month: "2026-09",
      version: 1,
      sentAt: "2026-09-20",
      records: Object.fromEntries(
        s.assignments.map((a) => [a.id, structuredClone(draft)]),
      ),
    },
  ];
  const rows = reportRows(s);
  assert.equal(rows.length, 1000);
  assert.equal(new Set(rows.map((r) => r.id)).size, 1000);
  assert.ok(rows.every((r) => r.status === "Matched · to verify"));
  assert.equal(rows.slice(950, 1000).length, 50);
  assert.equal(
    toCsv(rows.map((r) => [r.id, r.coach, hours(r.head)])).split("\r\n").length,
    1000,
  );
});
import { seed as initialState } from "../src/model.ts";
test("new installs have no sample sessions or availability but retain demo accounts", () => {
  const state = initialState();
  assert.equal(state.coaches.length, 6);
  for (const key of [
    "sessions",
    "assignments",
    "submissions",
    "requests",
    "audit",
  ] as const)
    assert.equal(state[key].length, 0);
  for (const key of [
    "availability",
    "attendance",
    "drafts",
    "resolutions",
    "finalised",
  ] as const)
    assert.deepEqual(state[key], {});
});
import { removeLegacyDemo } from "../src/migrations.ts";
test("legacy cleanup removes samples and preserves user programmes and records", () => {
  const legacy = seed();
  delete legacy.legacyDemoRemoved;
  legacy.sessions.push({
    ...legacy.sessions[0],
    id: "custom-programme",
    title: "My programme",
  });
  legacy.assignments.push({
    ...legacy.assignments[0],
    id: "custom-assignment",
    sessionId: "custom-programme",
  });
  legacy.attendance["custom-assignment"] = structuredClone(
    legacy.attendance[legacy.assignments[0].id],
  );
  const cleaned = removeLegacyDemo(legacy);
  assert.deepEqual(
    cleaned.sessions.map((s) => s.id),
    ["custom-programme"],
  );
  assert.deepEqual(
    cleaned.assignments.map((a) => a.id),
    ["custom-assignment"],
  );
  assert.deepEqual(Object.keys(cleaned.attendance), ["custom-assignment"]);
  assert.deepEqual(cleaned.availability.c2, ["2026-09-05"]);
  assert.equal(cleaned.requests.length, 0);
  assert.equal(cleaned.submissions.length, 0);
  assert.equal(legacy.sessions.length, 5);
  assert.equal(removeLegacyDemo(cleaned), cleaned);
});

test("seasonal timesheet offers one paid hour per block and skips unpaid breaks", () => {
  const session = {
    id: "seasonal",
    title: "Seasonal Programme",
    date: "2026-12-05",
    start: "09:15",
    end: "12:45",
    venue: "Hall",
    capacity: 20,
    needed: 2,
    level: "Beginner",
  };
  const assignment = {
    id: "a",
    sessionId: "seasonal",
    coachId: "c1",
    slots: [{ start: "09:15", end: "12:45" }],
  };
  const options = timesheetBlocks(assignment, session);
  assert.deepEqual(options, [
    { start: "09:15", end: "10:15" },
    { start: "10:30", end: "11:30" },
    { start: "11:45", end: "12:45" },
  ]);
  assert.equal(hours(options), 3);
  // A whole-session claim that includes break time maps back to the 3 paid hours.
  assert.equal(
    hours(coveredBlocks(options, [{ start: "09:15", end: "12:45" }])),
    3,
  );
  // Partial last-minute cover stays exact.
  const cover = { ...assignment, slots: [{ start: "09:45", end: "10:15" }] };
  assert.deepEqual(timesheetBlocks(cover, session)[0], {
    start: "09:45",
    end: "10:15",
  });
});

test("only Seasonal, Intermediate and DC programmes have unpaid breaks", () => {
  const span = (title: string) =>
    blocks({ title, start: "08:30", end: "10:30" }).map(
      (b) => `${b.start}-${b.end}`,
    );
  for (const title of [
    "Academy Coaching - Seasonal Programme",
    "Academy Coaching - Intermediate Programme",
  ])
    assert.deepEqual(span(title), ["08:30-09:30", "09:45-10:30"]);
  for (const title of [
    "Clementi Primary School - JSA 2027",
    "Palm View Primary School - SSP 2027",
  ])
    assert.deepEqual(span(title), ["08:30-09:30", "09:30-10:30"]);
});
test("a series is the same weekly programme until the end of its season", () => {
  const base = {
    title: "Seasonal",
    venue: "Hall",
    start: "09:15",
    end: "12:45",
    capacity: 20,
    needed: 2,
    level: "Beginner",
    headCoachName: "Maya Chen",
  };
  const sessions = [
    { ...base, id: "a", date: "2027-01-05" },
    { ...base, id: "b", date: "2027-01-12" },
    { ...base, id: "c", date: "2027-01-13" }, // different weekday
    { ...base, id: "d", date: "2027-01-19", venue: "Other" },
    { ...base, id: "e", date: "2027-03-30" }, // last week of the Jan–Mar season
    { ...base, id: "f", date: "2027-04-06" }, // next season
    { ...base, id: "g", date: "2027-01-26", cancelled: true },
    { ...base, id: "h", date: "2026-12-29" }, // previous season
  ];
  assert.deepEqual(
    seriesSessions({ sessions }, sessions[0]).map((s) => s.id),
    ["a", "b", "e"],
  );
  assert.deepEqual(
    seriesSessions({ sessions }, sessions[1]).map((s) => s.id),
    ["b", "e"],
  );
  assert.deepEqual(seasonOf("2027-02-14"), {
    start: "2027-01-01",
    end: "2027-03-31",
    label: "Jan–Mar 2027",
  });
});

test("a ticked day makes a coach available for every programme that day", () => {
  const morning = { id: "m", date: "2026-12-14" };
  const later = { id: "added-later", date: "2026-12-14" };
  const otherDay = { id: "o", date: "2026-12-15" };
  const state = {
    availability: { c1: ["2026-12-14"] },
    availabilitySlots: { c1: { m: ["09:00"] } },
  };
  assert.equal(isAvailable(state, "c1", later), true);
  assert.equal(isAvailable(state, "c1", later, "16:00"), true);
  assert.equal(isAvailable(state, "c1", otherDay), false);
  // Hours chosen for a specific programme still limit that programme.
  assert.equal(isAvailable(state, "c1", morning, "09:00"), true);
  assert.equal(isAvailable(state, "c1", morning, "10:00"), false);
  assert.equal(isAvailable(state, "c2", morning), false);
});

test("head coach hours count confirmed sessions by paid hours", () => {
  const base = { venue: "Hall", capacity: 20, needed: 2, level: "Beginner" };
  const sessions = [
    {
      ...base,
      id: "a",
      title: "Academy Coaching - Seasonal Programme",
      date: "2026-12-01",
      start: "09:15",
      end: "12:45",
      headCoachName: "Maya Chen",
    },
    {
      ...base,
      id: "b",
      title: "Clementi Primary School - JSA 2027",
      date: "2026-12-02",
      start: "08:30",
      end: "10:30",
      headCoachName: "Maya Chen",
    },
    {
      ...base,
      id: "c",
      title: "Academy Coaching - DC Programme",
      date: "2026-12-20",
      start: "09:00",
      end: "10:00",
      headCoachName: "Sengkang Centre HC",
    },
    {
      ...base,
      id: "d",
      title: "Other month",
      date: "2027-01-02",
      start: "09:00",
      end: "10:00",
      headCoachName: "Maya Chen",
    },
  ];
  const attendance = {
    "hc:a": { marks: {}, notes: "", savedAt: "2026-12-01T13:00:00Z" },
  };
  const rows = headCoachRows(
    { sessions, attendance },
    "2026-12",
    "2026-12-07T10:00",
  );
  assert.deepEqual(
    rows.map((r) => [r.sessionId, r.headCoach, r.paidHours, r.status]),
    [
      ["a", "Maya Chen", 3, "Confirmed"],
      ["b", "Maya Chen", 2, "Not confirmed"],
      ["c", "Sengkang Centre HC", 1, "Upcoming"],
    ],
  );
});

test("DC trains in 1.5-hour blocks with an unpaid break", () => {
  const dc = {
    title: "Academy Coaching - DC Programme",
    start: "15:00",
    end: "18:15",
  };
  assert.deepEqual(blocks(dc), [
    { start: "15:00", end: "16:30" },
    { start: "16:45", end: "18:15" },
  ]);
  assert.equal(hours(blocks(dc)), 3);
});

test("a session needs a minimum and may take up to a maximum of coaches", () => {
  assert.equal(maxCoaches({ needed: 4, maxCoaches: 6 }), 6);
  assert.equal(coachRange({ needed: 4, maxCoaches: 6 }), "4–6");
  assert.equal(maxCoaches({ needed: 2 }), 2);
  assert.equal(coachRange({ needed: 2 }), "2");
});

test("Seasonal - Girls Only is its own pink type with Seasonal breaks", () => {
  assert.equal(
    programmeClass({ title: "Academy Coaching - Girls Only Programme" }),
    "programme-girls",
  );
  assert.equal(
    programmeClass({
      title: "Academy Coaching - Girls Only Seasonal Programme",
    }),
    "programme-girls",
  );
  assert.deepEqual(
    blocks({
      title: "Academy Coaching - Girls Only Programme",
      start: "13:00",
      end: "15:15",
    }),
    [
      { start: "13:00", end: "14:00" },
      { start: "14:15", end: "15:15" },
    ],
  );
});

test("a saved programme type sets the blocks, whatever the name says", () => {
  const session = { title: "Bedok Squad", start: "09:00", end: "12:15" };
  // No type in the name: 1-hour blocks back to back.
  assert.equal(blocks(session).length, 4);
  // Development Centre (DC): 1.5-hour blocks with a 15-minute break.
  assert.deepEqual(blocks({ ...session, type: "dc" }), [
    { start: "09:00", end: "10:30" },
    { start: "10:45", end: "12:15" },
  ]);
  assert.equal(blockWarning({ ...session, type: "dc" }), "");
  assert.equal(
    blockSummary({ ...session, type: "dc" }),
    "09:00–10:30 · break · 10:45–12:15 = 3 h paid",
  );
  assert.equal(programmeType("Academy Coaching - DC Programme"), "dc");
  assert.equal(programmeType("DC - Competition"), "dc-competition");
  assert.equal(
    programmeType("Academy Coaching - School Holiday Programmes"),
    "holiday",
  );
  assert.equal(
    programmeType("Academy Coaching - Pre School Programme"),
    "preschool",
  );
  assert.deepEqual(blocks({ type: "admin", start: "09:00", end: "12:00" }), [
    { start: "09:00", end: "12:00" },
  ]);
});

test("warns when the end time cuts the last block short", () => {
  assert.equal(
    blockWarning({ type: "dc", start: "09:00", end: "12:00" }),
    "The last block is only 1 h 15 min (blocks are 1.5 h). Check the end time.",
  );
  assert.equal(
    blockWarning({ type: "seasonal", start: "16:15", end: "19:30" }),
    "The last block is only 45 min (blocks are 1 h). Check the end time.",
  );
  assert.equal(
    blockWarning({ type: "seasonal", start: "16:15", end: "19:45" }),
    "",
  );
  assert.equal(
    blockWarning({ type: "school", start: "08:00", end: "10:00" }),
    "",
  );
});

test("timesheet rows show what each coach worked in the month", () => {
  const base = { venue: "Hall", capacity: 20, needed: 2, level: "Beginner" };
  const sessions = [
    {
      ...base,
      id: "s1",
      title: "Academy Coaching - Seasonal Programme (Group A)",
      date: "2027-01-05",
      start: "16:15",
      end: "19:45",
      headCoachName: "John Ng",
    },
    {
      ...base,
      id: "s2",
      title: "Academy Coaching - Seasonal Programme (Group A)",
      date: "2027-01-12",
      start: "16:15",
      end: "19:45",
      headCoachName: "John Ng",
    },
    {
      ...base,
      id: "s3",
      title: "Academy Coaching - Seasonal Programme (Group A)",
      date: "2027-02-02",
      start: "16:15",
      end: "19:45",
      headCoachName: "John Ng",
    },
  ];
  const all = [{ start: "16:15", end: "19:45" }];
  const assignments = sessions.map((s) => ({
    id: "a" + s.id,
    sessionId: s.id,
    coachId: "c1",
    slots: all,
  }));
  const drafts = {
    as1: { slots: all, explanation: "", verifiedAt: "x" },
    as2: {
      slots: [{ start: "16:15", end: "18:30" }],
      explanation: "Left early",
      verifiedAt: "x",
      partial: true,
    },
  };
  const ac = coachTimesheetRows(
    { sessions, assignments, drafts },
    "c1",
    "2027-01",
    "2027-01-31T00:00",
  );
  assert.deepEqual(
    ac.map((r) => [r.date, r.paidHours, r.session, r.reason]),
    [
      ["2027-01-05", 3, "Full session", ""],
      ["2027-01-12", 2, "Partial session", "Left early"],
    ],
  );
  const attendance = { "hc:s1": { marks: {}, notes: "", savedAt: "x" } };
  const hc = headCoachTimesheetRows(
    { attendance },
    sessions,
    "2027-01",
    "2027-01-31T00:00",
  );
  assert.deepEqual(
    hc.map((r) => [r.date, r.paidHours, r.session]),
    [
      ["2027-01-05", 3, "Full session"],
      ["2027-01-12", 0, "Not confirmed"],
    ],
  );
});

test("hours read back from the database (keys reordered) still match", () => {
  const fromDb = [
    { end: "19:00", start: "18:00" },
    { end: "20:15", start: "19:15" },
  ] as { start: string; end: string }[];
  assert.equal(
    sameSlots(
      [
        { start: "18:00", end: "19:00" },
        { start: "19:15", end: "20:15" },
      ],
      fromDb,
    ),
    true,
  );
});

test("a session the head coach fully confirmed stays confirmed after undo", () => {
  const state = seed();
  const session = {
    id: "x",
    title: "Academy Coaching - Seasonal Programme",
    date: "2026-12-01",
    start: "16:15",
    end: "17:15",
    venue: "Hall",
    capacity: 20,
    needed: 1,
    level: "Beginner",
    headCoachName: "Maya Chen",
  };
  state.sessions = [session];
  state.assignments = [
    {
      id: "a",
      sessionId: "x",
      coachId: "c1",
      slots: [{ start: "16:15", end: "17:15" }],
    },
  ];
  state.attendance = {
    a: { marks: { "16:15-17:15": "Present" }, savedAt: "t", notes: "" },
    "hc:x": { marks: { "16:15-17:15": "Present" }, savedAt: "t", notes: "" },
  };
  assert.equal(attendanceDone(state, session), true);
  stampConfirmed(state, session, "2026-12-01T20:00");
  assert.equal(sessionConfirmed(state, "x"), true);
  // Undo keeps only the stamp: not recorded any more, but still confirmed.
  state.attendance["hc:x"] = {
    marks: {},
    notes: "",
    savedAt: "",
    sessionConfirmedAt: "2026-12-01T20:00",
  };
  assert.equal(headCoachRecord(state, "x"), undefined);
  assert.equal(attendanceDone(state, session), false);
  assert.equal(sessionConfirmed(state, "x"), true);
});

test("repeat dates follow every N weeks on chosen days until a count or date", () => {
  // Tuesday 5 Jan 2027, weekly, 3 times.
  assert.deepEqual(
    repeatDates("2027-01-05", { every: 1, days: [], end: { count: 3 } }),
    ["2027-01-05", "2027-01-12", "2027-01-19"],
  );
  // Every 2 weeks on Tue and Thu, until 21 Jan.
  assert.deepEqual(
    repeatDates("2027-01-05", {
      every: 2,
      days: [3],
      end: { until: "2027-01-21" },
    }),
    ["2027-01-05", "2027-01-07", "2027-01-19", "2027-01-21"],
  );
});
