import { useUnsavedChanges } from "./unsavedChanges";
import { Fragment, useState } from "react";
import {
  applyCoach,
  coachRange,
  maxCoaches,
  blocks,
  assignmentBlocks,
  slotText,
  hasCrossProgrammeOverlap,
  hours,
  sameSlots,
  isAvailable,
  reportsTo,
  headCoachesText,
} from "./model";
import type { Coach, Session, Slot } from "./model";
import { format, parseISO } from "date-fns";
import { useStore } from "./store";
import { Button } from "./components";
import { AssignWarning } from "./AssignWarning";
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
  // Coaches whose hour-by-hour choices are open (for leaving early / starting late).
  const [hoursOpen, setHoursOpen] = useState<string[]>([]);
  // A coach waiting for the head coach to confirm the warning.
  const [pending, setPending] = useState<{
    coach: Coach;
    slots: Slot[];
    reasons: string[];
  } | null>(null);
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
  const tooMany = slots.some((slot) => count(slot) > maxCoaches(session));
  const canSave = changes.length > 0;
  const unsaved = useUnsavedChanges(changes.length > 0);
  return (
    <div className="stack" ref={unsaved.ref}>
      <h3>
        {reviewing
          ? "Review assignment changes"
          : `Coaches on ${format(parseISO(session.date), "EEE d MMM")}`}
      </h3>
      {!reviewing && (
        <p className="small muted">
          Changes here apply to this day only. To set the coaches for every
          week, use Season roster on the Assign coaches page.
        </p>
      )}
      {!reviewing &&
        (() => {
          const fullSession = blocks(session);
          // Everyone can be assigned; coaches who haven't said they are
          // available sit in a collapsed group and need a confirmation.
          const listed = (c: Coach) =>
            assigned.some((a) => a.coachId === c.id) ||
            (choices[c.id] ?? []).length > 0 ||
            isAvailable(state, c.id, session);
          const candidates = state.coaches
            .filter(listed)
            .sort(
              (a, b) =>
                Number(!(choices[a.id] ?? []).length) -
                  Number(!(choices[b.id] ?? []).length) ||
                a.name.localeCompare(b.name),
            );
          const counts = fullSession.map((b) => count(b));
          const filled = Math.min(...counts);
          // The head coach's own pool first; everyone else in a collapsed group.
          const grouping = state.coaches.some((c) => c.headCoaches?.length);
          const isHome = (c: Coach) => reportsTo(c, session.headCoachName);
          const home = grouping ? candidates.filter(isHome) : candidates;
          const others = grouping ? candidates.filter((c) => !isHome(c)) : [];
          const unavailable = state.coaches
            .filter((c) => !listed(c))
            .sort(
              (a, b) =>
                Number(!isHome(a)) - Number(!isHome(b)) ||
                a.name.localeCompare(b.name),
            );
          return (
            <fieldset className="card stack" aria-label="Coaches">
              <legend>
                Coaches ·{" "}
                {counts.every((n) => n === filled)
                  ? `${filled} assigned · needs ${coachRange(session)}`
                  : fullSession
                      .map(
                        (b, i) =>
                          `${b.start} ${counts[i]}/${coachRange(session)}`,
                      )
                      .join(" · ")}
              </legend>
              {!candidates.length && (
                <p className="small muted">
                  No coaches have said they are available for this day. You can
                  still assign someone from the list below.
                </p>
              )}
              {grouping && !home.length && candidates.length > 0 && (
                <p className="small muted">
                  None of {session.headCoachName || "this head coach"}&apos;s
                  coaches are available. Coaches from other head coaches are
                  below.
                </p>
              )}
              {[home, others, unavailable].map((group, gi) => {
                const items = group.map((c) => {
                  const chosen = choices[c.id] ?? [];
                  const existing = assigned.some((a) => a.coachId === c.id);
                  const isFull = fullSession.every((b) =>
                    chosen.some((x) => same(x, b)),
                  );
                  const hoursShown = hoursOpen.includes(c.id);
                  const noRoom = fullSession.every(
                    (b) => count(b) >= maxCoaches(session),
                  );
                  // Coaches can only be given hours they said they are available.
                  const free = (b: Slot) =>
                    isAvailable(state, c.id, session, b.start);
                  const freeBlocks = fullSession.filter(free);
                  const open = freeBlocks.filter(
                    (b) => count(b) < maxCoaches(session),
                  );
                  const roomy = fullSession.filter(
                    (b) => count(b) < maxCoaches(session),
                  );
                  // Someone already assigned can be re-ticked to keep their hours.
                  const blocked = !chosen.length && !existing && !roomy.length;
                  return (
                    <div className="stack coach-assign" key={c.id}>
                      <label className="coach-check">
                        <input
                          type="checkbox"
                          aria-label={c.name}
                          checked={chosen.length > 0}
                          disabled={blocked}
                          onChange={(e) => {
                            // Full session by default: every available hour that
                            // still has room (every hour with room if none).
                            const slots = e.target.checked
                              ? existing
                                ? (originalChoices[c.id] ?? open)
                                : open.length
                                  ? open
                                  : roomy
                              : [];
                            const reasons =
                              e.target.checked && !existing
                                ? [
                                    ...(!freeBlocks.length
                                      ? [
                                          `${c.name} hasn't said they are available on ${format(parseISO(session.date), "EEE d MMM")}.`,
                                        ]
                                      : []),
                                    ...(grouping &&
                                    !isHome(c) &&
                                    c.headCoaches?.length
                                      ? [
                                          `${c.name} reports to ${headCoachesText(c)}, who will see this booking on their Assign coaches page.`,
                                        ]
                                      : []),
                                  ]
                                : [];
                            if (reasons.length)
                              setPending({ coach: c, slots, reasons });
                            else
                              setChoices((prev) => ({
                                ...prev,
                                [c.id]: slots,
                              }));
                          }}
                        />
                        <span>
                          {c.name}
                          {grouping && !isHome(c) && (
                            <small className="block muted">
                              {c.headCoaches?.length
                                ? `Reports to ${headCoachesText(c)}`
                                : "No head coach set"}
                            </small>
                          )}
                        </span>
                        <small>
                          {chosen.length
                            ? isFull && chosen.length === fullSession.length
                              ? `Full session · ${hours(chosen)} h`
                              : `${slotText(chosen.slice().sort((a, b) => a.start.localeCompare(b.start)))} · ${hours(chosen)} h`
                            : existing
                              ? "Will be unassigned"
                              : noRoom
                                ? "Session full"
                                : !freeBlocks.length
                                  ? "Not available"
                                  : !open.length
                                    ? "Available hours are full"
                                    : freeBlocks.length < fullSession.length
                                      ? `Available ${slotText(freeBlocks)} only`
                                      : "Available"}
                        </small>
                      </label>
                      {chosen.length > 0 && (
                        <button
                          type="button"
                          className="text-link coach-hours-toggle"
                          aria-expanded={hoursShown}
                          onClick={() =>
                            setHoursOpen((prev) =>
                              hoursShown
                                ? prev.filter((id) => id !== c.id)
                                : [...prev, c.id],
                            )
                          }
                        >
                          {hoursShown ? "Hide hours" : "Change hours"}
                        </button>
                      )}
                      {chosen.length > 0 && hoursShown && (
                        <div className="row wrap coach-hours">
                          {slots.map((slot) => {
                            const checked = chosen.some((b) => same(b, slot));
                            return (
                              <label
                                key={slot.start}
                                className={`availability-day-chip ${checked ? "on" : ""}`}
                              >
                                <input
                                  type="checkbox"
                                  aria-label={`${c.name}, ${slot.start}–${slot.end}`}
                                  checked={checked}
                                  disabled={
                                    !checked &&
                                    count(slot) >= maxCoaches(session)
                                  }
                                  onChange={(e) =>
                                    setChoices((prev) => ({
                                      ...prev,
                                      [c.id]: e.target.checked
                                        ? [...(prev[c.id] ?? []), slot]
                                        : (prev[c.id] ?? []).filter(
                                            (b) => !same(b, slot),
                                          ),
                                    }))
                                  }
                                />
                                {slot.start}–{slot.end}
                                {!isAvailable(
                                  state,
                                  c.id,
                                  session,
                                  slot.start,
                                ) && <small> · not available</small>}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                });
                if (gi === 0) return <Fragment key="home">{items}</Fragment>;
                return group.length ? (
                  <details key={gi} className="other-coaches">
                    <summary>
                      {gi === 1
                        ? `Coaches from other head coaches (${group.length})`
                        : `Not available or no availability given (${group.length})`}
                    </summary>
                    <div className="stack">{items}</div>
                  </details>
                ) : null;
              })}
            </fieldset>
          );
        })()}
      {pending && (
        <AssignWarning
          coachName={pending.coach.name}
          reasons={pending.reasons}
          onCancel={() => setPending(null)}
        >
          <Button
            onClick={() => {
              setChoices((prev) => ({
                ...prev,
                [pending.coach.id]: pending.slots,
              }));
              setPending(null);
            }}
          >
            Assign anyway
          </Button>
        </AssignWarning>
      )}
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
                            {coaches.length}/{coachRange(session)} coaches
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
                {index < allBlocks.length - 1 &&
                  allBlocks[index + 1].start !== block.end && (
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
          disabled={tooMany || changedRemotely || !canSave}
          onClick={async () => {
            setError("");
            if (tooMany || changedRemotely || !canSave) return;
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
              await commit(
                "Assignments updated",
                `${session.title} · ${session.date}`,
                (s) => {
                  // This session: save every coach exactly as chosen.
                  for (const coach of s.coaches)
                    applyCoach(
                      s,
                      session.id,
                      coach.id,
                      (choices[coach.id] ?? [])
                        .slice()
                        .sort((a, b) => a.start.localeCompare(b.start)),
                    );
                },
              )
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
