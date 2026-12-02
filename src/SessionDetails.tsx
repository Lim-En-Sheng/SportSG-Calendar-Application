import type { Session } from "./model";
import { slotText } from "./model";
import { useStore } from "./store";
import { SessionInfo } from "./components";
import { SessionTimeline } from "./SessionTimeline";
import { isCurrentHeadCoach } from "./headCoaches";

export function SessionDetails({ session }: { session: Session }) {
  const { state, role, coachId } = useStore();
  const current = state.sessions.find((s) => s.id === session.id);
  if (!current) return <p>This programme is no longer available.</p>;
  const assigned = state.assignments.filter(
    (a) => a.sessionId === current.id && !a.cancelled && a.slots.length > 0,
  );
  const canSeeTimeline =
    role === "Admin" ||
    (role === "Head Coach"
      ? isCurrentHeadCoach(current.headCoachName)
      : state.assignments.some(
          (a) => a.sessionId === current.id && a.coachId === coachId,
        ));
  return (
    <>
      <SessionInfo session={current} />
      {canSeeTimeline ? (
        <SessionTimeline sessions={[current]} details />
      ) : (
        <>
          <h3>Assigned coaches</h3>
          {assigned.length ? (
            <ol className="coach-list">
              {assigned.map((a) => (
                <li key={a.id}>
                  {state.coaches.find((c) => c.id === a.coachId)?.name ??
                    "Unknown coach"}{" "}
                  · {slotText(a.slots)}
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">No coaches assigned.</p>
          )}
        </>
      )}
    </>
  );
}
