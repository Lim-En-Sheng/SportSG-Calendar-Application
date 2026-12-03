import type { Session } from "./model";
import { useStore } from "./store";
import { sessionStatus } from "./getSessionStatus";
export function SessionStatus({ session }: { session: Session }) {
  const { state, role, coachId, now } = useStore();
  const label = sessionStatus(state, session, role, coachId, now);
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

