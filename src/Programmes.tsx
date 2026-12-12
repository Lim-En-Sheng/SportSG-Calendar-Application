import { AccountEditor } from "./CoachAccounts";
import { useAccounts, type Account } from "./accounts";
import { useUnsavedChanges } from "./unsavedChanges";
import { SessionStatus } from "./SessionStatus";
import { SessionDetails } from "./SessionDetails";
import {
  assignmentBlocks,
  clearProgrammeAvailability,
  coachRange,
  maxCoaches,
  findProgrammeOverlap,
  programmeClass,
  sameHeadCoach,
  reportsTo,
  sessionType,
  allProgrammeTypes,
  sessionRule,
  blockRule,
  blocks,
  ruleText,
  addProgrammeType,
  canAskToLeave,
  leaveRequested,
  programmeTypeLabel,
  blockSummary,
  blockWarning,
  repeatDates,
  REPEAT_LIMIT,
  headCoachesText,
} from "./model";
import { AvailabilityByDays } from "./AvailabilityByDays";
import {
  readProgrammeFile,
  templateBlob,
  headers as importHeaders,
  sampleRows,
  sampleCsv,
  type ImportResult,
} from "./programmeImport";
import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AssignmentEditor } from "./AssignmentEditor";
import { CantMakeIt } from "./CantMakeIt";
import { SeasonRoster } from "./SeasonRoster";
import { AttentionList } from "./AttentionList";
import { attentionTasks } from "./attentionTasks";
import { format, parseISO } from "date-fns";
import {
  Badge,
  Button,
  Heading,
  SessionInfo,
  Modal,
  ProgrammeLegend,
} from "./components";
import { useStore } from "./store";
import { useHeadCoachNames } from "./useHeadCoachNames";
import type { Coach, ProgrammeType, Session } from "./model";

export function Programmes() {
  const { state, role, commit, now, manages, owns, coachId, userName } =
    useStore();
  const [assigning, setAssigning] = useState<Session | null>(null);
  const [view, setView] = useState<"date" | "roster" | "todo">("roster");
  const [query, setQuery] = useState("");
  const [byDays, setByDays] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const assistant = role === "Assistant Coach";
  const [detail, setDetail] = useState<Session | null>(null);
  // Assistant coach asking to be taken off an assigned day.
  const [leaving, setLeaving] = useState<Session | null>(null);
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<Session | null>(null);
  const [csvImport, setCsvImport] = useState<CsvImportState | null>(null);
  const [deleting, setDeleting] = useState<Session | null>(null);
  const adding = params.get("add") === "1";
  function closeEditor() {
    setEditing(null);
    setParams({});
  }
  function closeCsvImport() {
    setCsvImport(null);
  }
  function closeDelete() {
    setDeleting(null);
  }
  async function handleDelete() {
    if (!deleting) return;
    if (
      !(await commit("Programme cancelled", deleting.title, (s) => {
        const session = s.sessions.find((p) => p.id === deleting.id);
        if (session) {
          session.cancelled = true;
          clearProgrammeAvailability(s, session);
        }
        for (const assignment of s.assignments) {
          if (assignment.sessionId === deleting.id) assignment.cancelled = true;
        }
        s.requests = s.requests.map((request) =>
          request.status === "Pending" &&
          s.assignments.some(
            (a) => a.id === request.assignmentId && a.sessionId === deleting.id,
          )
            ? { ...request, status: "Rejected" }
            : request,
        );
      }))
    )
      return;
    setDeleting(null);
  }
  const dateFilter = params.get("date");
  const sessionFilter = params.get("session");
  const isCompleted = (s: Session) => `${s.date}T${s.end}` <= now;
  // A link to one date or programme (e.g. from the calendar) still shows it when completed.
  const includeCompleted = showCompleted || !!dateFilter || !!sessionFilter;
  const completedCount = state.sessions.filter(
    (s) => !s.cancelled && isCompleted(s),
  ).length;
  const programmes = state.sessions
    .filter(
      (s) =>
        !s.cancelled &&
        (includeCompleted || !isCompleted(s)) &&
        (!dateFilter || s.date === dateFilter) &&
        (!sessionFilter || s.id === sessionFilter) &&
        `${s.title} ${s.venue}`.toLowerCase().includes(query.toLowerCase()),
    )
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start),
    );
  const dates = [...new Set(programmes.map((s) => s.date))];
  // Head Coaches get Season roster, By date and To do tabs.
  const canAssign = role === "Head Coach";
  // Links to one date or programme (e.g. from the calendar) open the date list.
  const linked = !!dateFilter || !!sessionFilter;
  const roster = canAssign && view === "roster" && !linked;
  const todo = canAssign && view === "todo" && !linked;
  const todoCount = canAssign
    ? attentionTasks(state, role, coachId, now, owns).filter(
        (t) => t.kind === "assign",
      ).length
    : 0;
  return (
    <>
      <Heading
        title={
          role === "Head Coach"
            ? "Assign coaches"
            : assistant
              ? "Programmes & Availability"
              : "Programmes"
        }
        subtitle={
          role === "Admin"
            ? "Create and organise coaching programmes for your academy."
            : assistant
              ? "All programmes island-wide. Use Submit availability to tell your Head Coach which days you can coach."
              : "Set each programme's coaches for the season, or change a single day."
        }
        action={
          (assistant && (
            <Button onClick={() => setByDays(true)}>Submit availability</Button>
          )) ||
          (role === "Admin" && (
            <div className="row wrap" style={{ gap: "8px" }}>
              <Button onClick={() => setParams({ add: "1" })}>
                Add programme
              </Button>
              <Button
                variant="secondary"
                onClick={() => setCsvImport({ stage: "upload" })}
              >
                Import programmes
              </Button>
            </div>
          ))
        }
      />
      <label className="search">
        Find programme
        <input
          type="search"
          placeholder="Search programmes or venue"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="row wrap between">
        <ProgrammeLegend />
        <label className="check-line">
          <input
            type="checkbox"
            checked={showCompleted}
            onChange={(e) => setShowCompleted(e.target.checked)}
          />
          Show completed programmes ({completedCount})
        </label>
      </div>
      {byDays && <AvailabilityByDays onClose={() => setByDays(false)} />}
      {(dateFilter || sessionFilter) && (
        <Button variant="secondary" onClick={() => setParams({})}>
          Show all programmes
        </Button>
      )}
      {canAssign && (
        <div className="tabs" role="group" aria-label="Programme view">
          <Button
            variant={roster ? "primary" : "secondary"}
            onClick={() => {
              setView("roster");
              if (linked) setParams({});
            }}
          >
            Season roster
          </Button>
          <Button
            variant={!roster && !todo ? "primary" : "secondary"}
            onClick={() => setView("date")}
          >
            By date
          </Button>
          <Button
            variant={todo ? "primary" : "secondary"}
            onClick={() => {
              setView("todo");
              if (linked) setParams({});
            }}
          >
            To do
            {todoCount > 0 && (
              <span className="attention-badge">{todoCount}</span>
            )}
          </Button>
        </div>
      )}
      {todo && role === "Head Coach" && <BookedElsewhere userName={userName} />}
      {todo &&
        (todoCount ? (
          <AttentionList kind="assign" />
        ) : (
          <div className="card empty">
            Every upcoming session has enough coaches.
          </div>
        ))}
      {!roster && !todo && !programmes.length && (
        <div className="card empty">No matching programmes.</div>
      )}
      {roster && <SeasonRoster sessions={programmes} />}
      {!roster &&
        !todo &&
        dates.map((date) => (
          <section className="card stack" key={date}>
            <h2>{format(parseISO(date), "EEEE, d MMMM yyyy")}</h2>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Programme</th>
                    <th>Capacity</th>
                    <th>Level</th>
                    <th>Head coach</th>
                    <th>Location</th>
                    <th>Date & time</th>
                    <th className="programme-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {programmes
                    .filter((s) => s.date === date)
                    .map((s) => (
                      <tr key={s.id}>
                        <td>
                          <div
                            className={`programme-chip ${programmeClass(s)}`}
                          >
                            {s.title}
                          </div>
                          <SessionStatus session={s} />
                        </td>
                        <td>{s.capacity} pax</td>
                        <td>{s.level}</td>
                        <td>{s.headCoachName || "Not assigned"}</td>
                        <td>{s.venue}</td>
                        <td>
                          {format(parseISO(s.date), "d MMM yyyy")}
                          <small className="block">
                            {s.start}–{s.end}
                          </small>
                        </td>
                        <td className="programme-actions">
                          <Button
                            variant="secondary"
                            onClick={() => setDetail(s)}
                          >
                            View details
                          </Button>
                          {assistant &&
                            canAskToLeave(state, coachId, s, now) && (
                              <Button
                                variant="secondary"
                                onClick={() => setLeaving(s)}
                              >
                                Can&apos;t make it
                              </Button>
                            )}
                          {assistant && leaveRequested(state, coachId, s) && (
                            <small className="muted">
                              Change requested · waiting for head coach
                            </small>
                          )}
                          {manages(s) && (
                            <>
                              <Button
                                variant="secondary"
                                onClick={() => setAssigning(s)}
                              >
                                Update assignments
                              </Button>
                              {`${s.date}T${s.start}` <= now && (
                                <Link
                                  className="button secondary"
                                  to={"/attendance/" + encodeURIComponent(s.id)}
                                >
                                  Take attendance
                                </Link>
                              )}
                            </>
                          )}
                          {role === "Admin" && (
                            <>
                              <Button
                                variant="secondary"
                                onClick={() => setEditing(s)}
                              >
                                Edit
                              </Button>
                              <Button
                                variant="secondary"
                                onClick={() => setDeleting(s)}
                              >
                                Remove
                              </Button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {!programmes.length && (
                <p className="empty">No matching programmes.</p>
              )}
            </div>
          </section>
        ))}
      {assigning && (
        <Modal title="Update assignments" onClose={() => setAssigning(null)}>
          <SessionInfo session={assigning} />
          <AssignmentEditor
            session={assigning}
            onClose={() => setAssigning(null)}
          />
        </Modal>
      )}
      {leaving && (
        <CantMakeIt session={leaving} onClose={() => setLeaving(null)} />
      )}
      {detail && (
        <Modal title="Session details" onClose={() => setDetail(null)}>
          <SessionDetails session={detail} />
        </Modal>
      )}
      {role === "Admin" && (adding || editing) && (
        <Modal
          title={editing ? "Edit programme" : "Add programme"}
          onClose={closeEditor}
        >
          <ProgrammeEditor
            key={editing?.id ?? "new"}
            session={editing ?? undefined}
            onClose={closeEditor}
          />
        </Modal>
      )}
      {role === "Admin" && csvImport && (
        <Modal title="Import programmes" onClose={closeCsvImport}>
          <CsvImportModal
            state={csvImport}
            onStateChange={setCsvImport}
            onClose={closeCsvImport}
            commit={commit}
            storeState={state}
          />
        </Modal>
      )}
      {role === "Admin" && deleting && (
        <Modal title="Remove programme" onClose={closeDelete}>
          <SessionInfo session={deleting} />
          <p>
            {state.assignments.some(
              (a) => !a.cancelled && a.sessionId === deleting.id,
            )
              ? "This session has assigned coaches. Removing it will cancel their assignments."
              : "This session has no assignments."}
          </p>
          <p className="small muted">
            This action cannot be undone. The session will remain in
            cancellation history. Attendance records for cancelled assignments
            will be preserved.
          </p>
          <div className="actions">
            <Button variant="secondary" onClick={closeDelete}>
              Cancel
            </Button>
            <Button onClick={handleDelete}>Remove programme</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

type CsvImportState = { stage: "upload" };
function CsvImportModal({
  onClose,
  commit,
  storeState,
}: {
  state: CsvImportState;
  onStateChange: (s: CsvImportState) => void;
  onClose: () => void;
  commit: ReturnType<typeof useStore>["commit"];
  storeState: ReturnType<typeof useStore>["state"];
}) {
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [filename, setFilename] = useState("");
  const [done, setDone] = useState(false);
  // Rows with times that don't fit the blocks need a second Import click.
  const [oddConfirmed, setOddConfirmed] = useState(false);
  const [importNotice, setImportNotice] = useState("");
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    setResult(null);
    setOddConfirmed(false);
    setImportNotice("");
    setFilename(file.name);
    try {
      setResult(await readProgrammeFile(file, storeState));
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not read this file. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function downloadTemplate() {
    setBusy(true);
    setError("");
    try {
      const url = URL.createObjectURL(await templateBlob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "programme-import-template.xlsx";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      setError("Could not download the template. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  if (done && result)
    return (
      <div className="stack">
        <h2>Import complete</h2>
        <p>
          Created {result.validRows.length} programmes. Skipped{" "}
          {result.errors.length} invalid rows.
        </p>
        <Button onClick={onClose}>Done</Button>
      </div>
    );
  return (
    <div className="stack">
      <p>
        Upload Excel (.xlsx) or CSV. Each row creates one programme session. For
        multiple dates, use one row per date.
      </p>
      <details className="card import-sample" open={!result}>
        <summary>
          <strong>What the file should look like</strong>
        </summary>
        <p className="small muted">
          Row 1 is the headers, exactly as below. Every column is required. A
          programme that runs every week has one row per date.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {importHeaders.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sampleRows.map((row, i) => (
                <tr key={i}>
                  {row.map((value, j) => (
                    <td key={j}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="small muted">
          <li>Date: YYYY-MM-DD, e.g. 2027-01-05.</li>
          <li>Start and end time: 24-hour HH:MM, e.g. 16:15.</li>
          <li>
            Programme type: the Activity Name, e.g. Academy Coaching - Seasonal
            Programme. It sets the coaching blocks. Blank means taken from the
            programme name.
          </li>
          <li>
            No break: optional. Yes runs that session straight through without
            the type&apos;s break; blank keeps the usual breaks.
          </li>
          <li>Level: Beginner, Intermediate or Advanced.</li>
          <li>
            Head coach name: as it appears on the head coach&apos;s account.
          </li>
        </ul>
      </details>
      <div className="actions wrap" style={{ justifyContent: "flex-start" }}>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => {
            const url = URL.createObjectURL(
              new Blob([sampleCsv()], { type: "text/csv;charset=utf-8" }),
            );
            const link = document.createElement("a");
            link.href = url;
            link.download = "programme-import-sample.csv";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
          }}
        >
          Download sample CSV
        </Button>
        <Button variant="secondary" disabled={busy} onClick={downloadTemplate}>
          Download Excel template
        </Button>
      </div>
      <label>
        Excel or CSV file
        <input
          type="file"
          accept=".xlsx,.csv"
          disabled={busy}
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {busy && <p role="status">Preparing file...</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {result && (
        <>
          <p>
            <strong>{filename}</strong>: {result.validRows.length} valid
            programmes
            {result.errors.length > 0 ? `, ${result.errors.length} issues` : ""}
            {result.validRows.some((r) => blockWarning(r))
              ? `, ${result.validRows.filter((r) => blockWarning(r)).length} with times to check`
              : ""}
            . Nothing has been imported yet.
          </p>
          {result.errors.length > 0 && (
            <div role="alert" className="card">
              <h3>Fix these issues and upload again</h3>
              <p className="small">
                You can also choose to import only the valid rows below. Invalid
                rows will be skipped.
              </p>
              <ul style={{ maxHeight: 180, overflow: "auto" }}>
                {result.errors.map((e, i) => (
                  <li key={i}>
                    {e.row ? `Row ${e.row}: ` : "File: "}
                    {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.validRows.length > 0 && (
            <div className="table-scroll" style={{ maxHeight: 350 }}>
              <table>
                <thead>
                  <tr>
                    <th>Programme</th>
                    <th>Date</th>
                    <th>Time</th>
                    <th>Location</th>
                    <th>Capacity</th>
                    <th>Coaches needed</th>
                    <th>Level</th>
                    <th>Head coach</th>
                  </tr>
                </thead>
                <tbody>
                  {result.validRows.map((row, i) => (
                    <tr key={i}>
                      <td>
                        {row.title}
                        <div className="small muted">
                          {programmeTypeLabel(row.type, storeState)}
                        </div>
                      </td>
                      <td>{row.date}</td>
                      <td>
                        {row.start} - {row.end}
                        {row.breakLength === 0 &&
                          blockRule({
                            type: row.type,
                            ...sessionRule(row.type, storeState),
                          }).rest > 0 && (
                            <div className="small muted">No break</div>
                          )}
                        {blockWarning(row) && (
                          <div className="small notice warning">
                            {blockWarning(row)}
                          </div>
                        )}
                      </td>
                      <td>{row.venue}</td>
                      <td>{row.capacity}</td>
                      <td>{row.needed}</td>
                      <td>{row.level}</td>
                      <td>{row.headCoachName || "Not assigned"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="small muted">
            Import adds new sessions; it does not update existing programmes.
          </p>
          {importNotice && (
            <p role="alert" className="notice warning">
              {importNotice}
            </p>
          )}
        </>
      )}
      <div className="actions">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        {result && (
          <Button
            disabled={busy || !result.validRows.length}
            onClick={async () => {
              const odd = result.validRows.filter((r) =>
                blockWarning(r),
              ).length;
              if (odd && !oddConfirmed) {
                setOddConfirmed(true);
                setImportNotice(
                  `${odd} ${odd === 1 ? "row has" : "rows have"} times that don't fit the blocks evenly (see the warnings above). Click Import again to import anyway.`,
                );
                return;
              }
              // Check for overlaps before importing
              const overlapErrors: string[] = [];
              // Check each row against existing sessions AND other rows in this import
              for (let i = 0; i < result.validRows.length; i++) {
                const row = result.validRows[i];
                // Check against existing sessions
                const overlap = findProgrammeOverlap(
                  storeState,
                  row.venue,
                  row.date,
                  row.start,
                  row.end,
                );
                if (overlap) {
                  overlapErrors.push(
                    `Row "${row.title}": Another programme "${overlap.title}" is already scheduled at ${row.venue} on ${row.date} from ${overlap.start}–${overlap.end}.`,
                  );
                }
                // Check against other rows in this import (same batch)
                for (let j = 0; j < i; j++) {
                  const other = result.validRows[j];
                  if (
                    other.venue === row.venue &&
                    other.date === row.date &&
                    row.start < other.end &&
                    other.start < row.end
                  ) {
                    overlapErrors.push(
                      `Row "${row.title}": Conflicts with Row "${other.title}" — same venue (${row.venue}) on ${row.date} with overlapping time.`,
                    );
                  }
                  // A head coach may run overlapping programmes, so no head coach clash check.
                }
              }
              if (overlapErrors.length > 0) {
                setError(overlapErrors.join("\n\n"));
                return;
              }
              if (
                await commit(
                  "Programmes imported",
                  `${result.validRows.length} programmes from ${filename}`,
                  (s) => {
                    s.sessions.push(
                      ...result.validRows.map((row) => ({
                        ...row,
                        id: crypto.randomUUID(),
                      })),
                    );
                  },
                )
              )
                setDone(true);
            }}
          >
            Import {result?.validRows.length}{" "}
            {result?.errors.length ? "valid programmes only" : "programmes"}
          </Button>
        )}
      </div>
    </div>
  );
}
function ProgrammeEditor({
  session,
  onClose,
}: {
  session?: Session;
  onClose: () => void;
}) {
  const { state, commit, now } = useStore();
  const [extraDates, setExtraDates] = useState<string[]>([]);
  // Repeat like a calendar: weekly, or every N weeks on chosen days, until a
  // number of sessions or a date.
  const [repeatMode, setRepeatMode] = useState<"none" | "weekly" | "custom">(
    "none",
  );
  const [repeatEvery, setRepeatEvery] = useState(1);
  const [repeatDays, setRepeatDays] = useState<number[]>([]);
  const [endKind, setEndKind] = useState<"count" | "until">("count");
  const [repeatCount, setRepeatCount] = useState(10);
  const [repeatUntil, setRepeatUntil] = useState("");
  // Head coach names to pick from: the live Head Coach accounts.
  const headCoachNames = useHeadCoachNames(state);
  const linked =
    !!session && state.assignments.some((a) => a.sessionId === session.id);
  const [value, setValue] = useState<Omit<Session, "id">>(
    session ?? {
      title: "",
      capacity: 20,
      level: "Intermediate",
      venue: "",
      headCoachName: "",
      date: now.slice(0, 10),
      start: "09:00",
      end: "10:30",
      needed: 1,
    },
  );
  const [initialValue] = useState(() => JSON.stringify(value));
  const repeating = !session && repeatMode !== "none";
  const repeated =
    repeating && value.date
      ? repeatDates(value.date, {
          every: repeatMode === "weekly" ? 1 : repeatEvery,
          days: repeatMode === "weekly" ? [] : repeatDays,
          end:
            endKind === "count"
              ? { count: repeatCount }
              : { until: repeatUntil || value.date },
        })
      : [];
  const firstWeekday = value.date ? (parseISO(value.date).getDay() + 6) % 7 : 0;
  const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const totalSessions = new Set([
    value.date,
    ...extraDates.filter(Boolean),
    ...repeated,
  ]).size;
  // Saved names and locations are suggestions; new ones can be typed.
  const knownNames = new Set(
    state.sessions
      .filter((s) => s.id !== session?.id)
      .map((s) => s.title.trim().toLowerCase()),
  );
  const knownVenues = new Set(
    state.sessions
      .filter((s) => s.id !== session?.id)
      .map((s) => s.venue.trim().toLowerCase()),
  );
  // The chosen type, or else the one the name suggests.
  // Programme type: pick a saved Activity Name or type a new one. Until
  // touched it follows the type saved on the session, or the one the name suggests.
  const [typeText, setTypeText] = useState<string | null>(null);
  const [newLength, setNewLength] = useState(60);
  const [newRest, setNewRest] = useState(0);
  const inferred = sessionType(value);
  const typeInput = typeText ?? programmeTypeLabel(inferred, state);
  const matchedType = allProgrammeTypes(state).find(
    (t) => t.label.toLowerCase() === typeInput.trim().toLowerCase(),
  )?.type;
  // A name not in the list becomes a new programme type when saved.
  const newTypeName = typeInput.trim() && !matchedType ? typeInput.trim() : "";
  const type: ProgrammeType | undefined = newTypeName
    ? "custom-new"
    : typeText === null
      ? inferred
      : matchedType;
  // The type's own rule (built-in, an added type's, or the new one being typed).
  const typeRule = newTypeName
    ? { length: newLength, rest: newLength ? newRest : 0 }
    : type
      ? blockRule({ type, ...sessionRule(type, state) })
      : null;
  // Per-session override: run straight through without the type's break.
  const [initialNoBreak] = useState(
    () => !!session && session.breakLength === 0 && !!typeRule?.rest,
  );
  const [noBreak, setNoBreak] = useState(initialNoBreak);
  const unsaved = useUnsavedChanges(
    JSON.stringify(value) !== initialValue ||
      typeText !== null ||
      noBreak !== initialNoBreak ||
      extraDates.length > 0 ||
      repeatMode !== "none",
  );
  const [error, setError] = useState("");
  // Times that don't fit the blocks evenly need an OK before saving.
  const [askOdd, setAskOdd] = useState(false);
  const oddOk = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  // The session as it will be saved: the type's rule, an added type's rule
  // saved on the session, or this session's no-break override.
  const { blockLength: _oldLength, breakLength: _oldBreak, ...plain } = value;
  void _oldLength;
  void _oldBreak;
  const typed = {
    ...plain,
    type,
    ...(newTypeName
      ? { blockLength: typeRule!.length, breakLength: typeRule!.rest }
      : sessionRule(type, state)),
    ...(noBreak && typeRule?.rest
      ? { blockLength: typeRule.length, breakLength: 0 }
      : {}),
  };
  const oddWarning = type ? blockWarning(typed) : "";
  function update<K extends keyof typeof value>(
    key: K,
    next: (typeof value)[K],
  ) {
    setValue({ ...value, [key]: next });
  }
  return (
    <>
      <div className="programme-editor" ref={unsaved.ref}>
        <form
          ref={formRef}
          className="card stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const dates = [value.date, ...extraDates];
            if (
              new Set(dates).size !== dates.length ||
              dates.some((date) => !date)
            ) {
              setError("Choose a different date for each session.");
              return;
            }
            if (repeating && !repeated.length) {
              setError("Choose when the repeat ends.");
              return;
            }
            for (const date of repeated)
              if (!dates.includes(date)) dates.push(date);
            dates.sort();
            if (
              linked &&
              session &&
              (value.date !== session.date ||
                value.start !== session.start ||
                value.end !== session.end)
            ) {
              setError(
                "This session has assignment records. Keep its date and time to preserve attendance history.",
              );
              return;
            }
            if (session) {
              const assignments = state.assignments.filter(
                (a) => !a.cancelled && a.sessionId === session.id,
              );
              const starts = assignments.flatMap((a) =>
                assignmentBlocks(a, session).map((b) => b.start),
              );
              if (
                starts.some(
                  (start) =>
                    assignments.filter((a) =>
                      assignmentBlocks(a, session).some(
                        (b) => b.start <= start && b.end > start,
                      ),
                    ).length > maxCoaches(value),
                )
              ) {
                setError(
                  "Maximum coaches cannot be less than the number assigned to any timeslot.",
                );
                return;
              }
            }
            // Check for programme overlap at same venue and time (for each date)
            for (const date of dates) {
              const overlap = findProgrammeOverlap(
                state,
                value.venue.trim(),
                date,
                value.start,
                value.end,
                session?.id,
              );
              if (overlap) {
                setError(
                  `Another programme "${overlap.title}" is already scheduled at ${value.venue} on ${date} from ${overlap.start}–${overlap.end}.`,
                );
                return;
              }
            }
            if (
              !value.title.trim() ||
              !value.venue.trim() ||
              !value.headCoachName?.trim() ||
              !type ||
              !value.date ||
              value.start >= value.end ||
              value.capacity < 1 ||
              value.needed < 1 ||
              (value.maxCoaches !== undefined &&
                value.maxCoaches < value.needed)
            ) {
              setError(
                "Complete all fields. End time must be after start time, capacity must be at least 1, and maximum coaches cannot be below the minimum.",
              );
              return;
            }
            if (oddWarning && !oddOk.current) {
              setAskOdd(true);
              return;
            }
            oddOk.current = false;
            if (
              !(await commit(
                session ? "Programme updated" : "Programme created",
                value.title,
                (s) => {
                  // A typed new Activity Name is added as a programme type.
                  const savedType = newTypeName
                    ? addProgrammeType(s, newTypeName, typeRule!)
                    : type;
                  const details = {
                    ...typed,
                    type: savedType,
                    title: value.title.trim(),
                    venue: value.venue.trim(),
                    headCoachName: value.headCoachName?.trim(),
                  };
                  if (session) {
                    const index = s.sessions.findIndex(
                      (entry) => entry.id === session.id,
                    );
                    if (index >= 0) {
                      s.sessions[index] = { ...details, id: session.id };
                      moveToNewBlocks(s, s.sessions[index], session);
                    }
                  } else {
                    for (const date of dates)
                      s.sessions.push({
                        ...details,
                        date,
                        id: crypto.randomUUID(),
                      });
                  }
                },
              ))
            )
              return;
            unsaved.saved();
            onClose();
          }}
        >
          <h2>Programme details</h2>
          <label>
            Head coach *
            <select
              required
              value={value.headCoachName ?? ""}
              onChange={(e) => update("headCoachName", e.target.value)}
            >
              <option value="">Select a head coach</option>
              {[
                ...new Set(
                  [
                    ...headCoachNames,
                    // Keep this programme's current head coach, and fall back to names
                    // already on programmes if the account list is unavailable.
                    value.headCoachName?.trim(),
                    ...(headCoachNames.length
                      ? []
                      : state.sessions.map((s) => s.headCoachName?.trim())),
                  ].filter((name): name is string => !!name),
                ),
              ]
                .sort((a, b) => a.localeCompare(b))
                .map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Programme name *
            <input
              required
              list="programme-names"
              aria-describedby="programme-name-hint"
              value={value.title}
              onChange={(e) => update("title", e.target.value)}
              placeholder="Academy Coaching - Intermediate Programme"
            />
          </label>
          <small id="programme-name-hint" className="muted field-hint">
            {value.title.trim() &&
            !knownNames.has(value.title.trim().toLowerCase())
              ? "New programme name: it will be added to the list."
              : "Pick a saved name or type a new one."}
          </small>
          <datalist id="programme-names">
            {[...new Set(state.sessions.map((s) => s.title))]
              .sort()
              .map((name) => (
                <option key={name} value={name} />
              ))}
          </datalist>
          <div className="two-col">
            <label>
              Pax size *
              <input
                type="number"
                min="1"
                max="10000"
                required
                value={value.capacity}
                onChange={(e) => update("capacity", Number(e.target.value))}
              />
            </label>
            <label>
              Level *
              <select
                value={value.level}
                onChange={(e) => update("level", e.target.value)}
              >
                {["Beginner", "Intermediate", "Advanced"].map((level) => (
                  <option key={level}>{level}</option>
                ))}
              </select>
            </label>
          </div>
          <datalist id="programme-locations">
            {[...new Set(state.sessions.map((s) => s.venue))]
              .sort()
              .map((venue) => (
                <option key={venue} value={venue} />
              ))}
          </datalist>
          <label>
            Location *
            <input
              list="programme-locations"
              aria-describedby="programme-location-hint"
              value={value.venue}
              required
              onChange={(e) => update("venue", e.target.value)}
              placeholder="Bishan Stadium"
            />
          </label>
          <small id="programme-location-hint" className="muted field-hint">
            {value.venue.trim() &&
            !knownVenues.has(value.venue.trim().toLowerCase())
              ? "New location: it will be added to the list."
              : "Pick a saved location or type a new one."}
          </small>
          <div className="two-col">
            <label>
              Date *
              <input
                disabled={linked}
                type="date"
                required
                value={value.date}
                onChange={(e) => update("date", e.target.value)}
              />
            </label>
            <label>
              Coaches needed (minimum) *
              <input
                type="number"
                min="1"
                max="1000"
                value={value.needed}
                required
                onChange={(e) => update("needed", Number(e.target.value))}
              />
            </label>
            <label>
              Maximum coaches
              <input
                type="number"
                min={value.needed}
                max="1000"
                value={value.maxCoaches ?? ""}
                placeholder={`Same as minimum (${value.needed})`}
                onChange={(e) =>
                  update(
                    "maxCoaches",
                    e.target.value === "" ? undefined : Number(e.target.value),
                  )
                }
              />
            </label>
          </div>
          <div className="three-col">
            <div className="stack type-field">
              <label>
                Programme type *
                <input
                  required
                  disabled={linked}
                  list="programme-types"
                  aria-describedby="programme-type-hint"
                  value={typeInput}
                  onChange={(e) => setTypeText(e.target.value)}
                  placeholder="Academy Coaching - Seasonal Programme"
                />
              </label>
              <datalist id="programme-types">
                {allProgrammeTypes(state).map((t) => (
                  <option key={t.type} value={t.label} />
                ))}
              </datalist>
              {!linked && (
                <small id="programme-type-hint" className="muted">
                  {newTypeName
                    ? "New programme type: set its blocks below. It will be added to the list."
                    : "Pick a type or type a new Activity Name."}
                </small>
              )}
            </div>
            <label>
              Start time *
              <input
                disabled={linked}
                type="time"
                required
                value={value.start}
                onChange={(e) => update("start", e.target.value)}
              />
            </label>
            <label>
              End time *
              <input
                disabled={linked}
                type="time"
                required
                value={value.end}
                onChange={(e) => update("end", e.target.value)}
              />
            </label>
          </div>
          {newTypeName && !linked && (
            <div className="two-col new-type-rule">
              <label>
                Block length (new type)
                <select
                  value={newLength}
                  onChange={(e) => setNewLength(Number(e.target.value))}
                >
                  <option value={60}>1 hour</option>
                  <option value={90}>1.5 hours</option>
                  <option value={120}>2 hours</option>
                  <option value={0}>Whole session as one block</option>
                </select>
              </label>
              <label>
                Unpaid break between blocks (new type)
                <select
                  value={newLength ? newRest : 0}
                  disabled={!newLength}
                  onChange={(e) => setNewRest(Number(e.target.value))}
                >
                  <option value={0}>No break</option>
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes</option>
                </select>
              </label>
            </div>
          )}
          {type && blockSummary(typed) && (
            <p className="small muted block-preview">
              {ruleText(typeRule!)}
              <br />
              {blockSummary(typed)}
            </p>
          )}
          {type && blockWarning(typed) && (
            <p className="small notice warning">{blockWarning(typed)}</p>
          )}
          {!!typeRule?.rest && (
            <label className="check-line">
              <input
                type="checkbox"
                checked={noBreak}
                onChange={(e) => setNoBreak(e.target.checked)}
              />
              No break this session (straight through)
            </label>
          )}
          {!session && (
            <fieldset className="stack repeat-box">
              <legend className="sr-only">Repeat</legend>
              <label>
                Repeat
                <select
                  value={repeatMode}
                  onChange={(e) =>
                    setRepeatMode(e.target.value as typeof repeatMode)
                  }
                >
                  <option value="none">Does not repeat</option>
                  <option value="weekly">
                    Weekly on{" "}
                    {value.date
                      ? format(parseISO(value.date), "EEEE")
                      : "this day"}
                  </option>
                  <option value="custom">Custom…</option>
                </select>
              </label>
              {repeatMode === "custom" && (
                <>
                  <label className="inline-field">
                    Repeat every
                    <input
                      type="number"
                      min="1"
                      max="12"
                      value={repeatEvery}
                      onChange={(e) =>
                        setRepeatEvery(Math.max(1, Number(e.target.value) || 1))
                      }
                    />
                    {repeatEvery === 1 ? "week" : "weeks"}
                  </label>
                  <div className="row wrap" role="group" aria-label="Repeat on">
                    {WEEKDAYS.map((name, i) => {
                      const on = i === firstWeekday || repeatDays.includes(i);
                      return (
                        <label
                          key={name}
                          className={`availability-day-chip ${on ? "on" : ""}`}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Repeat on ${name}`}
                            checked={on}
                            disabled={i === firstWeekday}
                            onChange={(e) =>
                              setRepeatDays((prev) =>
                                e.target.checked
                                  ? [...prev, i]
                                  : prev.filter((d) => d !== i),
                              )
                            }
                          />
                          {name}
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
              {repeatMode !== "none" && (
                <div
                  className="stack repeat-ends"
                  role="radiogroup"
                  aria-label="Ends"
                >
                  <strong className="small">Ends</strong>
                  <label className="inline-field">
                    <input
                      type="radio"
                      name="repeat-end"
                      checked={endKind === "count"}
                      onChange={() => setEndKind("count")}
                    />
                    After
                    <input
                      type="number"
                      min="1"
                      max={REPEAT_LIMIT}
                      aria-label="Number of sessions"
                      value={repeatCount}
                      onFocus={() => setEndKind("count")}
                      onChange={(e) =>
                        setRepeatCount(
                          Math.min(
                            REPEAT_LIMIT,
                            Math.max(1, Number(e.target.value) || 1),
                          ),
                        )
                      }
                    />
                    sessions
                  </label>
                  <label className="inline-field">
                    <input
                      type="radio"
                      name="repeat-end"
                      checked={endKind === "until"}
                      onChange={() => setEndKind("until")}
                    />
                    On
                    <input
                      type="date"
                      aria-label="Last date"
                      min={value.date}
                      value={repeatUntil}
                      onFocus={() => setEndKind("until")}
                      onChange={(e) => setRepeatUntil(e.target.value)}
                    />
                  </label>
                  {repeated.length > 0 && (
                    <p className="small muted" aria-live="polite">
                      {repeated.length} sessions:{" "}
                      {repeated.length <= 6
                        ? repeated
                            .map((d) => format(parseISO(d), "EEE d MMM"))
                            .join(", ")
                        : `${repeated
                            .slice(0, 3)
                            .map((d) => format(parseISO(d), "EEE d MMM"))
                            .join(
                              ", ",
                            )} … ${format(parseISO(repeated.at(-1)!), "EEE d MMM yyyy")}`}
                    </p>
                  )}
                </div>
              )}
            </fieldset>
          )}
          {!session && (
            <div className="stack">
              {extraDates.map((date, index) => (
                <div className="row" key={index}>
                  <label className="grow">
                    Date {index + 2} *
                    <input
                      type="date"
                      required
                      value={date}
                      onChange={(e) =>
                        setExtraDates(
                          extraDates.map((d, i) =>
                            i === index ? e.target.value : d,
                          ),
                        )
                      }
                    />
                  </label>
                  <Button
                    variant="secondary"
                    aria-label={`Remove date ${index + 2}`}
                    onClick={() =>
                      setExtraDates(extraDates.filter((_, i) => i !== index))
                    }
                  >
                    Remove
                  </Button>
                </div>
              ))}
              <Button
                variant="secondary"
                onClick={() => setExtraDates([...extraDates, ""])}
              >
                {repeating ? "Add an extra date" : "Add another date"}
              </Button>
              <p className="small muted">
                Each date creates a session with the same programme details and
                times.
              </p>
            </div>
          )}
          {linked && (
            <p className="small muted">
              Date and time are locked because this session has assignment
              records. Other programme details can be updated.
            </p>
          )}
          <p className="small muted">
            Singapore time (SGT). Assignments can be made in one-hour blocks,
            including the final partial hour.
          </p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="actions">
            <Button
              variant="secondary"
              onClick={() => {
                if (unsaved.discard()) onClose();
              }}
            >
              Cancel
            </Button>
            <Button type="submit">
              {session ? "Update programme" : "Create programme"}
            </Button>
          </div>
        </form>
        {askOdd && (
          <Modal
            title="Times don't fit the blocks evenly"
            onClose={() => setAskOdd(false)}
          >
            <p>{oddWarning}</p>
            <p className="muted">{blockSummary(typed)}</p>
            <p>Save anyway?</p>
            <div className="actions">
              <Button variant="secondary" onClick={() => setAskOdd(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  setAskOdd(false);
                  oddOk.current = true;
                  formRef.current?.requestSubmit();
                }}
              >
                Save anyway
              </Button>
            </div>
          </Modal>
        )}
        <aside className="card tint stack">
          <small>PROGRAMME PREVIEW</small>
          {value.date ? (
            <SessionInfo
              session={{
                ...value,
                title: value.title || "Your programme name",
                venue: value.venue || "Your venue",
                id: "preview",
              }}
            />
          ) : (
            <p>Select a date to preview the programme.</p>
          )}
          <Badge>
            {value.level} · {value.capacity} pax
          </Badge>
          <p>{coachRange(value)} coaches needed</p>
          <p className="small muted">
            {session
              ? "Changes apply to this session only."
              : `Creating ${totalSessions} session${totalSessions === 1 ? "" : "s"} with these programme details.`}
          </p>
        </aside>
      </div>
    </>
  );
}

type CoachRow = {
  key: string;
  name: string;
  role: string;
  account?: Account;
  coach?: Coach;
};
export function Coaches() {
  const { state, role } = useStore(),
    [query, setQuery] = useState(""),
    [under, setUnder] = useState(""),
    [roleFilter, setRoleFilter] = useState(""),
    [editing, setEditing] = useState<Account | null | undefined>(undefined),
    [notice, setNotice] = useState("");
  const admin = role === "Admin";
  const accounts = useAccounts(admin);
  const headCoachNames = useHeadCoachNames(state);
  const unset = state.coaches.filter((c) => !c.headCoaches?.length).length;
  // One row per person: their login account (Admin, cloud) joined by name to
  // their coaching record; assistant coaches without an account still show.
  const byName = (name: string) => name.trim().toLowerCase();
  const rows: CoachRow[] = accounts.enabled
    ? [
        ...accounts.accounts.map((a) => ({
          key: a.id,
          name: a.full_name,
          role: a.role,
          account: a,
          coach: state.coaches.find(
            (c) => byName(c.name) === byName(a.full_name),
          ),
        })),
        ...state.coaches
          .filter(
            (c) =>
              !accounts.accounts.some(
                (a) => byName(a.full_name) === byName(c.name),
              ),
          )
          .map((c) => ({
            key: c.id,
            name: c.name,
            role: "Assistant Coach",
            coach: c,
          })),
      ]
    : state.coaches.map((c) => ({
        key: c.id,
        name: c.name,
        role: "Assistant Coach",
        coach: c,
      }));
  const roleOrder = ["Admin", "Head Coach", "Assistant Coach"];
  const shown = rows
    .filter(
      (r) =>
        (r.name + " " + (r.account?.sportsync_id ?? ""))
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (!roleFilter || r.role === roleFilter) &&
        (!under ||
          (!!r.coach &&
            (under === "none"
              ? !r.coach.headCoaches?.length
              : reportsTo(r.coach, under)))),
    )
    .sort(
      (a, b) =>
        roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role) ||
        a.name.localeCompare(b.name),
    );
  const sessionsOf = (r: CoachRow) =>
    r.role === "Head Coach"
      ? state.sessions.filter(
          (s) => !s.cancelled && sameHeadCoach(s.headCoachName, r.name),
        ).length
      : r.coach
        ? state.assignments.filter(
            (a) => !a.cancelled && a.coachId === r.coach!.id,
          ).length
        : 0;
  return (
    <>
      <Heading
        title="Coaches"
        subtitle="Basketball Academy · Your coaching team"
        action={
          accounts.enabled && (
            <Button
              disabled={accounts.loading || !!accounts.error}
              onClick={() => {
                setNotice("");
                setEditing(null);
              }}
            >
              Add coach
            </Button>
          )
        }
      />
      <p className="muted">
        Each assistant coach reports to a head coach (more than one if needed).
        They appear first when that head coach assigns, and other head coaches
        see who they report to.
        {unset > 0 && ` ${unset} without a head coach.`}
      </p>
      {notice && <p role="status">{notice}</p>}
      {accounts.error && (
        <p role="alert" className="error">
          {accounts.error}{" "}
          <Button variant="secondary" onClick={() => void accounts.refresh()}>
            Retry
          </Button>
        </p>
      )}
      <div className="filters">
        <label className="search">
          Find coach
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              accounts.enabled ? "Name or SportSync ID" : "Search by name"
            }
          />
        </label>
        {accounts.enabled && (
          <label>
            Role
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">All roles</option>
              {roleOrder.map((r) => (
                <option key={r} value={r}>
                  {r} ({rows.filter((x) => x.role === r).length})
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Reports to
          <select value={under} onChange={(e) => setUnder(e.target.value)}>
            <option value="">All head coaches</option>
            {headCoachNames.map((name) => (
              <option key={name} value={name}>
                {name} ({state.coaches.filter((c) => reportsTo(c, name)).length}
                )
              </option>
            ))}
            <option value="none">No head coach ({unset})</option>
          </select>
        </label>
      </div>
      <section className="card table-scroll">
        {accounts.loading ? (
          <p role="status">Loading accounts...</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>S/N</th>
                <th>Coach</th>
                {accounts.enabled && <th>SportSync ID</th>}
                {accounts.enabled && <th>Role</th>}
                {accounts.enabled && <th>Status</th>}
                <th>Reports to</th>
                <th>Sessions</th>
                <th>Availability submitted</th>
                {accounts.enabled && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={r.key}>
                  <td>{i + 1}</td>
                  <td>{r.name}</td>
                  {accounts.enabled && (
                    <td>{r.account?.sportsync_id ?? "No login"}</td>
                  )}
                  {accounts.enabled && <td>{r.role}</td>}
                  {accounts.enabled && (
                    <td>
                      {r.account
                        ? r.account.active
                          ? "Active"
                          : "Inactive"
                        : "—"}
                    </td>
                  )}
                  <td>
                    {r.role !== "Assistant Coach" || !r.coach ? (
                      "—"
                    ) : admin ? (
                      <ReportsToEditor
                        coach={r.coach}
                        headCoachNames={headCoachNames}
                      />
                    ) : (
                      headCoachesText(r.coach) || "Not set"
                    )}
                  </td>
                  <td>{r.role === "Admin" ? "—" : sessionsOf(r)}</td>
                  <td>
                    {r.coach && r.role === "Assistant Coach"
                      ? `${state.availability[r.coach.id]?.length ?? 0} days`
                      : "—"}
                  </td>
                  {accounts.enabled && (
                    <td>
                      {r.account && (
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setNotice("");
                            setEditing(r.account!);
                          }}
                        >
                          Edit
                          <span className="sr-only"> {r.name}</span>
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {editing !== undefined && (
        <AccountEditor
          account={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            setNotice(
              editing
                ? "Coach updated. Changes apply when the coach refreshes or signs in again."
                : "Coach account created. The coach can now sign in.",
            );
            void accounts.refresh();
          }}
        />
      )}
    </>
  );
}
/** Admin: the Head Coaches an assistant coach reports to, as removable tags plus an add list. */
function ReportsToEditor({
  coach,
  headCoachNames,
}: {
  coach: Coach;
  headCoachNames: string[];
}) {
  const { commit } = useStore();
  const heads = coach.headCoaches ?? [];
  const setHeads = (next: string[], detail: string) =>
    void commit("Head coach set", `${coach.name}: ${detail}`, (s) => {
      const c = s.coaches.find((x) => x.id === coach.id);
      if (!c) return;
      if (next.length) c.headCoaches = next;
      else delete c.headCoaches;
    });
  const addable = headCoachNames.filter((n) => !heads.includes(n));
  return (
    <div className="head-coach-chips">
      {heads.map((name) => (
        <span key={name} className="chip">
          {name}
          <button
            type="button"
            aria-label={`Remove ${name} for ${coach.name}`}
            onClick={() =>
              setHeads(
                heads.filter((h) => h !== name),
                `removed ${name}`,
              )
            }
          >
            ×
          </button>
        </span>
      ))}
      {addable.length > 0 && (
        <select
          aria-label={`Add head coach for ${coach.name}`}
          value=""
          onChange={(e) =>
            e.target.value &&
            setHeads([...heads, e.target.value], `added ${e.target.value}`)
          }
        >
          <option value="">
            {heads.length ? "+ Add another" : "Choose head coach"}
          </option>
          {addable.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/** Upcoming bookings of this Head Coach's home coaches by other Head Coaches. */
function BookedElsewhere({ userName }: { userName: string }) {
  const { state, now } = useStore();
  const today = format(now, "yyyy-MM-dd");
  const groups = new Map<
    string,
    { coach: string; title: string; by: string; dates: string[] }
  >();
  for (const a of state.assignments) {
    if (a.cancelled || !a.slots.length) continue;
    const coach = state.coaches.find((c) => c.id === a.coachId);
    if (!coach || !reportsTo(coach, userName)) continue;
    const s = state.sessions.find((x) => x.id === a.sessionId);
    if (!s || s.cancelled || s.date < today) continue;
    if (!s.headCoachName || sameHeadCoach(s.headCoachName, userName)) continue;
    const key = `${coach.id}|${s.title}|${s.headCoachName}`;
    const g = groups.get(key) ?? {
      coach: coach.name,
      title: s.title,
      by: s.headCoachName,
      dates: [],
    };
    g.dates.push(s.date);
    groups.set(key, g);
  }
  if (!groups.size) return null;
  const rows = [...groups.values()].sort(
    (a, b) => a.coach.localeCompare(b.coach) || a.title.localeCompare(b.title),
  );
  return (
    <div className="card">
      <h3>Your coaches booked by other Head Coaches</h3>
      <p className="muted">
        For your information. Talk to the other Head Coach if you need these
        coaches back.
      </p>
      <ul>
        {rows.map((g) => {
          const dates = g.dates.sort();
          return (
            <li key={`${g.coach}|${g.title}|${g.by}`}>
              <strong>{g.coach}</strong> · {g.title} with {g.by} ·{" "}
              {dates.length} session{dates.length === 1 ? "" : "s"} from{" "}
              {format(parseISO(dates[0]), "d MMM")}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** When a session's blocks change (e.g. its break is switched on or off), move
 * its assignments and attendance marks block by block to the new times. */
function moveToNewBlocks(
  s: ReturnType<typeof useStore>["state"],
  next: Session,
  previous: Session,
) {
  const before = blocks(previous),
    after = blocks(next);
  if (
    before.length !== after.length ||
    before.every((b, i) => b.start === after[i].start && b.end === after[i].end)
  )
    return;
  const key = (b: { start: string; end: string }) => `${b.start}-${b.end}`;
  const moved = new Map(before.map((b, i) => [key(b), after[i]]));
  const records = s.assignments.filter((a) => a.sessionId === next.id);
  for (const a of records) {
    a.slots = a.slots.map((slot) => moved.get(key(slot)) ?? slot);
    // The coach's confirmed hours: current draft and any sent records.
    for (const record of [
      s.drafts[a.id],
      ...s.submissions.map((sub) => sub.records[a.id]),
    ])
      if (record?.slots)
        record.slots = record.slots.map((slot) => moved.get(key(slot)) ?? slot);
  }
  for (const id of [...records.map((a) => a.id), `hc:${next.id}`]) {
    const record = s.attendance[id];
    if (!record?.marks) continue;
    record.marks = Object.fromEntries(
      Object.entries(record.marks).map(([k, mark]) => {
        const to = moved.get(k);
        return [to ? key(to) : k, mark];
      }),
    );
  }
}
