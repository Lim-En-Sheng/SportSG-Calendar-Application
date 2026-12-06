import type { Role, Session, State } from "./model";
import { isCurrentHeadCoach } from "./headCoaches";
export function sessionStatus(
  state: State,
  session: Session,
  role: Role,
  coachId: string,
  now: string,
  userName?: string,
  showAssignmentCancellation = true,
) {
  const assignments = state.assignments.filter(
    (a) => a.sessionId === session.id && a.coachId === coachId,
  );
  const assigned =
    role === "Assistant Coach"
      ? assignments.some((a) => !a.cancelled && a.slots.length > 0)
      : role === "Head Coach" &&
        isCurrentHeadCoach(session.headCoachName, userName);
  if (
    session.cancelled ||
    (showAssignmentCancellation &&
      role === "Assistant Coach" &&
      !assigned &&
      assignments.some((a) => a.cancelled))
  )
    return "Cancelled";
  if (session.date + "T" + session.end <= now) return "Completed";
  if (assigned) return "Assigned";
  if (role !== "Assistant Coach") return "Scheduled";
  if (
    state.availability[coachId]?.includes(session.date) &&
    state.availabilitySubmissions?.[coachId]?.[session.date.slice(0, 7)] &&
    (state.availabilitySlots?.[coachId]?.[session.id]?.length ?? 0) > 0
  )
    return "Availability submitted";
  return "Available to apply";
}
