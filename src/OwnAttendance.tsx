import { Badge, Button } from "./components";
import { useStore } from "./store";
import {
  blocks,
  headCoachKey,
  headCoachRecord,
  headCoachWorked,
  stampConfirmed,
  hours,
  slotKey,
} from "./model";
import type { Mark, Session } from "./model";

/** Paid hours for a head coach at a session: the session's hour blocks (breaks unpaid). */
const paidHours = (session: Session) => hours(blocks(session));

/** Buttons for the head coach in charge to record (or undo) their own attendance: attended, or didn't. */
export function ConfirmOwnAttendance({ session }: { session: Session }) {
  const { state, owns, now, userName, commit } = useStore();
  if (!owns(session)) return null;
  const record = headCoachRecord(state, session.id);
  const started = `${session.date}T${session.start}` <= now;
  if (record) {
    const worked = hours(headCoachWorked(state, session));
    return (
      <div className="row wrap own-attendance">
        <Badge tone={worked ? "success" : ""}>
          {worked ? `I attended · ${worked} h` : "I didn't attend · 0 h"}
        </Badge>
        <Button
          variant="secondary"
          onClick={() =>
            void commit("Head Coach attendance undone", session.title, (s) => {
              const key = headCoachKey(session.id);
              const stamp = s.attendance[key]?.sessionConfirmedAt;
              // Keep the confirmed stamp so the session stays Completed.
              if (stamp)
                s.attendance[key] = {
                  marks: {},
                  notes: "",
                  savedAt: "",
                  headCoach: userName,
                  sessionConfirmedAt: stamp,
                };
              else delete s.attendance[key];
            })
          }
        >
          Undo
        </Button>
      </div>
    );
  }
  const recordOwn = (attended: boolean) =>
    void commit(
      attended
        ? "Head Coach attendance confirmed"
        : "Head Coach did not attend",
      `${session.title} · ${session.date} · ${attended ? paidHours(session) : 0} h`,
      (s) => {
        const stamp =
          s.attendance[headCoachKey(session.id)]?.sessionConfirmedAt;
        s.attendance[headCoachKey(session.id)] = {
          ...(stamp ? { sessionConfirmedAt: stamp } : {}),
          marks: Object.fromEntries(
            blocks(session).map((b) => [
              slotKey(b),
              (attended ? "Present" : "Absent") as Mark,
            ]),
          ),
          notes: "",
          savedAt: new Date().toISOString(),
          headCoach: userName,
        };
        stampConfirmed(s, session, new Date().toISOString());
      },
    );
  const wait = started ? undefined : "Available once the session starts";
  return (
    <div className="row wrap own-attendance">
      <Button disabled={!started} title={wait} onClick={() => recordOwn(true)}>
        I attended
      </Button>
      <Button
        variant="secondary"
        disabled={!started}
        title={wait}
        onClick={() => recordOwn(false)}
      >
        I didn't attend
      </Button>
    </div>
  );
}
