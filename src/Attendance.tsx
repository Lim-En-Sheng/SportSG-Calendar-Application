import { useUnsavedChanges } from "./unsavedChanges";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Badge,
  Button,
  Heading,
  Modal,
  SessionInfo,
  SlotsEditor,
} from "./components";
import { useStore } from "./store";
import { ConfirmOwnAttendance } from "./OwnAttendance";
import {
  assignmentBlocks,
  blocks,
  hours,
  slotKey,
  validateSlots,
  hasCrossProgrammeOverlap,
  partialPending,
  slotText,
  submittedRecord,
  attendanceDone,
  sessionConfirmed,
  stampConfirmed,
} from "./model";
import type { Mark, Slot } from "./model";

export function Attendance() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { state, commit, now, manages, owns } = useStore();
  const session = state.sessions.find((s) => s.id === sessionId);
  const [marks, setMarks] = useState<Record<string, Record<string, Mark>>>({});
  const [notes, setNotes] = useState(() => {
    const first = state.assignments.find(
      (a) => a.sessionId === sessionId && !a.cancelled,
    );
    return first ? (state.attendance[first.id]?.notes ?? "") : "";
  });
  const [notesChanged, setNotesChanged] = useState(false);
  const [add, setAdd] = useState(false);
  const [coach, setCoach] = useState("c4");
  const [slots, setSlots] = useState<Slot[]>([
    { start: "10:00", end: "11:00" },
  ]);
  const [reason, setReason] = useState("");
  const [addBaseline, setAddBaseline] = useState("");
  const addUnsaved = useUnsavedChanges(
    add && JSON.stringify({ coach, slots, reason }) !== addBaseline,
  );
  const [error, setError] = useState("");
  const unsaved = useUnsavedChanges(
    Object.keys(marks).length > 0 || notesChanged,
  );
  if (!session || session.cancelled || !manages(session))
    return (
      <div className="card empty">
        Session not found. <Link to="/calendar">Back to calendar</Link>
      </div>
    );
  const assigned = state.assignments.filter(
    (a) => !a.cancelled && a.sessionId === session.id,
  );
  const started = `${session.date}T${session.start}` <= now;
  const dirty = Object.keys(marks).length > 0 || notesChanged;
  // The Attendance page, on this session's week.
  // Started sessions sit under To confirm until everything is recorded, then Completed.
  const attendancePage = (done: boolean) =>
    `/sessions?week=${session.date}` +
    (!started ? "" : done ? "&tab=Completed" : "&tab=To+confirm");
  const openAdd = () => {
    setSlots([{ start: session.start, end: blocks(session)[0].end }]);
    setError("");
    setAddBaseline(
      JSON.stringify({
        coach,
        slots: [{ start: session.start, end: blocks(session)[0].end }],
        reason,
      }),
    );
    setAdd(true);
  };
  async function save() {
    let done = false;
    if (
      !(await commit("Attendance saved", session!.title, (s) => {
        for (const a of assigned)
          s.attendance[a.id] = {
            ...s.attendance[a.id],
            marks: marks[a.id] ?? s.attendance[a.id]?.marks ?? {},
            notes: notesChanged ? notes : (s.attendance[a.id]?.notes ?? ""),
            savedAt: new Date().toISOString(),
          };
        // Only the head coach in charge holds the stamp (on their own record).
        if (owns(session!))
          stampConfirmed(s, session!, new Date().toISOString());
        done = sessionConfirmed(s, session!.id) || attendanceDone(s, session!);
      }))
    )
      return;
    unsaved.saved();
    setMarks({});
    setNotesChanged(false);
    navigate(attendancePage(done));
  }
  // A block's mark: unsaved change first, then saved attendance.
  const markOf = (id: string, key: string): Mark =>
    marks[id]?.[key] ?? state.attendance[id]?.marks[key] ?? "Not marked";
  const keysWith = (mark: Mark) =>
    assigned.flatMap((a) =>
      assignmentBlocks(a, session)
        .map(slotKey)
        .filter((key) => markOf(a.id, key) === mark)
        .map((key) => [a.id, key] as const),
    );
  // Hours not yet Present (unmarked or Absent), and hours with any mark.
  const notPresent = [...keysWith("Not marked"), ...keysWith("Absent")];
  const marked = [...keysWith("Present"), ...keysWith("Absent")];
  // Set the given blocks to one mark.
  const setAll = (blocks: (readonly [string, string])[], mark: Mark) => {
    const next = { ...marks };
    for (const [id, key] of blocks)
      next[id] = {
        ...(state.attendance[id]?.marks ?? {}),
        ...next[id],
        [key]: mark,
      };
    setMarks(next);
  };
  const partials = assigned.filter((a) => partialPending(state, a, session));
  async function reviewPartial(
    assignmentId: string,
    decision: "Confirmed" | "Disputed",
  ) {
    const a = assigned.find((x) => x.id === assignmentId)!;
    const record = submittedRecord(state, a, session!)!;
    const coachName = state.coaches.find((c) => c.id === a.coachId)?.name;
    await commit(
      decision === "Confirmed"
        ? "Partial session confirmed"
        : "Partial session disputed",
      `${coachName}: ${slotText(record.slots)}`,
      (s) => {
        const previous = s.attendance[a.id];
        const worked = (part: Slot) =>
          record.slots.some((w) => w.start <= part.start && w.end >= part.end);
        s.attendance[a.id] = {
          notes: previous?.notes ?? "",
          // Confirming makes HC attendance match the coach's partial hours.
          marks:
            decision === "Confirmed"
              ? Object.fromEntries(
                  assignmentBlocks(a, session!).map((part) => [
                    slotKey(part),
                    (worked(part) ? "Present" : "Absent") as Mark,
                  ]),
                )
              : (previous?.marks ?? {}),
          savedAt:
            decision === "Confirmed" || !previous
              ? new Date().toISOString()
              : previous.savedAt,
          partialReview: {
            slots: structuredClone(record.slots),
            decision,
            at: new Date().toISOString(),
          },
        };
      },
    );
  }
  return (
    <>
      <Link
        className="text-link"
        to={attendancePage(
          sessionConfirmed(state, session.id) || attendanceDone(state, session),
        )}
      >
        Back to attendance
      </Link>
      <Heading
        title="Take coach attendance"
        subtitle="Record attendance for each assigned hour, and add any last-minute cover."
      />
      <SessionInfo session={session} />
      <ConfirmOwnAttendance session={session} />
      {partials.length > 0 && (
        <section
          className="notice warning stack"
          aria-label="Partial sessions to confirm"
        >
          <h2>
            Partial sessions to confirm <Badge>{partials.length}</Badge>
          </h2>
          <p>
            These coaches say they worked only part of this session. Check
            carefully before confirming. Confirming updates your attendance to
            match; disputing sends it to Admin to decide.
          </p>
          {dirty && (
            <p className="small">
              Save or cancel your attendance changes below first.
            </p>
          )}
          {partials.map((a) => {
            const record = submittedRecord(state, a, session)!;
            const coachName = state.coaches.find(
              (c) => c.id === a.coachId,
            )?.name;
            return (
              <div className="card stack" key={a.id}>
                <strong>{coachName}</strong>
                <p>
                  Claims {slotText(record.slots)} · {hours(record.slots)} h of{" "}
                  {hours(assignmentBlocks(a, session))} h assigned
                </p>
                <p>
                  <strong>Reason:</strong> {record.explanation}
                </p>
                <div className="actions">
                  <Button
                    variant="secondary"
                    disabled={dirty}
                    onClick={() => void reviewPartial(a.id, "Disputed")}
                  >
                    Dispute (send to Admin)
                  </Button>
                  <Button
                    disabled={dirty}
                    onClick={() => void reviewPartial(a.id, "Confirmed")}
                  >
                    Confirm partial session
                  </Button>
                </div>
              </div>
            );
          })}
        </section>
      )}
      {!started && (
        <div className="notice info">
          Attendance opens when this session starts.
        </div>
      )}
      <section className="card stack" ref={unsaved.ref}>
        <div className="row between">
          <h2>Attendance by hour</h2>
          <div className="actions">
            {/* Mark all present overrides every hour, Absent included; Unmark all clears every mark. */}
            {marked.length > 0 && (
              <Button
                variant="secondary"
                disabled={!started}
                onClick={() => setAll(marked, "Not marked")}
              >
                Unmark all
              </Button>
            )}
            {(notPresent.length > 0 || !marked.length) && (
              <Button
                variant="secondary"
                disabled={!started || !notPresent.length}
                onClick={() => setAll(notPresent, "Present")}
              >
                Mark all present
              </Button>
            )}
            <Button disabled={!started} onClick={openAdd}>
              Add coach
            </Button>
          </div>
        </div>
        <p className="muted">
          Mark only the time blocks assigned to each coach. Not assigned and Not
          marked do not mean absent.
        </p>
        <div className="table-scroll">
          <table className="attendance-table">
            <thead>
              <tr>
                <th>S/N</th>
                <th>Coach</th>
                {blocks(session).map((b) => (
                  <th key={b.start}>
                    {b.start}–{b.end}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {assigned.map((a, i) => (
                <tr key={a.id}>
                  <td>{i + 1}</td>
                  <td>
                    <strong>
                      {state.coaches.find((c) => c.id === a.coachId)?.name}
                    </strong>
                    <p className="small muted">
                      {a.lastMinute ? "Last-minute cover" : "Assigned coach"}
                    </p>
                    {a.reason && <small>{a.reason}</small>}
                  </td>
                  {blocks(session).map((b) => {
                    const covered = assignmentBlocks(a, session).filter(
                      (x) => x.start >= b.start && x.end <= b.end,
                    );
                    return (
                      <td key={b.start}>
                        {!covered.length ? (
                          <div className="hour-cell muted">Not assigned</div>
                        ) : (
                          covered.map((part) => {
                            const key = slotKey(part),
                              mark =
                                marks[a.id]?.[key] ??
                                state.attendance[a.id]?.marks[key] ??
                                "Not marked";
                            return (
                              <div
                                key={key}
                                className={`hour-cell ${mark === "Present" ? "present" : mark === "Absent" ? "absent" : ""}`}
                              >
                                <small>
                                  {part.start}–{part.end} · {mark}
                                </small>
                                <div className="row">
                                  {(["Present", "Absent"] as Mark[]).map(
                                    (value) => (
                                      <Button
                                        key={value}
                                        variant="secondary"
                                        disabled={!started}
                                        aria-label={`${state.coaches.find((c) => c.id === a.coachId)!.name} ${key} ${value}`}
                                        aria-pressed={mark === value}
                                        onClick={() =>
                                          setMarks({
                                            ...marks,
                                            [a.id]: {
                                              ...(state.attendance[a.id]
                                                ?.marks ?? {}),
                                              ...marks[a.id],
                                              [key]: value,
                                            },
                                          })
                                        }
                                      >
                                        {value}
                                      </Button>
                                    ),
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {!assigned.length && (
            <p className="empty">
              No assigned coaches. Add a coach to record last-minute cover.
            </p>
          )}
        </div>
        <label>
          Session notes (optional)
          <textarea
            placeholder="Add attendance notes or reasons for absence…"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setNotesChanged(true);
            }}
          />
        </label>
        <div className="actions">
          <span className="muted small grow">
            {dirty
              ? "You have unsaved attendance changes."
              : "Review attendance before saving."}
          </span>
          <Button
            variant="secondary"
            onClick={() => {
              if (!unsaved.discard()) return;
              setMarks({});
              setNotes(state.attendance[assigned[0]?.id]?.notes ?? "");
              setNotesChanged(false);
            }}
          >
            Cancel
          </Button>
          <Button disabled={!started || !assigned.length} onClick={save}>
            Save attendance
          </Button>
        </div>
      </section>
      <p className="muted small">
        Attendance is recorded per coach and time block. Last-minute additions
        retain the exact worked time and Head Coach attribution for review.
      </p>
      {add && (
        <Modal title="Add a last-minute coach" onClose={() => setAdd(false)}>
          <SessionInfo session={session} />
          <form
            ref={addUnsaved.ref}
            onSubmit={async (e) => {
              e.preventDefault();
              let problem = validateSlots(slots, session);
              const existing = assigned.find((a) => a.coachId === coach);
              if (!problem && existing)
                problem = validateSlots([...existing.slots, ...slots], session);
              // Check for cross-programme overlaps using shared utility
              if (
                hasCrossProgrammeOverlap(
                  state,
                  coach,
                  session.id,
                  slots,
                  existing?.id,
                )
              ) {
                problem =
                  "This coach is assigned to another programme at the same time on this date.";
              }
              if (problem) {
                setError(problem);
                return;
              }
              if (
                !(await commit(
                  "Last-minute coach added",
                  `${state.coaches.find((c) => c.id === coach)!.name}: ${slots.map(slotKey).join(", ")}`,
                  (s) => {
                    const id =
                      existing?.id ?? `ATT-${crypto.randomUUID().slice(0, 8)}`;
                    const a = existing
                      ? s.assignments.find((a) => a.id === id)!
                      : {
                          id,
                          sessionId: session.id,
                          coachId: coach,
                          slots: [] as Slot[],
                          lastMinute: true,
                          reason,
                        };
                    a.slots.push(...slots);
                    if (!existing) s.assignments.push(a);
                    const added = assignmentBlocks({ ...a, slots }, session);
                    s.attendance[id] = {
                      ...s.attendance[id],
                      marks: {
                        ...s.attendance[id]?.marks,
                        ...Object.fromEntries(
                          added.map((b) => [slotKey(b), "Present" as Mark]),
                        ),
                      },
                      notes: reason,
                      savedAt: new Date().toISOString(),
                    };
                  },
                ))
              )
                return;
              addUnsaved.saved();
              setAdd(false);
            }}
          >
            <label>
              Coach
              <select value={coach} onChange={(e) => setCoach(e.target.value)}>
                {state.coaches.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <h3>Time worked</h3>
            <SlotsEditor
              value={slots}
              onChange={setSlots}
              min={session.start}
              max={session.end}
            />
            <p className="success-text">{hours(slots)} hours worked</p>
            <p className="small muted">
              Enter actual times for partial-hour cover. Only these worked slots
              are marked Present.
            </p>
            <label>
              Reason (optional)
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Last-minute cover"
              />
            </label>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div className="actions">
              <Button
                variant="secondary"
                onClick={() => {
                  if (addUnsaved.discard()) setAdd(false);
                }}
              >
                Cancel
              </Button>
              <Button type="submit">Add coach & worked slot</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
