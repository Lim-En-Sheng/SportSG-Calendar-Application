import type { Session } from "./model";
import { useStore } from "./store";
import { sessionStatus } from "./getSessionStatus";
export function SessionStatus({
  session,
  showAssignmentCancellation = true,
}: {
  session: Session;
  showAssignmentCancellation?: boolean;
}) {
  const { state, role, coachId, now, userName } = useStore();
  const label = sessionStatus(
    state,
    session,
    role,
    coachId,
    now,
    userName,
    showAssignmentCancellation,
  );
  if (!label) return null;
  return (
    <span
      className={
        "badge session-status status-" +
        label.toLowerCase().replaceAll(" ", "-")
      }
      aria-label={"Session status: " + label}
    >
      {label}
    </span>
  );
}
