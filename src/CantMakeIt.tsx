import { useState } from "react";
import { format, parseISO } from "date-fns";
import { Button, Modal } from "./components";
import {
  activeAssignment,
  assignmentBlocks,
  blocks,
  canAskToLeave,
  pendingRequest,
  sameHeadCoach,
} from "./model";
import type { Session, Slot } from "./model";
import { useStore } from "./store";

/** Ask the head coach to be taken off a session, and optionally every later
 * day of the same weekly programme. The head coach approves or rejects. */
export function CantMakeIt({
  session,
  onClose,
}: {
  session: Session;
  onClose: () => void;
}) {
  const { state, coachId, commit, now } = useStore();
  const [keep, setKeep] = useState<Slot[]>([]);
  const [later, setLater] = useState(false);
  const [reason, setReason] = useState("");
  // The same weekly programme: same name, head coach and times, later dates.
  const laterDays = state.sessions
    .filter(
      (s) =>
        s.id !== session.id &&
        s.date > session.date &&
        s.title === session.title &&
        s.start === session.start &&
        s.end === session.end &&
        sameHeadCoach(s.headCoachName, session.headCoachName) &&
        canAskToLeave(state, coachId, s, now),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const days = [session, ...(later ? laterDays : [])];
  const same = (a: Slot, b: Slot) => a.start === b.start && a.end === b.end;
  return (
    <Modal title="Can't make it" onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!reason.trim()) return;
          const ok = await commit(
            "Change request submitted",
            `${session.title} · ${days.length} ${days.length === 1 ? "day" : "days"} · ${reason.trim()}`,
            (s) => {
              for (const day of days) {
                const a = activeAssignment(s, coachId, day);
                if (!a || pendingRequest(s, a)) continue;
                // Hours to keep on that day, by block time.
                const mine = assignmentBlocks(a, day);
                s.requests.push({
                  id: crypto.randomUUID(),
                  assignmentId: a.id,
                  originalSlots: structuredClone(a.slots),
                  requestedSlots: mine.filter((b) =>
                    keep.some((k) => same(k, b)),
                  ),
                  reason: reason.trim(),
                  status: "Pending",
                });
              }
            },
          );
          if (ok) onClose();
        }}
      >
        <p>
          <strong>{session.title}</strong>
          <br />
          {format(parseISO(session.date), "EEEE d MMM yyyy")} · {session.start}–
          {session.end}
        </p>
        <fieldset className="stack">
          <legend className="small">
            Hours you can still do (leave all unticked if you can&apos;t come)
          </legend>
          {blocks(session).map((b) => (
            <label className="check-line" key={b.start}>
              <input
                type="checkbox"
                checked={keep.some((k) => same(k, b))}
                onChange={(e) =>
                  setKeep((prev) =>
                    e.target.checked
                      ? [...prev, b]
                      : prev.filter((k) => !same(k, b)),
                  )
                }
              />
              {b.start}–{b.end}
            </label>
          ))}
        </fieldset>
        {laterDays.length > 0 && (
          <label className="check-line">
            <input
              type="checkbox"
              checked={later}
              onChange={(e) => setLater(e.target.checked)}
            />
            Also for all my later days of this programme ({laterDays.length}:{" "}
            {laterDays
              .slice(0, 3)
              .map((s) => format(parseISO(s.date), "d MMM"))
              .join(", ")}
            {laterDays.length > 3 ? ", …" : ""})
          </label>
        )}
        <label>
          Reason *
          <textarea
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <p className="small muted">
          Your head coach will approve or reject this. You stay assigned until
          they approve.
        </p>
        <div className="actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!reason.trim()}>
            {days.length === 1
              ? "Send to head coach"
              : `Send for ${days.length} days`}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
