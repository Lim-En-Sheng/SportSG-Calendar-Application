import type { State, Role } from "./model";
import { assignmentBlocks, blocks, canVerify, reportRows } from "./model";
import { isCurrentHeadCoach } from "./headCoaches";
export type AttentionTask = {
  id: string;
  title: string;
  date: string;
  action: string;
  to: string;
};
export function attentionTasks(
  state: State,
  role: Role,
  coachId: string,
  now: string,
  userName?: string,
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
        to:
          "/reports?group=review&month=" +
          r.date.slice(0, 7) +
          "&coach=" +
          encodeURIComponent(r.coachId) +
          "&date=" +
          r.date,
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
            a.coachId === coachId &&
            !state.drafts[a.id]?.verifiedAt &&
            !state.submissions
              .filter(
                (v) => v.coachId === coachId && v.month === s.date.slice(0, 7),
              )
              .at(-1)?.records[a.id]?.verifiedAt,
        );
        return pending && canVerify(s, now)
          ? [
              {
                id: s.id,
                title: s.title,
                date: s.date,
                action: "Verify attendance",
                to: "/timesheet?assignment=" + encodeURIComponent(pending.id),
              },
            ]
          : [];
      }
      if (!isCurrentHeadCoach(s.headCoachName, userName)) return [];
      const started = s.date + "T" + s.start <= now;
      const needsAttendance =
        started &&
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
      return needsAttendance || needsAssignments
        ? [
            {
              id: s.id,
              title: s.title,
              date: s.date,
              action: needsAttendance
                ? "Complete attendance"
                : "Complete assignments",
              to: needsAttendance
                ? "/attendance/" + encodeURIComponent(s.id)
                : "/calendar?date=" + s.date,
            },
          ]
        : [];
    });
}
