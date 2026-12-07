import { useState } from "react";
import { Button, Modal, SessionInfo } from "./components";
import { useStore } from "./store";
import {
  canVerify,
  coveredBlocks,
  hours,
  reportRows,
  sameSlots,
  slotKey,
  slotText,
  timesheetBlocks,
  validateSlots,
} from "./model";
import type { Slot } from "./model";

/**
 * An Assistant Coach confirms the hours they worked at a session: the full session, or a
 * partial session with a reason. The confirmation counts straight away (no monthly send).
 */
export function ConfirmHours({
  assignmentId,
  onClose,
  start,
}: {
  assignmentId: string;
  onClose: () => void;
  /** Open with Full or Partial already chosen. */
  start?: "full" | "partial";
}) {
  const { state, now, commit } = useStore();
  const a = state.assignments.find((x) => x.id === assignmentId);
  const session = state.sessions.find((s) => s.id === a?.sessionId);
  const row = reportRows(state).find((r) => r.id === assignmentId);
  const options = a && session ? timesheetBlocks(a, session) : [];
  const draft = state.drafts[assignmentId];
  const [kind, setKind] = useState<"" | "full" | "partial">(
    () => start ?? (draft ? (draft.partial ? "partial" : "full") : ""),
  );
  const [slots, setSlots] = useState<Slot[]>(() =>
    start === "full"
      ? options
      : draft
        ? coveredBlocks(options, draft.slots)
        : [],
  );
  const [explanation, setExplanation] = useState(draft?.explanation ?? "");
  const [reasonStep, setReasonStep] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  if (!a || !session || !row) return null;
  const partial = kind === "partial";
  const discrepancy = row.head !== undefined && !sameSlots(row.head, slots);
  // Partial sessions always need a reason; a full session only when it differs from HC attendance.
  const needsReason = partial || (reasonStep && discrepancy);
  return (
    <Modal title="Confirm your hours" onClose={onClose}>
      <SessionInfo session={session} />
      <div className="notice neutral">
        <h3>Head Coach attendance</h3>
        <p>
          {slotText(row.head)} ·{" "}
          {row.head === undefined
            ? "Awaiting saved attendance"
            : `${hours(row.head)} hours present`}
        </p>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!kind) {
            setError("Choose Full session or Partial session.");
            return;
          }
          if (partial && slots.length === options.length) {
            setError("You ticked every hour. Choose Full session instead.");
            return;
          }
          if (partial && !explanation.trim()) {
            setError("Please give the reason for the partial session.");
            return;
          }
          const problem = validateSlots(slots, session, true);
          if (problem) {
            setError(problem);
            return;
          }
          if (!confirmed || !canVerify(session, now, state)) return;
          if (!partial && discrepancy && !reasonStep) {
            setReasonStep(true);
            setError("");
            return;
          }
          if (!partial && discrepancy && !explanation.trim()) {
            setError("Please explain why your attended timeslots differ.");
            return;
          }
          if (
            !(await commit(
              "Worked hours confirmed",
              `${session.date} · ${hours(slots)} hours`,
              (s) => {
                s.drafts[assignmentId] = {
                  slots,
                  explanation: partial || discrepancy ? explanation.trim() : "",
                  verifiedAt: new Date().toISOString(),
                  ...(partial ? { partial: true } : {}),
                };
              },
            ))
          )
            return;
          onClose();
        }}
      >
        <fieldset className="stack">
          <legend>
            <h3>Did you work the full session?</h3>
          </legend>
          <label className="check-line">
            <input
              type="radio"
              name="session-kind"
              checked={kind === "full"}
              onChange={() => {
                setKind("full");
                setSlots(options);
                setReasonStep(false);
                setConfirmed(false);
                setError("");
              }}
            />
            Full session · {hours(options)} h
          </label>
          <label className="check-line">
            <input
              type="radio"
              name="session-kind"
              checked={kind === "partial"}
              onChange={() => {
                setKind("partial");
                setReasonStep(false);
                setConfirmed(false);
                setError("");
              }}
            />
            Partial session (Head Coach must confirm)
          </label>
        </fieldset>
        {partial && (
          <div className="stack">
            <p className="small muted">
              Tick only the hours you worked. Breaks between hours are unpaid
              and not counted.
            </p>
            {options.map((block) => (
              <label className="check-line" key={slotKey(block)}>
                <input
                  type="checkbox"
                  checked={slots.some((s) => slotKey(s) === slotKey(block))}
                  onChange={(e) => {
                    setSlots(
                      e.target.checked
                        ? [...slots, block].sort((x, y) =>
                            x.start.localeCompare(y.start),
                          )
                        : slots.filter((s) => slotKey(s) !== slotKey(block)),
                    );
                    setConfirmed(false);
                    setError("");
                  }}
                />
                {block.start}–{block.end} · {hours([block])} h
              </label>
            ))}
            {!slots.length && (
              <p className="muted">
                No hours worked. Verify this only if you did not attend.
              </p>
            )}
          </div>
        )}
        {kind && (
          <p>
            <strong>Total: {hours(slots)} hours</strong>
          </p>
        )}
        {partial && (
          <label>
            Reason for partial session (required)
            <textarea
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              required
            />
          </label>
        )}
        {!partial && reasonStep && discrepancy && (
          <div className="notice warning">
            <h3>Worked time differs from Head Coach attendance</h3>
            <p>
              You can still confirm your actual hours. Admin will compare both
              records.
            </p>
          </div>
        )}
        {!partial && reasonStep && discrepancy && (
          <label>
            Reason for different attended timeslots (required)
            <textarea
              autoFocus
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              required
            />
          </label>
        )}
        <label className="check-line">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          I confirm these are the hours I actually worked.
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={
              !kind || !confirmed || (needsReason && !explanation.trim())
            }
          >
            {!partial && reasonStep && discrepancy
              ? "Add reason and confirm"
              : "Confirm these hours"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
