import { SessionStatus } from "./SessionStatus";
import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { blocks, slotText } from "./model";
import type { Session } from "./model";
import { useStore } from "./store";
import { AssignmentEditor } from "./AssignmentEditor";
import { Button, Modal, SessionInfo } from "./components";

export function SessionTimeline({
  sessions,
  details = false,
  onAvailability,
}: {
  sessions: Session[];
  details?: boolean;
  onAvailability?: (session: Session) => void;
}) {
  const { state, role, coachId, now } = useStore();
  const assistant = role === "Assistant Coach";
  const [programmeId, setProgrammeId] = useState("");
  const ordered = [...sessions].sort((a, b) => a.start.localeCompare(b.start));
  const programme = ordered.find((s) => s.id === programmeId) ?? ordered[0];
  const [editing, setEditing] = useState<string | null>(null);
  const selected = sessions.find((s) => s.id === editing);
  return (
    <div className="session-timeline">
      <p className="small muted">
        Singapore time · Grey: available · Green: assigned
      </p>
      {sessions.length > 1 && (
        <label>
          Programme
          <select
            value={programme?.id ?? ""}
            onChange={(e) => {
              setProgrammeId(e.target.value);
              setEditing(null);
            }}
          >
            {ordered.map((s) => (
              <option key={s.id} value={s.id}>
                {s.start}
                {"\u2013"}
                {s.end} {"\u00b7"} {s.title}
              </option>
            ))}
          </select>
        </label>
      )}
      {(programme ? [programme] : []).map((session) => {
        const slots = blocks(session);
        const assignments = state.assignments.filter(
          (a) => a.sessionId === session.id && !a.cancelled,
        );
        return (
          <section key={session.id} aria-label={`${session.title} timeline`}>
            <h3>{session.title}</h3>
            {!details && (
              <>
                <p className="small">
                  {session.date} {"\u00b7"} {session.start}
                  {"\u2013"}
                  {session.end} {"\u00b7"} SGT
                </p>
                <SessionStatus
                  session={session}
                  showAssignmentCancellation={false}
                />
              </>
            )}
            <p className="small muted">
              {session.venue} · Head coach:{" "}
              {session.headCoachName || "Not assigned"}
            </p>
            {details ? null : role === "Admin" ? (
              <Link className="button primary" to="/reports">
                View reports
              </Link>
            ) : !assistant ? (
              <div className="actions">
                <Button onClick={() => setEditing(session.id)}>
                  Update assignments
                </Button>
                <Link
                  className="button primary"
                  to={`/attendance/${session.id}`}
                >
                  Take attendance
                </Link>
              </div>
            ) : (
              <div className="actions wrap">
                <Link
                  className="button primary"
                  to={`${assignments.some((a) => a.coachId === coachId) ? "/sessions" : "/programmes"}?session=${encodeURIComponent(session.id)}${session.date + "T" + session.end <= now ? "&tab=Completed" : ""}`}
                >
                  {assignments.some((a) => a.coachId === coachId)
                    ? "View my session"
                    : "View programme"}
                </Link>
                {onAvailability &&
                  !assignments.some((a) => a.coachId === coachId) && (
                    <Button
                      variant="secondary"
                      disabled={session.date < now.slice(0, 10)}
                      onClick={() => onAvailability(session)}
                    >
                      {state.availability[coachId]?.includes(session.date) &&
                      (state.availabilitySlots?.[coachId]?.[session.id]
                        ?.length ?? 0) > 0
                        ? "Update availability"
                        : "Add availability"}
                    </Button>
                  )}
              </div>
            )}
            <ol className="timeline-blocks">
              {slots.map((slot, index) => {
                const assigned = (id: string) =>
                  assignments
                    .filter((a) => a.coachId === id)
                    .flatMap((a) => a.slots)
                    .filter((b) => b.start < slot.end && b.end > slot.start);
                const coaches = state.coaches.filter(
                  (c) =>
                    (!assistant || details || c.id === coachId) &&
                    (assigned(c.id).length ||
                      (!(details && assistant) &&
                        !(
                          details &&
                          state.assignments.some(
                            (a) =>
                              a.sessionId === session.id &&
                              a.coachId === c.id &&
                              a.cancelled,
                          )
                        ) &&
                        state.availability[c.id]?.includes(session.date) &&
                        !!state.availabilitySubmissions?.[c.id]?.[
                          session.date.slice(0, 7)
                        ] &&
                        (
                          state.availabilitySlots?.[c.id]?.[session.id] ?? []
                        ).includes(slot.start))),
                );
                return (
                  <Fragment key={slot.start}>
                    <li className="timeline-row">
                      <div className="timeline-time">
                        <time>{slot.start}</time>
                        <time>{slot.end}</time>
                      </div>
                      <div className="timeline-slot">
                        <strong>
                          {
                            state.coaches.filter((c) => assigned(c.id).length)
                              .length
                          }
                          /{session.needed} assigned
                        </strong>
                        {!coaches.length && (
                          <p className="small muted">
                            {details
                              ? "No coaches assigned to this slot."
                              : assistant
                                ? "You have not submitted availability for this slot."
                                : "No availability submitted."}
                          </p>
                        )}
                        <ul className="timeline-coaches">
                          {coaches.map((coach) => {
                            const worked = assigned(coach.id).map((b) => ({
                              start:
                                b.start < slot.start ? slot.start : b.start,
                              end: b.end > slot.end ? slot.end : b.end,
                            }));
                            return (
                              <li
                                key={coach.id}
                                className={
                                  worked.length
                                    ? "timeline-assigned"
                                    : "timeline-available"
                                }
                              >
                                <span>{coach.name}</span>
                                <small>
                                  {worked.length
                                    ? `Assigned · ${slotText(worked)}`
                                    : "Available · Not assigned"}
                                </small>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    </li>
                    {index < slots.length - 1 && (
                      <li className="timeline-row timeline-break">
                        <div aria-hidden="true" />
                        <span>15-minute break</span>
                      </li>
                    )}
                  </Fragment>
                );
              })}
            </ol>
          </section>
        );
      })}
      {selected && (
        <Modal title="Update assignments" onClose={() => setEditing(null)}>
          <SessionInfo session={selected} />
          <AssignmentEditor
            key={selected.id}
            session={selected}
            onClose={() => setEditing(null)}
          />
        </Modal>
      )}
    </div>
  );
}
