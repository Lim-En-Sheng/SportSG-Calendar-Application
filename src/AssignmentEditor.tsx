import { useUnsavedChanges } from "./unsavedChanges";
import { Fragment, useState } from "react";
import {
  blocks,
  assignmentBlocks,
  slotText,
  hasCrossProgrammeOverlap,
  hours,
  sameSlots,
} from "./model";
import type { Session, Slot } from "./model";
import { useStore } from "./store";
import { Button } from "./components";
const same = (a: Slot, b: Slot) => a.start === b.start && a.end === b.end;
const overlaps = (a: Slot, b: Slot) => a.start < b.end && b.start < a.end;
export function AssignmentEditor({
  session,
  onClose,
}: {
  session: Session;
  onClose: () => void;
}) {
  const { state, commit } = useStore();
  const assigned = state.assignments.filter(
    (a) => !a.cancelled && a.sessionId === session.id,
  );
  const [choices, setChoices] = useState<Record<string, Slot[]>>(() =>
    Object.fromEntries(
      assigned.map((a) => [a.coachId, assignmentBlocks(a, session)]),
    ),
  );
  const currentEvidence = JSON.stringify({
    assigned,
    availability: state.availability,
    slots: state.availabilitySlots,
  });
  const [originalEvidence] = useState(currentEvidence);
  const changedRemotely = originalEvidence !== currentEvidence;
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [originalChoices] = useState(() => structuredClone(choices));
  const changes = state.coaches
    .map((coach) => {
      const before = originalChoices[coach.id] ?? [];
      const after = choices[coach.id] ?? [];
      return {
        coach,
        before,
        after,
        kind: !before.length ? "Added" : !after.length ? "Removed" : "Changed",
      };
    })
    .filter((change) => !sameSlots(change.before, change.after));
  const totalBefore = Object.values(originalChoices).reduce(
    (sum, slots) => sum + hours(slots),
    0,
  );
  const totalAfter = Object.values(choices).reduce(
    (sum, slots) => sum + hours(slots),
    0,
  );
  const slots = [...blocks(session)];
  for (const a of assigned)
    for (const slot of assignmentBlocks(a, session))
      if (!slots.some((b) => same(b, slot))) slots.push(slot);
  slots.sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
  );
  const count = (slot: Slot) =>
    Object.values(choices).filter((selected) =>
      selected.some((b) => overlaps(b, slot)),
    ).length;
  const tooMany = slots.some((slot) => count(slot) > session.needed);
  const unsaved = useUnsavedChanges(changes.length > 0);
  return (
    <div className="stack" ref={unsaved.ref}>
      <h3>
        {reviewing ? "Review assignment changes" : "Assign coaches by timeslot"}
      </h3>
      {!reviewing && (
        <p className="small muted">
          Choose available coaches for each timeslot. Untick a coach to remove
          that slot. Review your changes before confirming the save.
        </p>
      )}
      {!reviewing &&
        slots.map((slot) => {
          const candidates = state.coaches.filter(
            (c) =>
              assigned.some(
                (a) =>
                  a.coachId === c.id &&
                  assignmentBlocks(a, session).some((b) => same(b, slot)),
              ) ||
              (state.availability[c.id]?.includes(session.date) &&
                (
                  state.availabilitySlots?.[c.id]?.[session.id] ??
                  blocks(session).map((b) => b.start)
                ).includes(slot.start)),
          );
          return (
            <fieldset className="card stack" key={slot.start + "-" + slot.end}>
              <legend>
                {slot.start}–{slot.end} · {count(slot)}/{session.needed} coaches
              </legend>
              {!candidates.length && (
                <p className="small muted">
                  No coaches have submitted availability for this timeslot.
                </p>
              )}
              {candidates.map((c) => {
                const checked = (choices[c.id] ?? []).some((b) =>
                  same(b, slot),
                );
                const existing = assigned.some(
                  (a) =>
                    a.coachId === c.id &&
                    assignmentBlocks(a, session).some((b) => same(b, slot)),
                );
                return (
                  <label className="coach-check" key={c.id}>
                    <input
                      type="checkbox"
                      aria-label={`${c.name}, ${slot.start}–${slot.end}`}
                      checked={checked}
                      disabled={!checked && count(slot) >= session.needed}
                      onChange={(e) =>
                        setChoices((prev) => ({
                          ...prev,
                          [c.id]: e.target.checked
                            ? [...(prev[c.id] ?? []), slot]
                            : (prev[c.id] ?? []).filter((b) => !same(b, slot)),
                        }))
                      }
                    />
                    <span>{c.name}</span>
                    <small>
                      {checked
                        ? existing
                          ? "Assigned"
                          : "Selected"
                        : existing
                          ? "Will be unassigned"
                          : "Available"}
                    </small>
                  </label>
                );
              })}
            </fieldset>
          );
        })}
      {reviewing && (
        <section className="stack" aria-label="Assignment change summary">
          <p>
            {changes.filter((c) => c.kind === "Added").length} added,{" "}
            {changes.filter((c) => c.kind === "Removed").length} removed,{" "}
            {changes.filter((c) => c.kind === "Changed").length} changed.
          </p>
          <p>
            <strong>Total coach-hours:</strong> {totalBefore} h before /{" "}
            {totalAfter} h after
          </p>
          <div
            className="assignment-comparison"
            aria-label="Before and after timelines"
          >
            <div className="assignment-comparison-heading">
              <span>Time</span>
              <h4>
                Before <small>Currently saved</small>
              </h4>
              <h4>
                After <small>Proposed assignments</small>
              </h4>
            </div>
            {blocks(session).map((block, index, allBlocks) => (
              <Fragment key={block.start}>
                <div
                  className="assignment-comparison-row"
                  role="group"
                  aria-label={block.start + " to " + block.end}
                >
                  <div className="assignment-comparison-time">
                    <time>{block.start}</time>
                    <time>{block.end}</time>
                  </div>
                  {(["Before", "After"] as const).map((side) => {
                    const source =
                      side === "Before" ? originalChoices : choices;
                    const other = side === "Before" ? choices : originalChoices;
                    const inBlock = (value: Slot[]) =>
                      value
                        .filter((s) => overlaps(s, block))
                        .map((s) => ({
                          start: s.start > block.start ? s.start : block.start,
                          end: s.end < block.end ? s.end : block.end,
                        }));
                    const coaches = state.coaches.filter(
                      (c) => inBlock(source[c.id] ?? []).length,
                    );
                    return (
                      <section
                        key={side}
                        className="assignment-comparison-block"
                        aria-label={side + " " + block.start}
                      >
                        <h5>
                          {side}{" "}
                          <span>
                            {coaches.length}/{session.needed} coaches
                          </span>
                        </h5>
                        {!coaches.length && (
                          <p className="muted">No coaches assigned</p>
                        )}
                        <ul>
                          {coaches.map((coach) => {
                            const current = inBlock(source[coach.id] ?? []),
                              previous = inBlock(other[coach.id] ?? []);
                            const status = sameSlots(current, previous)
                              ? "Unchanged"
                              : !previous.length
                                ? side === "Before"
                                  ? "Removed"
                                  : "Added"
                                : "Times changed";
                            return (
                              <li
                                key={coach.id}
                                className={
                                  "assignment-preview-coach " +
                                  (status === "Unchanged"
                                    ? "unchanged"
                                    : side === "Before"
                                      ? "removed"
                                      : "added")
                                }
                              >
                                <strong>{coach.name}</strong>
                                <span>{status}</span>
                                {(current.length !== 1 ||
                                  !same(current[0], block)) && (
                                  <small>{slotText(current)}</small>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    );
                  })}
                </div>
                {index < allBlocks.length - 1 && (
                  <div className="assignment-comparison-break">
                    15-minute break
                  </div>
                )}
              </Fragment>
            ))}
          </div>
          {changes.some((c) => c.kind === "Removed") && (
            <p className="notice neutral">
              Assignments will be cancelled for:{" "}
              {changes
                .filter((c) => c.kind === "Removed")
                .map((c) => c.coach.name)
                .join(", ")}
              .
            </p>
          )}
          <p className="small muted">
            Red marks removed slots; green marks added slots. Unchanged coaches
            stay grey. Nothing is saved until you confirm.
          </p>
        </section>
      )}
      {!reviewing && !changes.length && (
        <p className="small muted">No assignment changes to save.</p>
      )}
      {changedRemotely && (
        <p role="alert" className="error">
          Availability or assignments changed while this editor was open. Cancel
          and reopen to review the latest data.
        </p>
      )}
      {tooMany && (
        <p role="alert" className="error">
          Too many coaches selected for a timeslot.
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="actions">
        {reviewing && (
          <Button
            variant="secondary"
            onClick={() => {
              setReviewing(false);
              setError("");
            }}
          >
            Back to editing
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={() => {
            if (unsaved.discard()) onClose();
          }}
        >
          Cancel
        </Button>
        <Button
          disabled={tooMany || changedRemotely || !changes.length}
          onClick={async () => {
            setError("");
            if (tooMany || changedRemotely || !changes.length) return;
            for (const selected of Object.values(choices))
              if (
                selected.some((slot, i) =>
                  selected.some((other, j) => j > i && overlaps(slot, other)),
                )
              ) {
                setError(
                  "A coach has overlapping selected slots. Untick one before submitting.",
                );
                return;
              }
            // Check for cross-programme overlaps (same coach, same date, different programme)
            for (const coach of state.coaches) {
              const selected = (choices[coach.id] ?? [])
                .slice()
                .sort((a, b) => a.start.localeCompare(b.start));
              if (
                selected.length &&
                hasCrossProgrammeOverlap(state, coach.id, session.id, selected)
              ) {
                setError(
                  `${coach.name} is assigned to another programme at the same time on ${session.date}.`,
                );
                return;
              }
            }
            if (!reviewing) {
              setReviewing(true);
              return;
            }
            if (
              await commit("Assignments updated", session.title, (s) => {
                for (const coach of s.coaches) {
                  const selected = (choices[coach.id] ?? [])
                    .slice()
                    .sort((a, b) => a.start.localeCompare(b.start));
                  const existing = s.assignments.find(
                    (a) =>
                      !a.cancelled &&
                      a.sessionId === session.id &&
                      a.coachId === coach.id,
                  );
                  if (existing) {
                    if (slotText(existing.slots) === slotText(selected))
                      continue;
                    if (selected.length) existing.slots = selected;
                    else existing.cancelled = true; // Keep original evidence for cancelled assignment history.
                    // Do not silently approve a pending request with different requested slots.
                    for (const request of s.requests.filter(
                      (r) =>
                        r.assignmentId === existing.id &&
                        r.status === "Pending",
                    ))
                      request.status =
                        slotText(request.requestedSlots ?? []) ===
                        slotText(selected)
                          ? "Approved"
                          : "Rejected";
                  } else if (selected.length)
                    s.assignments.push({
                      id: crypto.randomUUID(),
                      sessionId: session.id,
                      coachId: coach.id,
                      slots: selected,
                    });
                }
              })
            ) {
              unsaved.saved();
              onClose();
            }
          }}
        >
          {reviewing
            ? "Confirm and save assignments"
            : "Review assignment changes"}
        </Button>
      </div>
    </div>
  );
}
