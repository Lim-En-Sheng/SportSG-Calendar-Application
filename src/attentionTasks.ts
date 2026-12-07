import type { State, Role, Session } from "./model";
import {
  assignmentBlocks,
  blocks,
  canVerify,
  headCoachRecord,
  partialPending,
  reportRows,
  sessionConfirmed,
  submittedRecord,
} from "./model";
export type AttentionTask = {
  id: string;
  title: string;
  date: string;
  action: string;
  to: string;
  /** Head Coach: staffing an upcoming session, or attendance for one that has started. */
  kind: "assign" | "attendance";
};
export function attentionTasks(
  state: State,
  role: Role,
  coachId: string,
  now: string,
  /** Head Coach: programmes they are in charge of. */
  owns: (session: Session) => boolean = () => false,
): AttentionTask[] {
  if (role === "Admin")
    return reportRows(state)
      .filter(
        (r) =>
          r.status === "Admin review" &&
          state.sessions.some(
            (s) =>
              s.id ===
                state.assignments.find((a) => a.id === r.id)?.sessionId &&
              s.date + "T" + s.end <= now,
          ),
      )
      .map((r) => ({
        id: r.id,
        title: r.programme,
        date: r.date,
        action: "Review discrepancy",
        kind: "attendance" as const,
        to:
          "/reports?month=" +
          r.date.slice(0, 7) +
          "&person=" +
          encodeURIComponent("ac:" + r.coachId),
      }));
  return state.sessions
    .filter((s) => !s.cancelled)
    .flatMap((s) => {
      const assigned = state.assignments.filter(
        (a) => a.sessionId === s.id && !a.cancelled && a.slots.length > 0,
      );
      if (role === "Assistant Coach") {
        const pending = assigned.find(
          (a) =>
            a.coachId === coachId && !submittedRecord(state, a, s)?.verifiedAt,
        );
        return pending && canVerify(s, now, state)
          ? [
              {
                id: s.id,
                title: s.title,
                date: s.date,
                action: "Confirm my hours",
                kind: "attendance" as const,
                to:
                  "/sessions?tab=To+confirm&assignment=" +
                  encodeURIComponent(pending.id),
              },
            ]
          : [];
      }
      if (!owns(s)) return [];
      const started = s.date + "T" + s.start <= now;
      // A confirmed session never asks for attendance again (partial reviews still do).
      const confirmed = sessionConfirmed(state, s.id);
      const needsAttendance =
        started &&
        !confirmed &&
        assigned.some(
          (a) =>
            !state.attendance[a.id]?.savedAt ||
            assignmentBlocks(a, s).some(
              (b) =>
                !["Present", "Absent"].includes(
                  state.attendance[a.id]?.marks[b.start + "-" + b.end],
                ),
            ),
        );
      const needsAssignments =
        !started &&
        blocks(s).some(
          (b) =>
            assigned.filter((a) =>
              assignmentBlocks(a, s).some(
                (slot) => slot.start <= b.start && slot.end >= b.end,
              ),
            ).length < s.needed,
        );
      const needsPartial = assigned.some((a) => partialPending(state, a, s));
      const needsOwnAttendance =
        started && !confirmed && !headCoachRecord(state, s.id);
      return needsPartial ||
        needsAttendance ||
        needsOwnAttendance ||
        needsAssignments
        ? [
            {
              id: s.id,
              title: s.title,
              date: s.date,
              action: needsPartial
                ? "Confirm partial session"
                : needsAttendance
                  ? "Complete attendance"
                  : needsOwnAttendance
                    ? "Confirm my attendance"
                    : "Complete assignments",
              kind: needsAssignments
                ? ("assign" as const)
                : ("attendance" as const),
              to: needsAssignments
                ? "/programmes?date=" + s.date
                : "/attendance/" + encodeURIComponent(s.id),
            },
          ]
        : [];
    });
}
