import { MonthNavigation } from "./MonthNavigation";
import { FileSpreadsheet } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { GenerateTimesheet, type TimesheetPerson } from "./TimesheetExport";
import { accountRequest, type Account } from "./accounts";
import { cloudEnabled } from "./dataConfig";
import { Link, useSearchParams } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { Badge, Button, Heading, Modal, SlotsEditor } from "./components";
import { useStore } from "./store";
import {
  headCoachRows,
  hours,
  isFinalised,
  reportRows,
  sheetFingerprint,
  slotText,
  submittedRecord,
  validateSlots,
} from "./model";
import type { HeadCoachRow, ReportRow, Slot } from "./model";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type ReviewGroup = "awaiting" | "review" | "ready" | "approved";
function reviewGroup(row: ReportRow, approved: boolean): ReviewGroup {
  if (
    row.partialPending ||
    row.head === undefined ||
    row.assistant === undefined
  )
    return "awaiting";
  if (row.final !== undefined) return approved ? "approved" : "ready";
  return "review";
}
function reviewStatus(row: ReportRow, approved: boolean) {
  const group = reviewGroup(row, approved);
  if (group === "approved") return "Approved";
  if (group === "ready") return row.resolved ? "Resolved" : "Matched";
  if (group === "review")
    return row.partialReview?.decision === "Disputed"
      ? "Partial disputed by HC"
      : "Hours differ";
  if (row.partialPending) return "Partial · Head Coach to confirm";
  if (row.head === undefined && row.assistant === undefined)
    return "Waiting for both";
  return row.head === undefined
    ? "Head Coach to confirm"
    : "Hours not confirmed";
}
function SourceSlots({
  title,
  slots,
  other,
}: {
  title: string;
  slots?: Slot[];
  other?: Slot[];
}) {
  return (
    <section className="card stack">
      <h3>{title}</h3>
      {slots === undefined ? (
        <p className="report-missing">Not submitted</p>
      ) : (
        <>
          <strong>{hours(slots)} h recorded</strong>
          {!slots.length && <p>Confirmed: no worked hours</p>}
          <ul className="report-slot-list">
            {slots
              .flatMap((slot) => {
                const boundaries = [
                  ...new Set([
                    slot.start,
                    slot.end,
                    ...(other ?? [])
                      .flatMap((s) => [s.start, s.end])
                      .filter((t) => t > slot.start && t < slot.end),
                  ]),
                ].sort();
                return boundaries
                  .slice(0, -1)
                  .map((start, i) => ({ start, end: boundaries[i + 1] }));
              })
              .map((slot, i) => {
                const covered =
                  other !== undefined &&
                  other.some((s) => s.start <= slot.start && s.end >= slot.end);
                return (
                  <li
                    key={i}
                    className={
                      other !== undefined && !covered
                        ? "report-slot-difference"
                        : ""
                    }
                  >
                    {slot.start}–{slot.end}
                    {other !== undefined && !covered && (
                      <small>Different from the other record</small>
                    )}
                  </li>
                );
              })}
          </ul>
        </>
      )}
    </section>
  );
}
/** One person's month: an Assistant Coach's records, or a Head Coach's own sessions. */
type Person = {
  key: string;
  name: string;
  role: "Assistant Coach" | "Head Coach";
  sessions: number;
  hours: number;
  /** Records Admin must decide (HC and AC disagree). */
  fix: number;
  /** What the person is still waiting on, or "" when nothing. */
  waiting: string;
  rows: ReportRow[];
  head: HeadCoachRow[];
};
const statusOf = (p: Person, approved: boolean) =>
  p.fix
    ? { text: `${p.fix} to fix`, tone: "warning", rank: 0 }
    : p.waiting
      ? { text: p.waiting, tone: "", rank: 1 }
      : approved && p.role === "Assistant Coach"
        ? { text: "Approved", tone: "success", rank: 3 }
        : { text: "Ready", tone: "success", rank: 2 };
const headStatus: Record<HeadCoachRow["status"], string> = {
  Confirmed: "Attended",
  "Did not attend": "Did not attend",
  "Not confirmed": "Not recorded",
  Upcoming: "Upcoming",
};
const longDate = (date: string) => format(parseISO(date), "EEE d MMM");

export function Reports() {
  const { state, commit, now, notify } = useStore();
  const [params, setParams] = useSearchParams();
  const requestedMonth = params.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth)
    ? requestedMonth
    : now.slice(0, 7);
  const query = params.get("q") ?? "";
  // Old links (e.g. from the to-do list) name a coach; open their summary.
  const personKey =
    params.get("person") ??
    (params.get("coach") ? `ac:${params.get("coach")}` : "");
  const [detail, setDetail] = useState<string | null>(null),
    [decision, setDecision] = useState(""),
    [slots, setSlots] = useState<Slot[]>([]),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [originalEvidence, setOriginalEvidence] = useState("");
  const [verify, setVerify] = useState(false),
    [approvalEvidence, setApprovalEvidence] = useState("");
  // SportSync IDs for the timesheets, from the live accounts (by name).
  const [sportsync, setSportsync] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!cloudEnabled) return;
    let active = true;
    accountRequest({ action: "list" })
      .then((data: { accounts: Account[] }) => {
        if (active)
          setSportsync(
            Object.fromEntries(
              data.accounts.map((a) => [
                a.full_name.trim().toLowerCase(),
                a.sportsync_id,
              ]),
            ),
          );
      })
      .catch(() => {
        /* Timesheets fall back to the coach id. */
      });
    return () => {
      active = false;
    };
  }, []);
  const timesheetFor = (p: Person): TimesheetPerson => ({
    name: p.name,
    role: p.role,
    coachId: p.key.startsWith("ac:") ? p.key.slice(3) : undefined,
    sportsyncId: sportsync[p.name.trim().toLowerCase()],
  });
  const all = useMemo(
    () => reportRows(state).filter((r) => r.date.startsWith(month)),
    [state, month],
  );
  const completed = all.filter((r) => {
    const assignment = state.assignments.find((a) => a.id === r.id);
    const session = state.sessions.find((s) => s.id === assignment?.sessionId);
    return session && `${session.date}T${session.end}` <= now;
  });
  const approved =
    completed.every((r) => r.head !== undefined && r.assistant !== undefined) &&
    isFinalised(state, month, completed);
  const blocking = completed.filter(
    (r) =>
      r.final === undefined ||
      r.head === undefined ||
      r.assistant === undefined,
  );
  const headRows = headCoachRows(state, month, now).filter(
    (r) => r.status !== "Upcoming",
  );
  const byDate = (a: ReportRow, b: ReportRow) =>
    a.date.localeCompare(b.date) || a.programme.localeCompare(b.programme);
  const people: Person[] = [
    ...[...new Set(completed.map((r) => r.coachId))].map((coachId) => {
      const rows = completed.filter((r) => r.coachId === coachId).sort(byDate);
      const waitingHc = rows.filter(
        (r) => r.head === undefined || r.partialPending,
      ).length;
      const waitingAc = rows.filter((r) => r.assistant === undefined).length;
      return {
        key: `ac:${coachId}`,
        name: rows[0].coach,
        role: "Assistant Coach" as const,
        sessions: rows.length,
        hours: rows.reduce((sum, r) => sum + hours(r.final ?? []), 0),
        fix: rows.filter((r) => reviewGroup(r, approved) === "review").length,
        waiting: [
          waitingAc && `Hours not confirmed (${waitingAc})`,
          waitingHc && `Head Coach to confirm (${waitingHc})`,
        ]
          .filter(Boolean)
          .join(" · "),
        rows,
        head: [],
      };
    }),
    ...[...new Set(headRows.map((r) => r.headCoach))].map((name) => {
      const head = headRows.filter((r) => r.headCoach === name);
      const missing = head.filter((r) => r.status === "Not confirmed").length;
      return {
        key: `hc:${name}`,
        name,
        role: "Head Coach" as const,
        sessions: head.length,
        hours: head
          .filter((r) => r.status === "Confirmed")
          .reduce((sum, r) => sum + r.paidHours, 0),
        fix: 0,
        waiting: missing ? `Own attendance not recorded (${missing})` : "",
        rows: [],
        head,
      };
    }),
  ].sort(
    (a, b) =>
      statusOf(a, approved).rank - statusOf(b, approved).rank ||
      a.role.localeCompare(b.role) ||
      a.name.localeCompare(b.name),
  );
  const shown = people.filter(
    (p) => !query || p.name.toLowerCase().includes(query.toLowerCase()),
  );
  const person = people.find((p) => p.key === personKey);
  const toFix = people.reduce((sum, p) => sum + p.fix, 0);
  const waitingPeople = people.filter((p) => !p.fix && p.waiting).length;
  const acHours = completed.reduce((sum, r) => sum + hours(r.final ?? []), 0);
  const hcHours = people
    .filter((p) => p.role === "Head Coach")
    .reduce((sum, p) => sum + p.hours, 0);
  const row = all.find((r) => r.id === detail);
  const assignment = state.assignments.find((a) => a.id === detail);
  const session = state.sessions.find((s) => s.id === assignment?.sessionId);
  const changed =
    !!row &&
    originalEvidence !== JSON.stringify([row.fingerprint, row.resolved]);
  function change(values: Record<string, string>) {
    const next = new URLSearchParams(params);
    next.set("month", month);
    next.delete("coach");
    Object.entries(values).forEach(([key, value]) =>
      value ? next.set(key, value) : next.delete(key),
    );
    setParams(next);
  }
  function open(r: ReportRow) {
    setDetail(r.id);
    setDecision("");
    setSlots([]);
    setReason("");
    setError("");
    setOriginalEvidence(JSON.stringify([r.fingerprint, r.resolved]));
  }
  async function saveResolution(nextRecord: boolean) {
    if (!row || !session || changed) return;
    if (!decision || !reason.trim()) {
      setError("Choose a decision and enter the reason or evidence.");
      return;
    }
    const problem = validateSlots(slots, session, true);
    if (problem) {
      setError(problem);
      return;
    }
    // Next difference: this person's first, then anyone's.
    const next = [...(person?.rows ?? []), ...completed].find(
      (r) => r.id !== row.id && reviewGroup(r, approved) === "review",
    );
    const saved = await commit(
      "Attendance difference resolved",
      `${row.coach} - ${row.date}`,
      (s) => {
        const fresh = reportRows(s).find((r) => r.id === row.id);
        if (
          !fresh ||
          JSON.stringify([fresh.fingerprint, fresh.resolved]) !==
            originalEvidence
        )
          throw new Error(
            "Attendance changed. Reopen the record before saving.",
          );
        s.resolutions[row.id] = {
          slots,
          reason: reason.trim(),
          by: "Admin",
          at: new Date().toISOString(),
          fingerprint: fresh.fingerprint,
        };
      },
    ).catch((cause: unknown) => {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to save. Please try again.",
      );
      return false;
    });
    if (saved) {
      if (nextRecord && next) open(next);
      else {
        setDetail(null);
        if (nextRecord) notify("No more differences to fix this month.");
      }
    }
  }
  const totals = acHours;
  const hoursText = (slots?: Slot[]) =>
    slots === undefined ? "Not yet" : `${hours(slots)} h`;
  async function excel() {
    setBusy(true);
    try {
      const { default: writeExcel } =
        await import("write-excel-file/universal");
      const head = (titles: string[]) =>
        titles.map((value) => ({ value, fontWeight: "bold" as const }));
      const summary = [
        head(["Name", "Role", "Sessions", "Hours", "Status"]),
        ...people.map((p) => [
          { value: p.name },
          { value: p.role },
          { value: p.sessions },
          { value: p.hours },
          { value: statusOf(p, approved).text },
        ]),
      ];
      const sessions = [
        head([
          "Name",
          "Role",
          "Date",
          "Programme",
          "Venue",
          "Head Coach record (h)",
          "Coach record (h)",
          "Paid hours",
          "Status",
        ]),
        ...people.flatMap((p) =>
          p.role === "Assistant Coach"
            ? p.rows.map((r) => [
                { value: p.name },
                { value: p.role },
                { value: r.date },
                { value: r.programme },
                { value: r.venue },
                r.head === undefined ? null : { value: hours(r.head) },
                r.assistant === undefined
                  ? null
                  : { value: hours(r.assistant) },
                r.final === undefined ? null : { value: hours(r.final) },
                { value: reviewStatus(r, approved) },
              ])
            : p.head.map((r) => [
                { value: p.name },
                { value: p.role },
                { value: r.date },
                { value: r.programme },
                { value: r.venue },
                null,
                null,
                { value: r.status === "Confirmed" ? r.paidHours : 0 },
                { value: headStatus[r.status] },
              ]),
        ),
      ];
      const blob = await writeExcel([
        {
          data: summary,
          sheet: "Summary",
          stickyRowsCount: 1,
          columns: [
            { width: 30 },
            { width: 16 },
            { width: 10 },
            { width: 10 },
            { width: 40 },
          ],
        },
        {
          data: sessions,
          sheet: "Sessions",
          stickyRowsCount: 1,
          columns: [
            { width: 30 },
            { width: 16 },
            { width: 12 },
            { width: 50 },
            { width: 28 },
            { width: 12 },
            { width: 12 },
            { width: 12 },
            { width: 30 },
          ],
        },
      ]).toBlob();
      download(blob, `${approved ? "approved" : "draft"}-hours-${month}.xlsx`);
      notify("Excel workbook downloaded.");
    } catch (cause) {
      console.error("Excel export failed", cause);
      notify("Excel export failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Attendance/Timesheet Reports"
        subtitle="Each coach's hours for the month. Fix any differences, then approve and download."
        action={
          <MonthNavigation
            month={month}
            onChange={(month) => change({ month, person: "" })}
            picker
          />
        }
      />
      <section className="card stack" aria-label="Month summary">
        <div className="row between wrap">
          <div>
            <h2>{format(parseISO(month + "-01"), "MMMM yyyy")}</h2>
            <p className="muted">
              {people.length} people · {acHours} h assistant coaches · {hcHours}{" "}
              h head coaches
            </p>
          </div>
          <div className="actions wrap">
            <Button variant="secondary" disabled={busy} onClick={excel}>
              <FileSpreadsheet aria-hidden="true" />
              {busy ? "Preparing…" : "Download Excel"}
            </Button>
            <Button
              disabled={approved || !completed.length || !!blocking.length}
              onClick={() => {
                setApprovalEvidence(sheetFingerprint(completed));
                setVerify(true);
              }}
            >
              {approved ? "Month approved" : "Approve month"}
            </Button>
          </div>
        </div>
        <p role="status">
          {approved
            ? `Approved ${state.finalised[month]?.at.slice(0, 10)}. Any later change needs approving again.`
            : !completed.length
              ? "No completed sessions this month yet."
              : toFix || waitingPeople
                ? [
                    toFix &&
                      `${toFix} ${toFix === 1 ? "difference" : "differences"} to fix`,
                    waitingPeople &&
                      `${waitingPeople} ${waitingPeople === 1 ? "person" : "people"} still waiting`,
                  ]
                    .filter(Boolean)
                    .join(" · ") + " before you can approve."
                : "Everything matches. Ready to approve."}
        </p>
      </section>
      {!person ? (
        <section className="card stack">
          <div className="row between wrap">
            <h2>Coaches</h2>
            <input
              type="search"
              aria-label="Find a coach"
              placeholder="Find a coach"
              value={query}
              onChange={(e) => change({ q: e.target.value })}
            />
          </div>
          <div className="table-scroll">
            <table className="report-people">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Sessions</th>
                  <th>Hours</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => {
                  const status = statusOf(p, approved);
                  return (
                    <tr key={p.key}>
                      <td>
                        <strong>{p.name}</strong>
                      </td>
                      <td>{p.role}</td>
                      <td>{p.sessions}</td>
                      <td>{p.hours} h</td>
                      <td>
                        <Badge tone={status.tone}>{status.text}</Badge>
                      </td>
                      <td>
                        <div className="row wrap">
                          <Button
                            variant="secondary"
                            onClick={() => change({ person: p.key })}
                          >
                            {p.fix ? "Fix" : "View"}
                          </Button>
                          <GenerateTimesheet
                            person={timesheetFor(p)}
                            month={month}
                            label="Timesheet"
                            variant="secondary"
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!shown.length && (
            <p className="empty">
              {people.length
                ? "No coach matches your search."
                : "No completed sessions this month."}
            </p>
          )}
        </section>
      ) : (
        <section className="card stack" aria-label={person.name}>
          <Link
            className="text-link"
            to={`?month=${month}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
          >
            ‹ All coaches
          </Link>
          <div className="row between wrap">
            <div>
              <h2>{person.name}</h2>
              <p className="muted">
                {person.role} · {person.sessions} sessions · {person.hours} h
              </p>
            </div>
            <div className="row wrap">
              <Badge tone={statusOf(person, approved).tone}>
                {statusOf(person, approved).text}
              </Badge>
              <GenerateTimesheet
                person={timesheetFor(person)}
                month={month}
                label="Download timesheet"
              />
            </div>
          </div>
          <div className="table-scroll">
            {person.role === "Assistant Coach" ? (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Programme</th>
                    <th>Head Coach says</th>
                    <th>Coach says</th>
                    <th>Paid hours</th>
                    <th>Status</th>
                    <th>
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {person.rows.map((r) => {
                    const group = reviewGroup(r, approved);
                    return (
                      <tr key={r.id}>
                        <td>{longDate(r.date)}</td>
                        <td>
                          {r.programme}
                          <small className="block muted">{r.venue}</small>
                        </td>
                        <td>{hoursText(r.head)}</td>
                        <td>{hoursText(r.assistant)}</td>
                        <td>
                          <strong>{hoursText(r.final)}</strong>
                        </td>
                        <td>
                          <Badge
                            tone={
                              group === "review"
                                ? "warning"
                                : group === "awaiting"
                                  ? ""
                                  : "success"
                            }
                          >
                            {reviewStatus(r, approved)}
                          </Badge>
                        </td>
                        <td>
                          <Button
                            variant={
                              group === "review" ? "primary" : "secondary"
                            }
                            onClick={() => open(r)}
                          >
                            {group === "review" ? "Fix" : "Details"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Programme</th>
                    <th>Time</th>
                    <th>Paid hours</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {person.head.map((r) => (
                    <tr key={r.sessionId}>
                      <td>{longDate(r.date)}</td>
                      <td>
                        {r.programme}
                        <small className="block muted">{r.venue}</small>
                      </td>
                      <td>
                        {r.start}–{r.end}
                      </td>
                      <td>
                        <strong>
                          {r.status === "Confirmed" ? r.paidHours : 0} h
                        </strong>
                      </td>
                      <td>
                        <Badge
                          tone={
                            r.status === "Confirmed"
                              ? "success"
                              : r.status === "Not confirmed"
                                ? "warning"
                                : ""
                          }
                        >
                          {headStatus[r.status]}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {person.role === "Head Coach" && (
            <p className="small muted">
              Head Coaches don&apos;t have to attend every session; only
              sessions they attended are paid.
            </p>
          )}
        </section>
      )}
      {detail && !row && (
        <Modal title="Record unavailable" onClose={() => setDetail(null)}>
          <p>
            This record is no longer in the selected month. Close this window to
            refresh the review list.
          </p>
        </Modal>
      )}
      {row && session && (
        <Modal title="Attendance record" onClose={() => setDetail(null)}>
          <h3>
            {row.coach} · {row.programme}
          </h3>
          <p>
            {row.date} · {session.venue}
          </p>
          <Badge>{reviewStatus(row, approved)}</Badge>
          <div className="report-comparison">
            <SourceSlots
              title="Head Coach attendance"
              slots={row.head}
              other={row.assistant}
            />
            <SourceSlots
              title="Assistant Coach timesheet"
              slots={row.assistant}
              other={row.head}
            />
          </div>
          <p className="small muted">
            Highlighted slots differ from the other record. Equal totals can
            still contain different timeslots.
          </p>
          <p>
            <strong>Coach explanation: </strong>
            {(assignment && session
              ? submittedRecord(state, assignment, session)?.explanation
              : "") || "No explanation given."}
          </p>
          <p>
            <strong>Deployment: </strong>
            {slotText(row.assigned)}
          </p>
          <p>
            <strong>Accepted worked slots: </strong>
            {row.final === undefined ? "Awaiting review" : slotText(row.final)}
          </p>
          {row.source === "Last-minute cover" && (
            <p>
              <strong>Last-minute addition reason: </strong>
              {row.additionReason || "No reason recorded."}
            </p>
          )}
          {row.resolved && (
            <div className="notice success">
              Admin resolution: {row.resolved.reason}
              <small className="block">
                {row.resolved.by} · {row.resolved.at}
              </small>
            </div>
          )}
          {changed && (
            <p role="alert">
              This record changed while open. Close and reopen it before saving.
            </p>
          )}
          {row.partial && (
            <div className="notice warning">
              <strong>Partial session reported by Assistant Coach</strong>
              <p>Reason: {row.partialReason || "None given"}</p>
              <p>
                Head Coach:{" "}
                {row.partialPending
                  ? "awaiting confirmation"
                  : `${row.partialReview?.decision} on ${row.partialReview?.at.slice(0, 10)}`}
              </p>
            </div>
          )}
          {reviewGroup(row, approved) === "awaiting" && (
            <div className="notice info">
              <strong>Awaiting records</strong>
              <p>
                {row.partialPending &&
                  "Assistant Coach reported a partial session. Head Coach must confirm or dispute it. "}
                {row.head === undefined && "Head Coach must save attendance. "}
                {row.assistant === undefined &&
                  "Assistant Coach must submit the monthly timesheet. "}
                Missing records are not treated as absence. Review differences
                once both records are available.
              </p>
            </div>
          )}
          {reviewGroup(row, approved) === "review" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveResolution(false);
              }}
            >
              <label>
                Admin decision
                <select
                  value={decision}
                  required
                  onChange={(e) => {
                    setDecision(e.target.value);
                    setSlots(
                      e.target.value === "head"
                        ? (row.head ?? [])
                        : e.target.value === "coach"
                          ? (row.assistant ?? [])
                          : (row.head ?? []),
                    );
                  }}
                >
                  <option value="">Select a decision</option>
                  <option value="head">Accept HC record</option>
                  <option value="coach">Accept AC record</option>
                  <option value="corrected">Enter corrected timeslots</option>
                </select>
              </label>
              {decision === "corrected" ? (
                <SlotsEditor
                  value={slots}
                  onChange={setSlots}
                  min={session.start}
                  max={session.end}
                />
              ) : (
                decision && <p>{slotText(slots)}</p>
              )}
              <label>
                Reason / evidence (required)
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                />
              </label>
              <p className="small muted">
                Both original records are retained with the Admin decision,
                reason and timestamp.
              </p>
              {error && <p role="alert">{error}</p>}
              <div className="actions wrap">
                <Button
                  type="submit"
                  disabled={changed || !decision || !reason.trim()}
                >
                  Save resolution
                </Button>
                <Button
                  disabled={changed || !decision || !reason.trim()}
                  onClick={() => void saveResolution(true)}
                >
                  Save and review next
                </Button>
              </div>
            </form>
          )}
          <details>
            <summary>Record information</summary>
            <p>Record ID: {row.id}</p>
          </details>
          <Button variant="secondary" onClick={() => setDetail(null)}>
            Close
          </Button>
        </Modal>
      )}
      {verify && (
        <Modal
          title="Approve final attendance"
          onClose={() => setVerify(false)}
        >
          <p>
            Approve {completed.length} completed coach-session records and{" "}
            {totals} accepted hours for{" "}
            {format(parseISO(month + "-01"), "MMMM yyyy")}?
          </p>
          <p>
            This covers the entire month, including records hidden by filters.
            Future sessions are excluded. New or revised records require
            approval again.
          </p>
          {approvalEvidence !== sheetFingerprint(completed) && (
            <p role="alert">
              Records changed. Close and review the latest totals before
              approving.
            </p>
          )}
          <div className="actions">
            <Button variant="secondary" onClick={() => setVerify(false)}>
              Cancel
            </Button>
            <Button
              disabled={
                !!blocking.length ||
                !completed.length ||
                approvalEvidence !== sheetFingerprint(completed)
              }
              onClick={async () => {
                const saved = await commit(
                  "Final attendance sheet verified",
                  month,
                  (s) => {
                    const fresh = reportRows(s).filter(
                      (r) =>
                        r.date.startsWith(month) &&
                        s.sessions.some(
                          (p) =>
                            p.id ===
                              s.assignments.find((a) => a.id === r.id)
                                ?.sessionId && `${p.date}T${p.end}` <= now,
                        ),
                    );
                    if (
                      !fresh.length ||
                      fresh.some(
                        (r) =>
                          r.final === undefined ||
                          r.head === undefined ||
                          r.assistant === undefined,
                      ) ||
                      sheetFingerprint(fresh) !== approvalEvidence
                    )
                      throw new Error(
                        "Records changed. Review the final sheet again.",
                      );
                    s.finalised[month] = {
                      fingerprint: sheetFingerprint(fresh),
                      at: new Date().toISOString(),
                    };
                  },
                ).catch((cause: unknown) => {
                  notify(
                    cause instanceof Error
                      ? cause.message
                      : "Unable to approve. Please try again.",
                  );
                  return false;
                });
                if (saved) setVerify(false);
              }}
            >
              Approve all {completed.length} records
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
