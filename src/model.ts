export type Role = "Assistant Coach" | "Head Coach" | "Admin";
export type Slot = { start: string; end: string };
export type Mark = "Present" | "Absent" | "Not marked";
export type Coach = {
  id: string;
  name: string;
  /** Head Coaches this Assistant Coach reports to (set by Admin); usually one. */
  headCoaches?: string[];
};
/** Same head coach name, ignoring case and spaces at the ends. */
export const sameHeadCoach = (a?: string, b?: string) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
/** Whether the coach reports to this Head Coach. */
export const reportsTo = (coach: Coach, headCoach?: string) =>
  (coach.headCoaches ?? []).some((name) => sameHeadCoach(name, headCoach));
/** "A" or "A & B": the Head Coaches a coach reports to. */
export const headCoachesText = (coach: Coach) =>
  (coach.headCoaches ?? []).join(" & ");
export type Session = {
  cancelled?: boolean;
  headCoachName?: string;
  id: string;
  title: string;
  date: string;
  start: string;
  end: string;
  venue: string;
  capacity: number;
  /** Minimum coaches for the session to count as staffed. */
  needed: number;
  /** Most coaches that may be assigned; defaults to needed. */
  maxCoaches?: number;
  level: string;
  /** Programme type; sets the coaching blocks and breaks. Older sessions take it from the name. */
  type?: ProgrammeType;
  /** Block minutes (0 = whole session) and break minutes, for Admin-added types. */
  blockLength?: number;
  breakLength?: number;
};
/** Most coaches that may be assigned to one hour of a session. */
export const maxCoaches = (s: Pick<Session, "needed" | "maxCoaches">) =>
  Math.max(s.needed, s.maxCoaches ?? s.needed);
/** Coaches a session needs, e.g. "2" or "4–6". */
export const coachRange = (s: Pick<Session, "needed" | "maxCoaches">) =>
  maxCoaches(s) > s.needed ? `${s.needed}–${maxCoaches(s)}` : `${s.needed}`;
export type Assignment = {
  id: string;
  sessionId: string;
  coachId: string;
  slots: Slot[];
  lastMinute?: boolean;
  reason?: string;
  cancelled?: boolean;
};
export type PartialReview = {
  /** The partial hours the Head Coach reviewed; a revised claim needs a new review. */
  slots: Slot[];
  decision: "Confirmed" | "Disputed";
  at: string;
};
export type Attendance = {
  marks: Record<string, Mark>;
  savedAt: string;
  notes: string;
  partialReview?: PartialReview;
  /** Set on a head coach's own attendance record (key from headCoachKey). */
  headCoach?: string;
  /**
   * Head coach's own record only: when the session was first fully confirmed
   * (their own attendance and every AC hour). Kept even if they later undo.
   */
  sessionConfirmedAt?: string;
};
/** Attendance key for a head coach confirming their own attendance at a session. */
export const headCoachKey = (sessionId: string) => `hc:${sessionId}`;
/** The head coach's own confirmed attendance for a session, if any (an undone record has no savedAt). */
export const headCoachRecord = (
  state: Pick<State, "attendance">,
  sessionId: string,
): Attendance | undefined => {
  const record = state.attendance[headCoachKey(sessionId)];
  return record?.savedAt ? record : undefined;
};
/** Once a head coach has fully confirmed a session, it stays confirmed. */
export const sessionConfirmed = (
  state: Pick<State, "attendance">,
  sessionId: string,
) => !!state.attendance[headCoachKey(sessionId)]?.sessionConfirmedAt;

export type Verified = {
  slots: Slot[];
  explanation: string;
  verifiedAt: string;
  /** Coach declared a partial session; the Head Coach must confirm it. */
  partial?: boolean;
};
export type Submission = {
  coachId: string;
  month: string;
  version: number;
  sentAt: string;
  records: Record<string, Verified>;
};
export type Resolution = {
  slots: Slot[];
  reason: string;
  by: string;
  at: string;
  fingerprint: string;
};
export type ChangeRequest = {
  originalSlots?: Slot[];
  requestedSlots?: Slot[];
  id: string;
  assignmentId: string;
  reason: string;
  status: "Pending" | "Approved" | "Rejected";
};
export type Audit = {
  at: string;
  actor: string;
  action: string;
  detail: string;
};
export type State = {
  legacyDemoRemoved?: boolean;
  schema: 1;
  sessions: Session[];
  coaches: Coach[];
  assignments: Assignment[];
  availability: Record<string, string[]>;
  availabilitySlots?: Record<string, Record<string, string[]>>;
  availabilitySubmissions?: Record<
    string,
    Record<string, { submittedAt: string }>
  >;
  attendance: Record<string, Attendance>;
  drafts: Record<string, Verified>;
  submissions: Submission[];
  resolutions: Record<string, Resolution>;
  finalised: Record<string, { fingerprint: string; at: string }>;
  requests: ChangeRequest[];
  audit: Audit[];
  /** Programme types Admin added beyond the built-in list. */
  programmeTypes?: ProgrammeTypeInfo[];
};

// Availability belongs to a programme, never to a replacement on the same date.
export function clearProgrammeAvailability(state: State, session: Session) {
  for (const coachId of new Set([
    ...Object.keys(state.availability),
    ...Object.keys(state.availabilitySlots ?? {}),
  ])) {
    const choices = state.availabilitySlots?.[coachId];
    if (choices) delete choices[session.id];
    const hasOtherProgramme = state.sessions.some(
      (s) =>
        s.id !== session.id &&
        !s.cancelled &&
        s.date === session.date &&
        (choices?.[s.id]?.length ?? 0) > 0,
    );
    if (!hasOtherProgramme && state.availability[coachId]) {
      state.availability[coachId] = state.availability[coachId].filter(
        (date) => date !== session.date,
      );
    }
    const month = session.date.slice(0, 7);
    if (!state.availability[coachId]?.some((date) => date.startsWith(month))) {
      const submissions = state.availabilitySubmissions?.[coachId];
      if (submissions) delete submissions[month];
    }
  }
}
export type ReportRow = {
  id: string;
  coach: string;
  coachId: string;
  programme: string;
  date: string;
  venue: string;
  assigned: Slot[];
  head?: Slot[];
  assistant?: Slot[];
  source: string;
  additionReason?: string;
  partial?: boolean;
  partialReason?: string;
  partialReview?: PartialReview;
  /** Partial session submitted but not yet confirmed or disputed by the Head Coach. */
  partialPending?: boolean;
  fingerprint: string;
  resolved?: Resolution;
  final?: Slot[];
  status: string;
};

/** Programme type (the Activity Name): sets the coaching blocks and breaks, and the colour. */
export type ProgrammeType =
  | "seasonal"
  | "girls"
  | "intermediate"
  | "dc"
  | "dc-competition"
  | "rtc"
  | "preschool"
  | "school"
  | "jsa"
  | "community"
  | "holiday"
  | "admin"
  | "dc-trip"
  | "dc-overseas-competition"
  /** Added by Admin; its rule is saved on each session. */
  | `custom-${string}`;
/** length: block minutes (0 = the whole session is one block); rest: unpaid break after each block. */
export type ProgrammeTypeInfo = {
  type: ProgrammeType;
  label: string;
  /** Short name for the colour legend. */
  short: string;
  /** Edge colour for types added by Admin; built-in types are styled in App.css. */
  colour?: string;
  length: number;
  rest: number;
};
export const PROGRAMME_TYPES: ProgrammeTypeInfo[] = [
  {
    type: "seasonal",
    label: "Academy Coaching - Seasonal Programme",
    short: "Seasonal",
    length: 60,
    rest: 15,
  },
  {
    type: "girls",
    label: "Academy Coaching - Girls Only Seasonal Programme",
    short: "Seasonal - Girls Only",
    length: 60,
    rest: 15,
  },
  {
    type: "intermediate",
    label: "Academy Coaching - Intermediate Programme",
    short: "Intermediate",
    length: 60,
    rest: 15,
  },
  {
    type: "dc",
    label: "Academy Coaching - DC Programme",
    short: "DC",
    length: 90,
    rest: 15,
  },
  {
    type: "dc-competition",
    label: "DC - Competition",
    short: "DC - Competition",
    length: 0,
    rest: 0,
  },
  {
    type: "rtc",
    label: "Academy Coaching - RTC Programme",
    short: "RTC",
    length: 60,
    rest: 0,
  },
  {
    type: "preschool",
    label: "Academy Coaching - Pre School Programme",
    short: "Pre School",
    length: 60,
    rest: 0,
  },
  {
    type: "school",
    label: "School Sports Programme - Coaching",
    short: "School Sports",
    length: 60,
    rest: 0,
  },
  {
    type: "jsa",
    label: "Junior Sports Academy - Coaching",
    short: "JSA",
    length: 60,
    rest: 0,
  },
  {
    type: "community",
    label: "Community Outreach Programme",
    short: "Community Outreach",
    length: 60,
    rest: 0,
  },
  {
    type: "holiday",
    label: "Academy Coaching - School Holiday Programmes",
    short: "School Holiday",
    length: 60,
    rest: 0,
  },
  {
    type: "admin",
    label: "Academy Admin Hours",
    short: "Admin Hours",
    length: 0,
    rest: 0,
  },
  {
    type: "dc-trip",
    label: "ABA DC Overseas Training Trip",
    short: "DC Overseas Training",
    length: 0,
    rest: 0,
  },
  {
    type: "dc-overseas-competition",
    label: "ABA DC Overseas Competition",
    short: "DC Overseas Competition",
    length: 0,
    rest: 0,
  },
];
/** Built-in programme types plus those Admin added. */
export const allProgrammeTypes = (
  state?: Pick<State, "programmeTypes">,
): ProgrammeTypeInfo[] => [
  ...PROGRAMME_TYPES,
  ...(state?.programmeTypes ?? []),
];
const typeInfo = (
  type?: ProgrammeType,
  state?: Pick<State, "programmeTypes">,
) => allProgrammeTypes(state).find((t) => t.type === type);
export const programmeTypeLabel = (
  type?: ProgrammeType,
  state?: Pick<State, "programmeTypes">,
) => typeInfo(type, state)?.label ?? "";
/** A custom type's rule, saved on each of its sessions; nothing for built-in types. */
export function sessionRule(
  type: ProgrammeType | undefined,
  state?: Pick<State, "programmeTypes">,
): { blockLength?: number; breakLength?: number } {
  const info = typeInfo(type, state);
  return info && type?.startsWith("custom-")
    ? { blockLength: info.length, breakLength: info.rest }
    : {};
}
/** "1.5-hour blocks with a 15-minute unpaid break between" */
export function blockRuleText(
  type: ProgrammeType,
  state?: Pick<State, "programmeTypes">,
): string {
  return ruleText(typeInfo(type, state)!);
}
/** "1-hour blocks, back to back" for a block length and break, in minutes. */
export function ruleText({ length, rest }: { length: number; rest: number }) {
  if (!length) return "The whole session is one block, no breaks";
  const size = length === 90 ? "1.5-hour" : `${length / 60}-hour`;
  return rest
    ? `${size} blocks with a ${rest}-minute unpaid break between`
    : `${size} blocks, back to back`;
}
/** Programme type from an Activity Name, a short type, or a programme name. */
export function programmeType(
  title: string,
  state?: Pick<State, "programmeTypes">,
): ProgrammeType | undefined {
  const text = title.trim().toLowerCase();
  const exact = allProgrammeTypes(state).find(
    (t) => t.label.toLowerCase() === text || t.type === text,
  );
  if (exact) return exact.type;
  if (/girls only/i.test(title)) return "girls";
  if (/seasonal/i.test(title)) return "seasonal";
  if (/intermediate/i.test(title)) return "intermediate";
  if (/overseas training/i.test(title)) return "dc-trip";
  if (/overseas competition/i.test(title)) return "dc-overseas-competition";
  if (/\bDC\b.*competition/i.test(title)) return "dc-competition";
  if (/\bDC\b|development centre/i.test(title)) return "dc";
  if (/\bRTC\b/i.test(title)) return "rtc";
  if (/pre[- ]?school/i.test(title)) return "preschool";
  if (/school holiday/i.test(title)) return "holiday";
  if (/junior sports academy|\bJSA\b/i.test(title)) return "jsa";
  if (/school/i.test(title)) return "school";
  if (/community outreach/i.test(title)) return "community";
  if (/admin hours/i.test(title)) return "admin";
  return undefined;
}
type Typed = {
  title?: string;
  type?: ProgrammeType;
  blockLength?: number;
  breakLength?: number;
};
/** A session's programme type: as saved, or else from its name. */
export const sessionType = (s: Typed): ProgrammeType | undefined =>
  s.type ?? (s.title === undefined ? undefined : programmeType(s.title));
/** CSS class for a programme's colour; empty for programmes with no type. */
export const programmeClass = (s: Typed) => {
  const type = sessionType(s);
  return type ? `programme-${type}` : "";
};

export const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const time = (value: number) =>
  `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
export const slotKey = (slot: Slot) => `${slot.start}-${slot.end}`;
export const hours = (slots: Slot[] = []) =>
  slots.reduce(
    (sum, slot) => sum + (minutes(slot.end) - minutes(slot.start)) / 60,
    0,
  );
export const slotText = (slots?: Slot[]) =>
  slots === undefined
    ? "Not submitted"
    : slots.length
      ? slots.map((s) => `${s.start}–${s.end}`).join(", ")
      : "0 h · no worked slots";
export function normalize(slots: Slot[]): Slot[] {
  const result: Slot[] = [];
  for (const s of [...slots].sort((a, b) => a.start.localeCompare(b.start))) {
    const last = result.at(-1);
    if (last && s.start <= last.end)
      last.end = last.end > s.end ? last.end : s.end;
    // Rebuild each slot so key order is fixed: the database may store {end, start}.
    else result.push({ start: s.start, end: s.end });
  }
  return result;
}
export const sameSlots = (a: Slot[], b: Slot[]) =>
  JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
/** JSON with object keys sorted, so data read back from the database (which reorders keys) compares equal. */
export const stableJson = (value: unknown) =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a.localeCompare(b),
          ),
        )
      : v,
  );
export function validateSlots(
  slots: Slot[],
  session: Pick<Session, "start" | "end">,
  allowEmpty = false,
): string {
  if (!slots.length && !allowEmpty) return "Add at least one worked time slot.";
  for (const slot of slots) {
    if (
      ![slot.start, slot.end].every((v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v))
    )
      return "Enter valid start and end times.";
    if (slot.start >= slot.end)
      return "End time must be later than start time.";
    if (slot.start < session.start || slot.end > session.end)
      return "Time slots must stay within the session.";
  }
  const sorted = [...slots].sort((a, b) => a.start.localeCompare(b.start));
  if (sorted.some((s, i) => i > 0 && s.start < sorted[i - 1].end))
    return "Time slots cannot overlap.";
  return "";
}
/** Block rule for a session. Untyped programmes run 1-hour blocks back to
 * back; a session given without a title or type is treated as having breaks. */
export function blockRule(s: Typed): { length: number; rest: number } {
  // Sessions of Admin-added types carry their own rule.
  if (s.blockLength !== undefined)
    return { length: s.blockLength, rest: s.breakLength ?? 0 };
  const info = typeInfo(sessionType(s));
  if (info) return { length: info.length, rest: info.rest };
  return s.title === undefined
    ? { length: 60, rest: 15 }
    : { length: 60, rest: 0 };
}
export const hasBreaks = (s: Typed) => blockRule(s).rest > 0;
export function blocks(
  session: Pick<Session, "start" | "end"> & Typed,
): Slot[] {
  const result = [];
  const sessionStart = minutes(session.start);
  const sessionEnd = minutes(session.end);
  const { length, rest } = blockRule(session);
  if (!length) return [{ start: session.start, end: session.end }];
  let blockStart = sessionStart;
  while (blockStart < sessionEnd) {
    const blockEnd = Math.min(blockStart + length, sessionEnd);
    result.push({ start: time(blockStart), end: time(blockEnd) });
    // The next block starts after an unpaid break where the programme has breaks.
    blockStart += length + rest;
  }
  return result;
}
const span = (m: number) =>
  m % 30 === 0 && m >= 60
    ? `${m / 60} h`
    : m > 60
      ? `${Math.floor(m / 60)} h ${m % 60} min`
      : `${m} min`;
/** Why a session's times don't fit its blocks evenly, or "" when they do. */
export function blockWarning(
  session: Pick<Session, "start" | "end"> & Typed,
): string {
  if (!session.start || !session.end || session.start >= session.end) return "";
  const { length } = blockRule(session);
  if (!length) return "";
  const list = blocks(session);
  const last = list[list.length - 1];
  const short = minutes(last.end) - minutes(last.start);
  return short < length
    ? `The last block is only ${span(short)} (blocks are ${span(length)}). Check the end time.`
    : "";
}
/** "16:15–17:15 · break · 17:30–18:30 = 2 h paid" */
export function blockSummary(
  session: Pick<Session, "start" | "end"> & Typed,
): string {
  if (!session.start || !session.end || session.start >= session.end) return "";
  const list = blocks(session);
  const gap = hasBreaks(session) ? " · break · " : " · ";
  const paid = list.reduce(
    (sum, b) => sum + minutes(b.end) - minutes(b.start),
    0,
  );
  return `${list.map((b) => `${b.start}–${b.end}`).join(gap)} = ${span(paid)} paid`;
}
export function assignmentBlocks(a: Assignment, s: Session): Slot[] {
  return blocks(s).flatMap((b) =>
    a.slots.flatMap((slot) => {
      const start = slot.start > b.start ? slot.start : b.start;
      const end = slot.end < b.end ? slot.end : b.end;
      return start < end ? [{ start, end }] : [];
    }),
  );
}

/** The hour blocks a coach can claim in their timesheet: one per session block
 * (unpaid breaks between blocks are never claimable). Where the assignment only
 * partly covers a block (last-minute cover), the option is that covered part. */
export function timesheetBlocks(a: Assignment, s: Session): Slot[] {
  const pieces = assignmentBlocks(a, s);
  return blocks(s).map(
    (b) => pieces.find((p) => p.start >= b.start && p.end <= b.end) ?? b,
  );
}
/** Which timesheet blocks are fully covered by the given worked slots. */
export function coveredBlocks(options: Slot[], worked: Slot[]): Slot[] {
  return options.filter((o) =>
    normalize(worked).some((w) => w.start <= o.start && w.end >= o.end),
  );
}

/** Check if a coach has any assignment overlapping with the given slots on the same date.
 * Allow overlap if sessions are at different venues. */
export function hasCrossProgrammeOverlap(
  state: Pick<State, "assignments" | "sessions">,
  coachId: string,
  sessionId: string,
  slots: Slot[],
  excludeAssignmentId?: string,
): boolean {
  const targetSession = state.sessions.find((s) => s.id === sessionId);
  if (!targetSession) return false;

  return state.assignments.some((a) => {
    if (a.cancelled) return false;
    if (a.coachId !== coachId) return false;
    if (a.sessionId === sessionId) return false;
    if (excludeAssignmentId && a.id === excludeAssignmentId) return false;

    const otherSession = state.sessions.find((s) => s.id === a.sessionId);
    if (!otherSession) return false;
    // Only check overlaps on the same date (cross-programme same day)
    if (otherSession.date !== targetSession.date) return false;

    // Allow same-time sessions if venue is different
    if (otherSession.venue !== targetSession.venue) return false;

    const otherBlocks = assignmentBlocks(a, otherSession);
    return slots.some((slot) =>
      otherBlocks.some(
        (other) => slot.start < other.end && other.start < slot.end,
      ),
    );
  });
}

/** Check if a new/updated programme would overlap with an existing programme at the same venue and time.
 * Returns the conflicting session if found, otherwise undefined. */
export function findProgrammeOverlap(
  state: Pick<State, "sessions">,
  venue: string,
  date: string,
  start: string,
  end: string,
  excludeSessionId?: string,
): Session | undefined {
  return state.sessions.find((s) => {
    if (s.cancelled) return false;
    if (excludeSessionId && s.id === excludeSessionId) return false;
    if (s.venue !== venue) return false;
    if (s.date !== date) return false;
    // Check time overlap: new session's time range overlaps with existing
    return start < s.end && s.start < end;
  });
}

/** Check if a head coach is already the head coach of another session at the same date and overlapping time.
 * Returns the conflicting session if found, otherwise undefined. */

/**
 * The coach's confirmed hours for an assignment, if any. A confirmation counts as soon as it is
 * made (no monthly send); timesheets sent before that change are still read as a fallback.
 */
export function submittedRecord(
  state: Pick<State, "submissions" | "drafts">,
  a: Pick<Assignment, "id" | "coachId">,
  s: Pick<Session, "date">,
): Verified | undefined {
  const draft = state.drafts[a.id];
  if (draft?.verifiedAt) return draft;
  return state.submissions
    .filter((v) => v.coachId === a.coachId && v.month === s.date.slice(0, 7))
    .at(-1)?.records[a.id];
}
/** A submitted partial session still waiting for the Head Coach's decision. */
export function partialPending(
  state: Pick<State, "submissions" | "drafts" | "attendance">,
  a: Pick<Assignment, "id" | "coachId">,
  s: Pick<Session, "date">,
): boolean {
  const record = submittedRecord(state, a, s);
  if (!record?.partial) return false;
  const review = state.attendance[a.id]?.partialReview;
  return !review || !sameSlots(review.slots, record.slots);
}

/** A coach can confirm (or change) their hours once the session ends, until Admin approves its month. */
export function canVerify(
  s: Session,
  now: string,
  state?: Pick<State, "finalised">,
) {
  // Both strings are SGT wall-clock ISO values, independent of the browser timezone.
  return `${s.date}T${s.end}` <= now && !state?.finalised[s.date.slice(0, 7)];
}
export const sgtNow = () =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Singapore",
    dateStyle: "short",
    timeStyle: "short",
  })
    .format(new Date())
    .replace(" ", "T");
export function reportRows(state: State): ReportRow[] {
  return state.assignments
    .filter((a) => !a.cancelled)
    .map((a) => {
      const s = state.sessions.find((s) => s.id === a.sessionId)!;
      const record = state.attendance[a.id];
      const ab = assignmentBlocks(a, s);
      const head =
        record &&
        ab.every(
          (b) =>
            record.marks[slotKey(b)] &&
            record.marks[slotKey(b)] !== "Not marked",
        )
          ? ab.filter((b) => record.marks[slotKey(b)] === "Present")
          : undefined;
      const coachRecord = submittedRecord(state, a, s);
      const assistant = coachRecord?.slots;
      const partial = !!coachRecord?.partial;
      const pending = partialPending(state, a, s);
      const fingerprint = stableJson([
        head,
        assistant,
        record?.savedAt,
        coachRecord?.verifiedAt,
      ]);
      const resolution = state.resolutions[a.id];
      const resolved =
        resolution?.fingerprint === fingerprint ? resolution : undefined;
      const final = pending
        ? undefined
        : (resolved?.slots ??
          (head && assistant && sameSlots(head, assistant)
            ? normalize(head)
            : undefined));
      const status = pending
        ? "Partial · awaiting Head Coach"
        : resolved
          ? "Resolved · to verify"
          : head === undefined || assistant === undefined
            ? "Missing source"
            : final
              ? "Matched · to verify"
              : "Admin review";
      return {
        id: a.id,
        coach: state.coaches.find((c) => c.id === a.coachId)!.name,
        coachId: a.coachId,
        programme: s.title,
        date: s.date,
        venue: s.venue,
        assigned: a.slots,
        additionReason: a.lastMinute ? a.reason : undefined,
        partial,
        partialReason: partial ? coachRecord?.explanation : undefined,
        partialReview: partial ? record?.partialReview : undefined,
        partialPending: pending,
        head,
        assistant,
        source: a.lastMinute ? "Last-minute cover" : "Head Coach",
        fingerprint,
        resolved,
        final,
        status,
      };
    });
}
export const sheetFingerprint = (rows: ReportRow[]) =>
  JSON.stringify(rows.map((r) => [r.id, r.fingerprint, r.resolved?.at]));
export function isFinalised(state: State, month: string, rows: ReportRow[]) {
  return (
    !!rows.length &&
    rows.every((r) => r.final !== undefined) &&
    state.finalised[month]?.fingerprint === sheetFingerprint(rows)
  );
}
export const csvCell = (value: unknown) =>
  `"${String(value ?? "")
    .replace(/^[=+@\-\t\r]/, "'$&")
    .replaceAll('"', '""')}"`;
export const toCsv = (rows: unknown[][]) =>
  "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");

export function seed(): State {
  const coaches = [
    "Marcus Tan",
    "Ryan Coo",
    "Priya Nair",
    "Aisyah Rahman",
    "Sarah Koh",
    "Danish Hakim",
  ].map((name, i) => ({ id: `c${i + 1}`, name }));
  return {
    schema: 1,
    legacyDemoRemoved: true,
    coaches,
    sessions: [],
    assignments: [],
    attendance: {},
    drafts: {},
    submissions: [],
    availability: {},
    availabilitySubmissions: {},
    requests: [],
    resolutions: {},
    finalised: {},
    audit: [],
  };
}

/** Seasons run by calendar quarter: Jan–Mar, Apr–Jun, Jul–Sep, Oct–Dec. */
export function seasonOf(date: string): {
  start: string;
  end: string;
  label: string;
} {
  const year = Number(date.slice(0, 4));
  const first = Math.floor((Number(date.slice(5, 7)) - 1) / 3) * 3 + 1;
  const last = first + 2;
  const pad = (n: number) => String(n).padStart(2, "0");
  const lastDay = new Date(Date.UTC(year, last, 0)).getUTCDate();
  const names = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return {
    start: `${year}-${pad(first)}-01`,
    end: `${year}-${pad(last)}-${pad(lastDay)}`,
    label: `${names[first - 1]}–${names[last - 1]} ${year}`,
  };
}
/** The recurring series a session belongs to: same programme, venue, weekday,
 * time and head coach, from this session to the end of its season. */
export function seriesSessions(
  state: Pick<State, "sessions">,
  session: Session,
): Session[] {
  const start = new Date(session.date + "T00:00:00Z");
  const last = seasonOf(session.date).end;
  const weekday = start.getUTCDay();
  return state.sessions
    .filter(
      (s) =>
        !s.cancelled &&
        s.title === session.title &&
        s.venue === session.venue &&
        s.start === session.start &&
        s.end === session.end &&
        (s.headCoachName ?? "").trim().toLowerCase() ===
          (session.headCoachName ?? "").trim().toLowerCase() &&
        s.date >= session.date &&
        s.date <= last &&
        new Date(s.date + "T00:00:00Z").getUTCDay() === weekday,
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Whether a coach is available for a session, or for one hour block of it.
 * A ticked day with no hours chosen for that programme means the whole day,
 * including programmes added after the coach submitted. */
export function isAvailable(
  state: Pick<State, "availability" | "availabilitySlots">,
  coachId: string,
  session: Pick<Session, "id" | "date">,
  blockStart?: string,
): boolean {
  if (!state.availability[coachId]?.includes(session.date)) return false;
  const hours = state.availabilitySlots?.[coachId]?.[session.id];
  if (hours === undefined) return true;
  return blockStart === undefined
    ? hours.length > 0
    : hours.includes(blockStart);
}
/** End of the availability window: the next 31 March on or after today. */
export function seasonEnd(today: string): string {
  const year = Number(today.slice(0, 4));
  return today <= `${year}-03-31` ? `${year}-03-31` : `${year + 1}-03-31`;
}

/** Hours a head coach attended: every block on their own record not marked Absent ("didn't attend" marks all Absent). */
export const headCoachWorked = (
  state: Pick<State, "attendance">,
  s: Session,
): Slot[] => {
  const record = headCoachRecord(state, s.id);
  return record
    ? blocks(s).filter((b) => record.marks[slotKey(b)] !== "Absent")
    : [];
};
/**
 * A head coach has finished a session once they recorded their own attendance (attended or not),
 * marked every assigned AC hour, and reviewed any partial sessions.
 */
export function attendanceDone(state: State, s: Session): boolean {
  if (!headCoachRecord(state, s.id)) return false;
  return state.assignments
    .filter((a) => a.sessionId === s.id && !a.cancelled && a.slots.length > 0)
    .every(
      (a) =>
        !!state.attendance[a.id]?.savedAt &&
        assignmentBlocks(a, s).every((b) =>
          ["Present", "Absent"].includes(
            state.attendance[a.id]?.marks[slotKey(b)],
          ),
        ) &&
        !partialPending(state, a, s),
    );
}
/**
 * After a head coach saves, stamp the session as confirmed the first time it is fully done.
 * Only for the head coach in charge: the stamp lives on their own record.
 */
export function stampConfirmed(state: State, s: Session, now: string) {
  const key = headCoachKey(s.id);
  const record = state.attendance[key];
  if (record && !record.sessionConfirmedAt && attendanceDone(state, s))
    record.sessionConfirmedAt = now;
}
export type HeadCoachRow = {
  sessionId: string;
  headCoach: string;
  programme: string;
  date: string;
  venue: string;
  start: string;
  end: string;
  /** Paid hours for the session: its hour blocks (breaks unpaid). */
  paidHours: number;
  status: "Confirmed" | "Did not attend" | "Not confirmed" | "Upcoming";
  confirmedAt?: string;
};
/** Head coaches' own attendance for a month, one row per session they are in charge of. */
export function headCoachRows(
  state: Pick<State, "sessions" | "attendance">,
  month: string,
  now: string,
): HeadCoachRow[] {
  return state.sessions
    .filter((s) => !s.cancelled && s.headCoachName && s.date.startsWith(month))
    .map((s) => {
      const record = headCoachRecord(state, s.id);
      return {
        sessionId: s.id,
        headCoach: s.headCoachName!.trim(),
        programme: s.title,
        date: s.date,
        venue: s.venue,
        start: s.start,
        end: s.end,
        paidHours: hours(record ? headCoachWorked(state, s) : blocks(s)),
        status: record
          ? headCoachWorked(state, s).length
            ? ("Confirmed" as const)
            : ("Did not attend" as const)
          : `${s.date}T${s.start}` <= now
            ? ("Not confirmed" as const)
            : ("Upcoming" as const),
        confirmedAt: record?.savedAt,
      };
    })
    .sort(
      (a, b) =>
        a.headCoach.localeCompare(b.headCoach) ||
        a.date.localeCompare(b.date) ||
        a.start.localeCompare(b.start),
    );
}

/** Set one coach's slots on one session: update, cancel or create the assignment. */
export function applyCoach(
  s: State,
  sessionId: string,
  coachId: string,
  selected: Slot[],
) {
  const existing = s.assignments.find(
    (a) => !a.cancelled && a.sessionId === sessionId && a.coachId === coachId,
  );
  if (existing) {
    if (slotText(existing.slots) === slotText(selected)) return;
    if (selected.length) existing.slots = selected;
    else existing.cancelled = true; // Keep original evidence for cancelled assignment history.
    // Do not silently approve a pending request with different requested slots.
    for (const request of s.requests.filter(
      (r) => r.assignmentId === existing.id && r.status === "Pending",
    ))
      request.status =
        slotText(request.requestedSlots ?? []) === slotText(selected)
          ? "Approved"
          : "Rejected";
  } else if (selected.length)
    s.assignments.push({
      id: crypto.randomUUID(),
      sessionId,
      coachId,
      slots: selected,
    });
}

/** One line of a coach's generated monthly timesheet. */
export type TimesheetRow = {
  date: string;
  programme: string;
  venue: string;
  time: string;
  /** Hour blocks worked, e.g. "09:15–10:15, 10:30–11:30". */
  worked: string;
  paidHours: number;
  session:
    | "Full session"
    | "Partial session"
    | "Not verified"
    | "Not confirmed"
    | "Did not attend";
  reason: string;
};
const byTime = (a: Session, b: Session) =>
  a.date.localeCompare(b.date) || a.start.localeCompare(b.start);

/** Assistant Coach: completed sessions in the month, as they verified them. */
export function coachTimesheetRows(
  state: Pick<State, "sessions" | "assignments" | "drafts">,
  coachId: string,
  month: string,
  now: string,
): TimesheetRow[] {
  return state.assignments
    .filter((a) => !a.cancelled && a.coachId === coachId)
    .map((a) => ({ a, s: state.sessions.find((s) => s.id === a.sessionId) }))
    .filter(
      (x): x is { a: Assignment; s: Session } =>
        !!x.s &&
        !x.s.cancelled &&
        x.s.date.startsWith(month) &&
        `${x.s.date}T${x.s.end}` <= now,
    )
    .sort((x, y) => byTime(x.s, y.s))
    .map(({ a, s }) => {
      const draft = state.drafts[a.id];
      const worked = draft?.verifiedAt
        ? coveredBlocks(timesheetBlocks(a, s), draft.slots)
        : [];
      return {
        date: s.date,
        programme: s.title,
        venue: s.venue,
        time: `${s.start}–${s.end}`,
        worked: worked.length ? slotText(worked) : "",
        paidHours: hours(worked),
        session: !draft?.verifiedAt
          ? "Not verified"
          : draft.partial
            ? "Partial session"
            : "Full session",
        reason: draft?.verifiedAt ? draft.explanation : "",
      };
    });
}

/** Head Coach: their started sessions in the month, paid when they confirmed. */
export function headCoachTimesheetRows(
  state: Pick<State, "attendance">,
  sessions: Session[],
  month: string,
  now: string,
): TimesheetRow[] {
  return sessions
    .filter(
      (s) =>
        !s.cancelled &&
        s.date.startsWith(month) &&
        `${s.date}T${s.start}` <= now,
    )
    .sort(byTime)
    .map((s) => {
      const confirmed = !!headCoachRecord(state, s.id);
      const worked = headCoachWorked(state, s);
      return {
        date: s.date,
        programme: s.title,
        venue: s.venue,
        time: `${s.start}–${s.end}`,
        worked: worked.length ? slotText(worked) : "",
        paidHours: hours(worked),
        session: !confirmed
          ? "Not confirmed"
          : !worked.length
            ? "Did not attend"
            : worked.length < blocks(s).length
              ? "Partial session"
              : "Full session",
        reason: "",
      };
    });
}

/** How a new programme repeats, like a calendar's custom recurrence. */
export type Repeat = {
  /** Every this many weeks. */
  every: number;
  /** Weekdays, 0 = Monday … 6 = Sunday. */
  days: number[];
  /** Stop after this many sessions, or on this date (inclusive). */
  end: { count: number } | { until: string };
};
/** Most sessions one repeat can create. */
export const REPEAT_LIMIT = 100;
/** The dates a repeating programme falls on, starting from (and including) its first date. */
export function repeatDates(first: string, repeat: Repeat): string[] {
  const day = (iso: string) =>
    Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const DAY = 86400000;
  const start = day(first);
  if (!Number.isFinite(start)) return [];
  const weekday = (ms: number) => (new Date(ms).getUTCDay() + 6) % 7;
  const monday = start - weekday(start) * DAY;
  const every = Math.max(1, Math.floor(repeat.every) || 1);
  const until = "until" in repeat.end ? day(repeat.end.until) : Infinity;
  const count =
    "count" in repeat.end
      ? Math.min(repeat.end.count, REPEAT_LIMIT)
      : REPEAT_LIMIT;
  const days = new Set([...repeat.days, weekday(start)]);
  const result: string[] = [];
  // Look ahead at most two years.
  for (
    let ms = start;
    ms <= start + 730 * DAY && result.length < count;
    ms += DAY
  ) {
    if (ms > until) break;
    const week = Math.floor((ms - monday) / (7 * DAY));
    if (week % every === 0 && days.has(weekday(ms))) result.push(iso(ms));
  }
  return result;
}

const TYPE_COLOURS = [
  "#0f766e",
  "#b45309",
  "#7c3aed",
  "#be123c",
  "#15803d",
  "#1d4ed8",
  "#a16207",
  "#9d174d",
];
/** Add a programme type (Activity Name) to the state; returns its id. */
export function addProgrammeType(
  s: State,
  label: string,
  rule: { length: number; rest: number },
): ProgrammeType {
  const slug =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "type";
  let type = `custom-${slug}` as ProgrammeType;
  for (let n = 2; allProgrammeTypes(s).some((t) => t.type === type); n++)
    type = `custom-${slug}-${n}` as ProgrammeType;
  const custom = s.programmeTypes ?? [];
  s.programmeTypes = [
    ...custom,
    {
      type,
      label,
      short: label,
      length: rule.length,
      rest: rule.length ? rule.rest : 0,
      colour: TYPE_COLOURS[custom.length % TYPE_COLOURS.length],
    },
  ];
  return type;
}

/** A coach's active assignment to a session. */
export const activeAssignment = (state: State, coachId: string, s: Session) =>
  state.assignments.find(
    (a) => !a.cancelled && a.sessionId === s.id && a.coachId === coachId,
  );
/** The assignment has a change request waiting for the head coach. */
export const pendingRequest = (state: State, a: Assignment) =>
  state.requests.some((r) => r.assignmentId === a.id && r.status === "Pending");

/** An assistant coach's upcoming assigned session they can still ask to leave. */
export function canAskToLeave(
  state: State,
  coachId: string,
  s: Session,
  now: string,
) {
  const a = activeAssignment(state, coachId, s);
  return (
    !!a &&
    !s.cancelled &&
    `${s.date}T${s.start}` > now &&
    !pendingRequest(state, a)
  );
}
export function leaveRequested(state: State, coachId: string, s: Session) {
  const a = activeAssignment(state, coachId, s);
  return !!a && pendingRequest(state, a);
}
