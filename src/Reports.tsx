import { FileDown, FileSpreadsheet, Sheet } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { Badge, Button, Heading, Modal, SlotsEditor } from "./components";
import { useStore } from "./store";
import {
  hours,
  isFinalised,
  reportRows,
  sameSlots,
  sheetFingerprint,
  slotText,
  toCsv,
  validateSlots,
} from "./model";
import type { ReportRow, Slot } from "./model";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ExportActions({
  rows,
  allRows,
  title,
  final,
  completedIds,
}: {
  rows: ReportRow[];
  allRows: ReportRow[];
  title: string;
  final: boolean;
  completedIds: string[];
}) {
  const { notify } = useStore();
  const [scope, setScope] = useState("filtered");
  const [google, setGoogle] = useState(false);
  const [busy, setBusy] = useState(false);
  const selected = scope === "all" ? allRows : rows;
  const exportApproved =
    final &&
    selected.length > 0 &&
    selected.every((r) => completedIds.includes(r.id));
  const exportTitle = `${exportApproved ? "approved" : "draft"}-${title}`;
  const values = () => {
    const deployment = title.startsWith("deployment-attendance-");
    const shared = ["S/N", "Coach", "Programme", "Date", "Venue"];
    const columns = deployment
      ? [
          "Deployed slots",
          "Deployed hours",
          "Accepted worked slots",
          "Accepted hours",
          "Hours difference",
          "Timeslot comparison",
          "Source",
          "Addition reason",
        ]
      : ["Head Coach slots", "HC hours", "Assistant Coach slots", "AC hours"];
    return [
      [
        ...shared,
        ...columns,
        "Approval",
        "Status",
        "Record ID",
        "Resolution reason",
        "Reviewed by",
        "Reviewed at",
      ],
      ...selected.map((r, i) => [
        i + 1,
        r.coach,
        r.programme,
        r.date,
        r.venue,
        ...(deployment
          ? [
              slotText(r.assigned),
              hours(r.assigned),
              !completedIds.includes(r.id)
                ? "Upcoming"
                : r.final === undefined
                  ? "Awaiting review"
                  : slotText(r.final),
              !completedIds.includes(r.id) || r.final === undefined
                ? ""
                : hours(r.final),
              !completedIds.includes(r.id) || r.final === undefined
                ? ""
                : hourDifference(r),
              !completedIds.includes(r.id) || r.final === undefined
                ? ""
                : sameSlots(r.assigned, r.final)
                  ? "Matches deployment"
                  : "Timeslots differ",
              r.source,
              r.additionReason ?? "",
            ]
          : [
              slotText(r.head),
              r.head === undefined ? "" : hours(r.head),
              slotText(r.assistant),
              r.assistant === undefined ? "" : hours(r.assistant),
            ]),
        final && completedIds.includes(r.id) ? "Approved" : "Draft",
        completedIds.includes(r.id) ? reviewStatus(r, final) : "Upcoming",
        r.id,
        r.resolved?.reason ?? "",
        r.resolved?.by ?? "",
        r.resolved?.at ?? "",
      ]),
    ];
  };
  const csv = () =>
    download(
      new Blob([toCsv(values())], { type: "text/csv;charset=utf-8" }),
      `${exportTitle}.csv`,
    );
  async function excel() {
    setBusy(true);
    try {
      const { default: writeExcel } =
        await import("write-excel-file/universal");
      const blob = await writeExcel(values(), {
        sheet: "Coach Calendar",
        stickyRowsCount: 1,
        columns: Array.from({ length: values()[0].length }, (_, i) => ({
          width: i === 3 ? 55 : 24,
        })),
      }).toBlob();
      download(blob, `${exportTitle}.xlsx`);
      notify("Excel workbook downloaded. Open the .xlsx file in Excel.");
    } catch (error) {
      console.error("Excel export failed", error);
      notify("Excel export failed. Please try again, or download the CSV.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="export-section report-export">
      <summary>
        Export {exportApproved ? "approved sheet" : "draft sheet"}
      </summary>
      <div className="row between wrap">
        <strong>Export this sheet</strong>
        <div className="row">
          <Button
            variant={scope === "filtered" ? "primary" : "secondary"}
            onClick={() => setScope("filtered")}
          >
            Filtered results ({rows.length})
          </Button>
          <Button
            variant={scope === "all" ? "primary" : "secondary"}
            onClick={() => setScope("all")}
          >
            All rows ({allRows.length})
          </Button>
        </div>
      </div>
      <div className="actions wrap">
        <Button variant="secondary" disabled={busy} onClick={csv}>
          <FileDown aria-hidden="true" />
          Download .csv
        </Button>
        <Button variant="secondary" disabled={busy} onClick={excel}>
          <FileSpreadsheet aria-hidden="true" />
          {busy ? "Preparing workbook…" : "Open in Excel"}
        </Button>
        <Button variant="secondary" onClick={() => setGoogle(true)}>
          <Sheet aria-hidden="true" />
          Open in Google Sheets
        </Button>
      </div>
      <p className="small muted">
        Export includes the entire selected result set, not only this page.
        Excel opens from the downloaded workbook.
      </p>
      {google && (
        <Modal title="Open in Google Sheets" onClose={() => setGoogle(false)}>
          <p>
            Download this sheet as a CSV, then import it into Google Sheets
            using <strong>File → Import → Upload</strong>.
          </p>
          <p className="muted">
            Direct Google account integration is not connected in this local
            application.
          </p>
          <div className="actions">
            <Button onClick={csv}>Download CSV for import</Button>
            <a
              className="button secondary"
              href="https://sheets.google.com"
              target="_blank"
              rel="noreferrer"
            >
              Open Google Sheets
            </a>
          </div>
        </Modal>
      )}
    </details>
  );
}

type ReviewGroup = "awaiting" | "review" | "ready" | "approved";
function reviewGroup(row: ReportRow, approved: boolean): ReviewGroup {
  if (row.head === undefined || row.assistant === undefined) return "awaiting";
  if (row.final !== undefined) return approved ? "approved" : "ready";
  return "review";
}
function reviewStatus(row: ReportRow, approved: boolean) {
  const group = reviewGroup(row, approved);
  if (group === "approved") return "Approved";
  if (group === "ready")
    return row.resolved
      ? "Resolved - ready for approval"
      : "Matched - ready for approval";
  if (group === "review") return "Timeslots differ";
  if (row.head === undefined && row.assistant === undefined)
    return "Awaiting HC and AC records";
  return row.head === undefined
    ? "Awaiting HC attendance"
    : "Awaiting AC timesheet";
}
function hourDifference(row: ReportRow) {
  const difference =
    Math.round((hours(row.final ?? []) - hours(row.assigned)) * 100) / 100;
  return `${difference > 0 ? "+" : ""}${difference} h`;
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
export function Reports() {
  const { state, commit, now, notify } = useStore();
  const [params, setParams] = useSearchParams();
  const rawSheet = params.get("sheet");
  const sheet =
    rawSheet === "deployment" ||
    rawSheet === "final" ||
    rawSheet === "deployment-attendance"
      ? "deployment"
      : "attendance";
  const requestedMonth = params.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth)
    ? requestedMonth
    : now.slice(0, 7);
  const query = params.get("q") ?? "",
    coach = params.get("coach") ?? "",
    programme = params.get("programme") ?? "",
    date = params.get("date") ?? "";
  const group =
    params.get("group") ??
    (rawSheet === "awaiting-submission"
      ? "awaiting"
      : rawSheet === "attendance-mismatch"
        ? "review"
        : "");
  const pageSize = Number(params.get("size"));
  const size = [25, 50, 100].includes(pageSize) ? pageSize : 50;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [detail, setDetail] = useState<string | null>(null),
    [decision, setDecision] = useState(""),
    [slots, setSlots] = useState<Slot[]>([]),
    [reason, setReason] = useState(""),
    [error, setError] = useState("");
  const [originalEvidence, setOriginalEvidence] = useState("");
  const [verify, setVerify] = useState(false),
    [approvalEvidence, setApprovalEvidence] = useState("");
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
  const counts = { awaiting: 0, review: 0, ready: 0, approved: 0 };
  completed.forEach((r) => counts[reviewGroup(r, approved)]++);
  const blocking = completed.filter(
    (r) =>
      r.final === undefined ||
      r.head === undefined ||
      r.assistant === undefined,
  );
  const base = sheet === "deployment" ? all : completed;
  const rank = { awaiting: 0, review: 1, ready: 2, approved: 3 };
  const filtered = base
    .filter(
      (r) =>
        (!query ||
          `${r.coach} ${r.programme} ${r.id}`
            .toLowerCase()
            .includes(query.toLowerCase())) &&
        (!coach || r.coachId === coach) &&
        (!programme || r.programme === programme) &&
        (!date || r.date === date) &&
        (!group || reviewGroup(r, approved) === group),
    )
    .sort(
      (a, b) =>
        (sheet === "attendance"
          ? rank[reviewGroup(a, approved)] - rank[reviewGroup(b, approved)]
          : 0) ||
        a.date.localeCompare(b.date) ||
        a.coach.localeCompare(b.coach),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / size)),
    current = Math.min(page, pages);
  const row = all.find((r) => r.id === detail);
  const assignment = state.assignments.find((a) => a.id === detail);
  const session = state.sessions.find((s) => s.id === assignment?.sessionId);
  const changed =
    !!row &&
    originalEvidence !== JSON.stringify([row.fingerprint, row.resolved]);
  function change(values: Record<string, string>) {
    const next = new URLSearchParams(params);
    next.set("month", month);
    next.set("page", "1");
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
    const next = filtered.find(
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
        if (nextRecord) notify("No more mismatches in this filtered view.");
      }
    }
  }
  const totals = completed.reduce((sum, r) => sum + hours(r.final ?? []), 0);
  return (
    <>
      <Heading
        title="Reports"
        subtitle="Review records, approve final attendance, then export. Counts represent coach-session records."
        action={
          <label className="month-label">
            Month
            <input
              type="month"
              value={month}
              onChange={(e) => {
                if (e.target.value) change({ month: e.target.value });
              }}
            />
          </label>
        }
      />
      <div className="report-summary">
        {(
          [
            ["awaiting", "Awaiting records"],
            ["review", "Needs review"],
            ["ready", "Ready for approval"],
            ["approved", "Approved"],
          ] as const
        ).map(([key, title]) => (
          <button
            key={key}
            className={`card report-summary-card ${group === key ? "active" : ""}`}
            aria-pressed={group === key}
            onClick={() => change({ sheet: "attendance", group: key })}
          >
            <strong>{counts[key]}</strong>
            <span>{title}</span>
            <small>coach-session records</small>
          </button>
        ))}
      </div>
      <div className="tabs report-tabs" aria-label="Report sheets">
        {[
          ["attendance", "Attendance review"],
          ["deployment", "Approval"],
        ].map(([key, title]) => (
          <Button
            key={key}
            variant={sheet === key ? "primary" : "secondary"}
            onClick={() => change({ sheet: key, group: "" })}
          >
            {title}
          </Button>
        ))}
      </div>
      {sheet === "attendance" && (
        <p className="muted">
          Outstanding records appear first. Missing records are awaiting
          submission, not zero attendance. Future sessions appear in Deployment
          &amp; attendance.
        </p>
      )}
      {sheet === "deployment" && (
        <section className="card stack" aria-label="Approval progress">
          <h2>
            {approved
              ? "Final attendance approved"
              : "Approve final attendance"}
          </h2>
          <p>
            {completed.length} completed records ·{" "}
            {completed.length - blocking.length} ready · {totals} accepted hours
          </p>
          {blocking.length > 0 && (
            <p role="status">
              Cannot approve yet: {counts.awaiting} missing records and{" "}
              {counts.review} timeslot differences.
            </p>
          )}
          {!completed.length && <p>No completed records for this month.</p>}
          {approved && (
            <p>
              Approved {state.finalised[month]?.at}. Source changes require a
              new approval.
            </p>
          )}
          <Button
            disabled={approved || !completed.length || !!blocking.length}
            onClick={() => {
              setApprovalEvidence(sheetFingerprint(completed));
              setVerify(true);
            }}
          >
            {approved ? "Approved" : "Approve final attendance"}
          </Button>
        </section>
      )}
      <div className="filters report-filters">
        <label>
          Search
          <input
            type="search"
            placeholder="Coach or programme"
            value={query}
            onChange={(e) => change({ q: e.target.value })}
          />
        </label>
        <label>
          Coach
          <select
            value={coach}
            onChange={(e) => change({ coach: e.target.value })}
          >
            <option value="">All coaches</option>
            {state.coaches.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Programme
          <select
            value={programme}
            onChange={(e) => change({ programme: e.target.value })}
          >
            <option value="">All programmes</option>
            {[...new Set(all.map((r) => r.programme))].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input
            type="date"
            value={date}
            onChange={(e) => change({ date: e.target.value })}
          />
        </label>
        <label>
          Status
          <select
            aria-label="Status"
            value={group}
            onChange={(e) => change({ group: e.target.value })}
          >
            <option value="">All statuses</option>
            <option value="awaiting">Awaiting records</option>
            <option value="review">Needs review</option>
            <option value="ready">Ready for approval</option>
            <option value="approved">Approved</option>
          </select>
        </label>
        <Button
          variant="secondary"
          onClick={() =>
            change({ q: "", coach: "", programme: "", date: "", group: "" })
          }
        >
          Clear filters
        </Button>
      </div>
      <section className="card stack">
        <div className="row between wrap">
          <h2>
            {sheet === "deployment"
              ? "Approval"
              : "Attendance review"}
          </h2>
          <Badge>{approved ? "Approved" : "Draft"}</Badge>
        </div>
        <div className="table-scroll report-table-scroll">
          <table className="report-work-table">
            <thead>
              <tr>
                <th>S/N</th>
                <th>Coach</th>
                <th>Programme / date</th>
                {sheet === "deployment" ? (
                  <>
                    <th>Deployed slots</th>
                    <th>Accepted worked slots</th>
                    <th>Hours difference</th>
                  </>
                ) : (
                  <>
                    <th>HC hours</th>
                    <th>AC hours</th>
                  </>
                )}
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered
                .slice((current - 1) * size, current * size)
                .map((r, i) => (
                  <tr key={r.id}>
                    <td>{(current - 1) * size + i + 1}</td>
                    <td>{r.coach}</td>
                    <td>
                      {r.programme}
                      <small className="block muted">
                        {format(parseISO(r.date), "d MMM yyyy")}
                      </small>
                    </td>
                    {sheet === "deployment" ? (
                      <>
                        <td>
                          {slotText(r.assigned)}
                          <small className="block muted">
                            {hours(r.assigned)} h deployed
                          </small>
                        </td>
                        <td>
                          {!completed.some((c) => c.id === r.id) ? (
                            "Upcoming"
                          ) : r.final === undefined ? (
                            "Awaiting review"
                          ) : (
                            <>
                              {slotText(r.final)}
                              <small className="block muted">
                                {hours(r.final)} h accepted
                              </small>
                            </>
                          )}
                        </td>
                        <td>
                          {!completed.some((c) => c.id === r.id) ||
                          r.final === undefined ? (
                            "Not available yet"
                          ) : (
                            <span
                              className={
                                !sameSlots(r.assigned, r.final)
                                  ? "report-deployment-difference"
                                  : ""
                              }
                            >
                              
                              <small className="block">
                                {sameSlots(r.assigned, r.final)
                                  ? "Matches deployment"
                                  : (hourDifference(r)) + "Timeslots differ"}
                              </small>
                            </span>
                          )}
                        </td>
                      </>
                    ) : (
                      <>
                        <td>
                          {r.head === undefined
                            ? "Not submitted"
                            : `${hours(r.head)} h`}
                        </td>
                        <td>
                          {r.assistant === undefined
                            ? "Not submitted"
                            : `${hours(r.assistant)} h`}
                        </td>
                      </>
                    )}
                    <td>
                      <span
                        className={`report-status report-status-${reviewGroup(r, approved)}`}
                      >
                        {sheet === "deployment" &&
                        !completed.some((c) => c.id === r.id)
                          ? "Upcoming"
                          : reviewStatus(r, approved)}
                      </span>
                    </td>
                    <td>
                      <Button variant="secondary" onClick={() => open(r)}>
                        {completed.some((c) => c.id === r.id) &&
                        reviewGroup(r, approved) === "review"
                          ? "Resolve"
                          : completed.some((c) => c.id === r.id) &&
                              reviewGroup(r, approved) === "awaiting"
                            ? "View missing records"
                            : "View details"}
                      </Button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {!filtered.length && (
          <div className="empty">
            No records match this view. Change the month or clear your filters.
          </div>
        )}
        <div className="row between wrap">
          <p>
            Showing {filtered.length ? (current - 1) * size + 1 : 0}–
            {Math.min(current * size, filtered.length)} of {filtered.length}{" "}
            records
          </p>
          <div className="row wrap">
            <select
              aria-label="Rows per page"
              value={size}
              onChange={(e) => change({ size: e.target.value })}
            >
              {[25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n} rows per page
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              disabled={current === 1}
              onClick={() => change({ page: String(current - 1) })}
            >
              Previous
            </Button>
            <span>
              {current} / {pages}
            </span>
            <Button
              variant="secondary"
              disabled={current === pages}
              onClick={() => change({ page: String(current + 1) })}
            >
              Next
            </Button>
          </div>
        </div>
        <ExportActions
          rows={filtered}
          allRows={base}
          title={`${sheet === "deployment" ? "deployment-attendance" : sheet}-${month}`}
          final={approved}
          completedIds={completed.map((r) => r.id)}
        />
      </section>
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
            {state.submissions
              .filter((s) => s.coachId === row.coachId && s.month === month)
              .at(-1)?.records[row.id]?.explanation ||
              "No explanation submitted."}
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
          {reviewGroup(row, approved) === "awaiting" && (
            <div className="notice info">
              <strong>Awaiting records</strong>
              <p>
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
