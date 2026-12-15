import { useState } from "react";
import { addDays, format, isSameDay, parseISO } from "date-fns";
import { AssignmentEditor } from "./AssignmentEditor";
import { Badge, Button, Modal, SessionInfo } from "./components";
import { SessionStatus } from "./SessionStatus";
import { useStore } from "./store";
import { assignmentBlocks, blocks, programmeClass } from "./model";
import type { Session } from "./model";

/** A head coach's week at a glance: every session by day, and for each block
 * of hours, which coaches are on it. */
export function WeekPlan({
  sessions,
  weekStart,
  onPrevious,
  onNext,
  onThisWeek,
  onOpen,
}: {
  sessions: Session[];
  weekStart: Date;
  onPrevious: () => void;
  onNext: () => void;
  onThisWeek: () => void;
  onOpen: (s: Session) => void;
}) {
  const { state, now, manages } = useStore();
  const [editing, setEditing] = useState<Session | null>(null);
  const today = parseISO(now.slice(0, 10));
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const keys = days.map((d) => format(d, "yyyy-MM-dd"));
  const week = sessions
    .filter((s) => keys.includes(s.date))
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start),
    );
  const isThisWeek = days.some((d) => isSameDay(d, today));
  const coachName = (id: string) =>
    state.coaches.find((c) => c.id === id)?.name ?? "Unknown coach";
  const askedOff = (assignmentId: string) =>
    state.requests.some(
      (r) => r.assignmentId === assignmentId && r.status === "Pending",
    );
  // Each block of a session, with the coaches on it and how many are missing.
  const cover = (s: Session) => {
    const active = state.assignments.filter(
      (a) => a.sessionId === s.id && !a.cancelled,
    );
    return blocks(s).map((b) => {
      const on = active.flatMap((a) => {
        const part = assignmentBlocks(a, s).find(
          (x) => x.start < b.end && x.end > b.start,
        );
        return part ? [{ a, part }] : [];
      });
      return { block: b, on, short: Math.max(0, s.needed - on.length) };
    });
  };
  const shortSessions = week.filter((s) => cover(s).some((c) => c.short > 0));
  return (
    <section className="card week-plan-card" aria-label="Week plan">
      <div className="row between week-nav">
        <Button
          variant="secondary"
          aria-label="Previous week"
          onClick={onPrevious}
        >
          ‹
        </Button>
        <div className="week-range" aria-live="polite">
          <h2>
            {format(days[0], "d MMM")} – {format(days[6], "d MMM yyyy")}
          </h2>
          {!isThisWeek && (
            <Button variant="link" onClick={onThisWeek}>
              This week
            </Button>
          )}
        </div>
        <Button variant="secondary" aria-label="Next week" onClick={onNext}>
          ›
        </Button>
      </div>
      <p className="muted" role="status">
        {week.length} session{week.length === 1 ? "" : "s"} this week
        {shortSessions.length > 0 &&
          ` · ${shortSessions.length} still need${shortSessions.length === 1 ? "s" : ""} coaches`}
      </p>
      <div className="week-plan">
        {days.map((day, i) => {
          const list = week.filter((s) => s.date === keys[i]);
          return (
            <div
              className={`week-plan-day ${isSameDay(day, today) ? "today" : ""}`}
              key={keys[i]}
            >
              <h3>
                {format(day, "EEE")} <span>{format(day, "d MMM")}</span>
              </h3>
              {!list.length && <p className="muted small">No sessions</p>}
              {list.map((s) => (
                <article
                  className={`week-plan-session ${programmeClass(s)}`}
                  key={s.id}
                  aria-label={`${s.title}, ${format(day, "EEEE d MMM")} ${s.start}–${s.end}`}
                >
                  <button
                    type="button"
                    className="week-plan-title"
                    onClick={() => onOpen(s)}
                  >
                    {s.title}
                  </button>
                  <SessionStatus session={s} />
                  <p className="week-plan-meta">
                    <strong>
                      {s.start}–{s.end}
                    </strong>
                    <br />
                    {s.venue}
                    {s.level ? ` · ${s.level}` : ""}
                  </p>
                  <ul className="week-plan-blocks">
                    {cover(s).map(({ block, on, short }) => (
                      <li key={block.start}>
                        <span className="week-plan-time">
                          {block.start}–{block.end}
                        </span>
                        <span className="week-plan-coaches">
                          {on.map(({ a, part }) => (
                            <span
                              className={`chip ${askedOff(a.id) ? "asked-off" : ""}`}
                              key={a.id}
                            >
                              {coachName(a.coachId)}
                              {(part.start !== block.start ||
                                part.end !== block.end) &&
                                ` (${part.start}–${part.end})`}
                              {askedOff(a.id) && " · asked off"}
                            </span>
                          ))}
                          {short > 0 && (
                            <Badge tone="warning">{short} more needed</Badge>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {manages(s) && `${s.date}T${s.end}` > now && (
                    <Button variant="secondary" onClick={() => setEditing(s)}>
                      Update assignments
                    </Button>
                  )}
                </article>
              ))}
            </div>
          );
        })}
      </div>
      {editing && (
        <Modal title="Update assignments" onClose={() => setEditing(null)}>
          <SessionInfo session={editing} />
          <AssignmentEditor
            session={editing}
            onClose={() => setEditing(null)}
          />
        </Modal>
      )}
    </section>
  );
}
