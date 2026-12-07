import { useState } from "react";
import { addDays, format, parseISO } from "date-fns";
import { Button, Modal } from "./components";
import { useStore } from "./store";
import { useUnsavedChanges } from "./unsavedChanges";
import { seasonEnd } from "./model";

const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/** Coaches tick the days they are free; the head coach assigns them from there. */
export function AvailabilityByDays({ onClose }: { onClose: () => void }) {
  const { state, coachId, now, commit } = useStore();
  const today = now.slice(0, 10);
  const last = seasonEnd(today);
  const days: string[] = [];
  for (
    let d = parseISO(today);
    format(d, "yyyy-MM-dd") <= last;
    d = addDays(d, 1)
  )
    days.push(format(d, "yyyy-MM-dd"));
  const inRange = (date: string) => date >= today && date <= last;

  const [initial] = useState(
    () => new Set((state.availability[coachId] ?? []).filter(inRange)),
  );
  const [ticked, setTicked] = useState(() => new Set(initial));
  const dirty =
    ticked.size !== initial.size || [...ticked].some((d) => !initial.has(d));
  const unsaved = useUnsavedChanges(dirty);
  const close = () => {
    if (unsaved.discard()) onClose();
  };
  const toggle = (dates: string[], on: boolean) => {
    const next = new Set(ticked);
    for (const d of dates) {
      if (on) next.add(d);
      else next.delete(d);
    }
    setTicked(next);
  };

  async function save() {
    const ok = await commit(
      "Availability submitted",
      `${ticked.size} days, ${format(parseISO(today), "d MMM")}–${format(parseISO(last), "d MMM yyyy")}`,
      (s) => {
        // Dates outside this window (past or later seasons) are kept.
        s.availability[coachId] = [
          ...(s.availability[coachId] ?? []).filter((d) => !inRange(d)),
          ...ticked,
        ].sort();
        // A ticked day covers every programme that day, so clear any older
        // per-programme hours in this window.
        const hours = s.availabilitySlots?.[coachId];
        if (hours)
          for (const session of s.sessions)
            if (inRange(session.date)) delete hours[session.id];
        s.availabilitySubmissions ??= {};
        s.availabilitySubmissions[coachId] ??= {};
        const submitted = s.availabilitySubmissions[coachId];
        for (const month of new Set(days.map((d) => d.slice(0, 7)))) {
          if (s.availability[coachId].some((d) => d.startsWith(month)))
            submitted[month] = { submittedAt: new Date().toISOString() };
          else delete submitted[month];
        }
      },
    );
    if (ok) {
      unsaved.saved();
      onClose();
    }
  }

  return (
    <Modal title="Submit availability" onClose={close}>
      <div className="stack" ref={unsaved.ref}>
        <p>
          Tick the days you can coach, from{" "}
          <strong>{format(parseISO(today), "d MMM yyyy")}</strong> to{" "}
          <strong>{format(parseISO(last), "d MMM yyyy")}</strong>. Your Head
          Coach will assign you to programmes on those days.
        </p>
        {WEEKDAYS.map((weekday) => {
          const group = days.filter(
            (d) => format(parseISO(d), "EEEE") === weekday,
          );
          const all = group.every((d) => ticked.has(d));
          const some = group.some((d) => ticked.has(d));
          return (
            <fieldset className="availability-weekday" key={weekday}>
              <legend>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={all}
                    ref={(el) => {
                      if (el) el.indeterminate = some && !all;
                    }}
                    onChange={(e) => toggle(group, e.target.checked)}
                  />
                  All {weekday}s
                </label>
              </legend>
              <div className="availability-days">
                {group.map((date) => (
                  <label
                    key={date}
                    className={`availability-day-chip ${ticked.has(date) ? "on" : ""}`}
                  >
                    <input
                      type="checkbox"
                      aria-label={format(parseISO(date), "EEEE d MMMM yyyy")}
                      checked={ticked.has(date)}
                      onChange={(e) => toggle([date], e.target.checked)}
                    />
                    {format(parseISO(date), "d MMM")}
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
        <div className="actions">
          <span className="small muted grow">
            {ticked.size} of {days.length} days ticked
          </span>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button disabled={!dirty} onClick={() => void save()}>
            Submit availability
          </Button>
        </div>
      </div>
    </Modal>
  );
}
