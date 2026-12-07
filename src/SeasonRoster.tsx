import { Fragment, useState } from "react";
import { format, parseISO } from "date-fns";
import { AssignWarning } from "./AssignWarning";
import { Badge, Button, Modal } from "./components";
import {
  applyCoach,
  coachRange,
  maxCoaches,
  assignmentBlocks,
  blocks,
  hasCrossProgrammeOverlap,
  isAvailable,
  programmeClass,
  seasonOf,
  reportsTo,
  headCoachesText,
} from "./model";
import type { Coach, Session, State } from "./model";
import { useStore } from "./store";
import { useUnsavedChanges } from "./unsavedChanges";

const overlaps = (a: { start: string; end: string }, b: typeof a) =>
  a.start < b.end && b.start < a.end;

/** Sessions of one weekly programme in one season: same title, venue, time,
 * weekday and head coach. */
function weeklyGroups(sessions: Session[]): Session[][] {
  const groups = new Map<string, Session[]>();
  for (const s of sessions) {
    const key = [
      s.title,
      s.venue,
      s.start,
      s.end,
      parseISO(s.date).getDay(),
      (s.headCoachName ?? "").trim().toLowerCase(),
      seasonOf(s.date).start,
    ].join("|");
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const weekday = (s: Session) => (parseISO(s.date).getDay() + 6) % 7; // Monday first
  return [...groups.values()]
    .map((g) => g.sort((a, b) => a.date.localeCompare(b.date)))
    .sort(
      (a, b) =>
        seasonOf(a[0].date).start.localeCompare(seasonOf(b[0].date).start) ||
        weekday(a[0]) - weekday(b[0]) ||
        a[0].start.localeCompare(b[0].start) ||
        a[0].title.localeCompare(b[0].title),
    );
}

const assignedOn = (state: State, coachId: string, session: Session) =>
  state.assignments.some(
    (a) => !a.cancelled && a.sessionId === session.id && a.coachId === coachId,
  );

/** Every hour of the session has as many coaches as it needs. */
function fullyStaffed(state: State, s: Session) {
  const active = state.assignments.filter(
    (a) => !a.cancelled && a.sessionId === s.id,
  );
  return blocks(s).every(
    (b) =>
      active.filter((a) => assignmentBlocks(a, s).some((x) => overlaps(x, b)))
        .length >= s.needed,
  );
}

const shortDates = (sessions: Session[]) => {
  const dates = sessions.map((s) => format(parseISO(s.date), "d MMM"));
  return dates.length > 3
    ? `${dates.slice(0, 3).join(", ")} +${dates.length - 3} more`
    : dates.join(", ");
};

/** One row per weekly programme per season, with its coaching team. */
export function SeasonRoster({ sessions }: { sessions: Session[] }) {
  const { state, manages, now } = useStore();
  const [editing, setEditing] = useState<Session[] | null>(null);
  const upcoming = (g: Session[]) =>
    g.filter((s) => `${s.date}T${s.start}` > now);
  const groups = weeklyGroups(sessions.filter((s) => manages(s)));
  const seasons = [...new Set(groups.map((g) => seasonOf(g[0].date).label))];
  return (
    <>
      <p className="muted">
        Set each programme's coaches once for the season. They are assigned for
        the full session every week. To change a single day (sick, leaving
        early), open that day from the calendar or the By date list.
      </p>
      {!groups.length && (
        <div className="card empty">No programmes to assign.</div>
      )}
      {seasons.map((season) => (
        <section className="card stack" key={season}>
          <h2>{season}</h2>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Programme</th>
                  <th>Head coach</th>
                  <th>Team</th>
                  <th>Staffed</th>
                  <th className="programme-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {groups
                  .filter((g) => seasonOf(g[0].date).label === season)
                  .map((group) => {
                    const first = group[0];
                    const next = upcoming(group);
                    const team = state.coaches
                      .map((c) => ({
                        coach: c,
                        weeks: group.filter((s) => assignedOn(state, c.id, s))
                          .length,
                      }))
                      .filter((t) => t.weeks > 0);
                    const staffed = group.filter((s) =>
                      fullyStaffed(state, s),
                    ).length;
                    return (
                      <tr key={first.id}>
                        <td>
                          <strong>{format(parseISO(first.date), "EEE")}</strong>{" "}
                          {first.start}–{first.end}
                          <small className="block">
                            {group.length} weeks ·{" "}
                            {format(parseISO(first.date), "d MMM")}
                            {group.length > 1 &&
                              ` – ${format(parseISO(group.at(-1)!.date), "d MMM")}`}
                          </small>
                        </td>
                        <td>
                          <div
                            className={`programme-chip ${programmeClass(first)}`}
                          >
                            {first.title}
                          </div>
                          <small className="block">{first.venue}</small>
                        </td>
                        <td>{first.headCoachName || "Not assigned"}</td>
                        <td>
                          {team.length ? (
                            team.map((t) => (
                              <span className="block" key={t.coach.id}>
                                {t.coach.name}
                                {t.weeks < group.length && (
                                  <small className="muted">
                                    {" "}
                                    · {t.weeks}/{group.length} weeks
                                  </small>
                                )}
                              </span>
                            ))
                          ) : (
                            <span className="muted">No coaches yet</span>
                          )}
                        </td>
                        <td>
                          <Badge
                            tone={
                              staffed === group.length ? "success" : "warning"
                            }
                          >
                            {staffed}/{group.length} weeks
                          </Badge>
                          <small className="block muted">
                            needs {coachRange(first)}
                          </small>
                        </td>
                        <td className="programme-actions">
                          {next.length > 0 && (
                            <Button onClick={() => setEditing(next)}>
                              Edit team
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {editing && (
        <Modal title="Season team" onClose={() => setEditing(null)}>
          <TeamEditor sessions={editing} onClose={() => setEditing(null)} />
        </Modal>
      )}
    </>
  );
}

/** Pick the coaches for every remaining week of one weekly programme. */
function TeamEditor({
  sessions,
  onClose,
}: {
  sessions: Session[];
  onClose: () => void;
}) {
  const { state, commit, notify } = useStore();
  const first = sessions[0];
  const weeks = sessions.length;
  const [initial] = useState(() =>
    state.coaches
      .filter((c) => sessions.some((s) => assignedOn(state, c.id, s)))
      .map((c) => c.id),
  );
  const [team, setTeam] = useState<string[]>(initial);
  // Existing team members to add to the weeks they are missing.
  const [fill, setFill] = useState<string[]>([]);
  // Coaches the head coach chose to add on every week, available or not.
  const [anyway, setAnyway] = useState<string[]>([]);
  // A coach waiting for the head coach to confirm the warning.
  const [pending, setPending] = useState<{
    coach: Coach;
    reasons: string[];
    free: number;
  } | null>(null);
  const availableWeeks = (coachId: string) =>
    sessions.filter((s) => isAvailable(state, coachId, s));
  // Everyone can be added; coaches with no availability for these weeks sit
  // in a collapsed group and need a confirmation.
  const listed = (c: Coach) =>
    team.includes(c.id) ||
    initial.includes(c.id) ||
    availableWeeks(c.id).length > 0;
  const candidates = state.coaches
    .filter(listed)
    .sort(
      (a, b) =>
        availableWeeks(b.id).length - availableWeeks(a.id).length ||
        a.name.localeCompare(b.name),
    );
  // The head coach's own pool first; everyone else in a collapsed group.
  const grouping = state.coaches.some((c) => c.headCoaches?.length);
  const isHome = (c: Coach) => reportsTo(c, first.headCoachName);
  const home = grouping ? candidates.filter(isHome) : candidates;
  const others = grouping ? candidates.filter((c) => !isHome(c)) : [];
  const unavailable = state.coaches
    .filter((c) => !listed(c))
    .sort(
      (a, b) =>
        Number(!isHome(a)) - Number(!isHome(b)) || a.name.localeCompare(b.name),
    );
  const added = team.filter((id) => !initial.includes(id));
  const removed = initial.filter((id) => !team.includes(id));
  const dirty = added.length > 0 || removed.length > 0 || fill.length > 0;
  const tooMany = team.length > maxCoaches(first);
  const unsaved = useUnsavedChanges(dirty);

  async function save() {
    const skipped: string[] = [];
    const ok = await commit(
      "Season team updated",
      `${first.title} · every ${format(parseISO(first.date), "EEEE")} ${first.start} · ${weeks} weeks`,
      (s) => {
        for (const session of sessions) {
          const day = format(parseISO(session.date), "d MMM");
          for (const coachId of removed) applyCoach(s, session.id, coachId, []);
          for (const coachId of [...added, ...fill]) {
            if (assignedOn(s, coachId, session)) continue; // keep one-day changes
            const name = s.coaches.find((c) => c.id === coachId)?.name;
            // Coaches are added on days, and hours, they said they are available,
            // unless the head coach chose to add them anyway.
            const any = anyway.includes(coachId);
            const free = (b: { start: string }) =>
              any || isAvailable(s, coachId, session, b.start);
            if (!any && !isAvailable(s, coachId, session)) {
              skipped.push(`${name} on ${day} (not available)`);
              continue;
            }
            const others = s.assignments.filter(
              (a) => !a.cancelled && a.sessionId === session.id,
            );
            const full = blocks(session).every(
              (b) =>
                others.filter((a) =>
                  assignmentBlocks(a, session).some((x) => overlaps(x, b)),
                ).length >= maxCoaches(session),
            );
            if (
              full ||
              !blocks(session).some(
                (b) =>
                  free(b) &&
                  others.filter((a) =>
                    assignmentBlocks(a, session).some((x) => overlaps(x, b)),
                  ).length < maxCoaches(session),
              )
            ) {
              skipped.push(`${name} on ${day} (session full)`);
              continue;
            }
            const open = blocks(session).filter(
              (b) =>
                free(b) &&
                others.filter((a) =>
                  assignmentBlocks(a, session).some((x) => overlaps(x, b)),
                ).length < maxCoaches(session),
            );
            if (hasCrossProgrammeOverlap(s, coachId, session.id, open)) {
              skipped.push(`${name} on ${day} (booked elsewhere)`);
              continue;
            }
            applyCoach(s, session.id, coachId, open);
          }
        }
      },
    );
    if (!ok) return;
    notify(
      skipped.length
        ? `Team saved. Skipped: ${skipped.join(", ")}.`
        : `Team saved for ${weeks} weeks.`,
    );
    unsaved.saved();
    onClose();
  }

  return (
    <div className="stack" ref={unsaved.ref}>
      <div className="card stack">
        <div
          className={`programme-chip ${programmeClass(first)}`}
          style={{ alignSelf: "flex-start" }}
        >
          {first.title}
        </div>
        <strong>
          Every {format(parseISO(first.date), "EEEE")}, {first.start}–
          {first.end}
        </strong>
        <span className="muted">
          {first.venue} · {format(parseISO(first.date), "d MMM")}
          {weeks > 1 &&
            ` – ${format(parseISO(sessions.at(-1)!.date), "d MMM yyyy")}`}{" "}
          ({weeks} {weeks === 1 ? "week" : "weeks"}) · needs {coachRange(first)}{" "}
          coaches
        </span>
      </div>
      <fieldset className="card stack" aria-label="Coaches">
        <legend>
          Coaches · {team.length} picked · needs {coachRange(first)}
        </legend>
        {!candidates.length && (
          <p className="small muted">
            No coaches have said they are available for these days. You can
            still add someone from the list below.
          </p>
        )}
        {grouping && !home.length && candidates.length > 0 && (
          <p className="small muted">
            None of {first.headCoachName || "this head coach"}&apos;s coaches
            are available. Coaches from other head coaches are below.
          </p>
        )}
        {[home, others, unavailable].map((group, gi) => {
          const items = group.map((c) => {
            const free = availableWeeks(c.id);
            const missing = sessions.filter((s) => !free.includes(s));
            const onWeeks = sessions.filter((s) => assignedOn(state, c.id, s));
            const ticked = team.includes(c.id);
            const was = initial.includes(c.id);
            return (
              <div className="stack coach-assign" key={c.id}>
                <label className="coach-check">
                  <input
                    type="checkbox"
                    aria-label={c.name}
                    checked={ticked}
                    onChange={(e) => {
                      if (!e.target.checked) {
                        setTeam((prev) => prev.filter((id) => id !== c.id));
                        setFill((prev) => prev.filter((id) => id !== c.id));
                        setAnyway((prev) => prev.filter((id) => id !== c.id));
                        return;
                      }
                      const reasons = was
                        ? []
                        : [
                            ...(!free.length
                              ? [
                                  `${c.name} hasn't said they are available for any of these ${weeks} weeks.`,
                                ]
                              : missing.length
                                ? [
                                    `${c.name} isn't available on ${shortDates(missing)}.`,
                                  ]
                                : []),
                            ...(grouping && !isHome(c) && c.headCoaches?.length
                              ? [
                                  `${c.name} reports to ${headCoachesText(c)}, who will see these bookings on their Assign coaches page.`,
                                ]
                              : []),
                          ];
                      if (reasons.length)
                        setPending({ coach: c, reasons, free: free.length });
                      else setTeam((prev) => [...prev, c.id]);
                    }}
                  />
                  <span>
                    {c.name}
                    {grouping && !isHome(c) && (
                      <small className="block muted">
                        {c.headCoaches?.length
                          ? `Reports to ${headCoachesText(c)}`
                          : "No head coach set"}
                      </small>
                    )}
                  </span>
                  <small>
                    {was && ticked
                      ? onWeeks.length === weeks
                        ? "In team · every week"
                        : `In team · ${onWeeks.length}/${weeks} weeks`
                      : was
                        ? "Will be removed from every week"
                        : ticked && anyway.includes(c.id)
                          ? "Adding every week, available or not"
                          : !free.length
                            ? "No availability submitted"
                            : missing.length
                              ? `Available ${free.length}/${weeks} weeks · not ${shortDates(missing)}`
                              : "Available every week"}
                  </small>
                </label>
                {was && ticked && onWeeks.length < weeks && (
                  <label className="check-line coach-hours">
                    <input
                      type="checkbox"
                      checked={fill.includes(c.id)}
                      onChange={(e) =>
                        setFill((prev) =>
                          e.target.checked
                            ? [...prev, c.id]
                            : prev.filter((id) => id !== c.id),
                        )
                      }
                    />
                    <small>
                      Also add to the other {weeks - onWeeks.length} weeks
                    </small>
                  </label>
                )}
              </div>
            );
          });
          if (gi === 0) return <Fragment key="home">{items}</Fragment>;
          return group.length ? (
            <details key={gi} className="other-coaches">
              <summary>
                {gi === 1
                  ? `Coaches from other head coaches (${group.length})`
                  : `No availability for these weeks (${group.length})`}
              </summary>
              <div className="stack">{items}</div>
            </details>
          ) : null;
        })}
      </fieldset>
      {pending && (
        <AssignWarning
          coachName={pending.coach.name}
          reasons={pending.reasons}
          onCancel={() => setPending(null)}
        >
          {pending.free > 0 && (
            <Button
              variant={pending.free < weeks ? "secondary" : "primary"}
              onClick={() => {
                setTeam((prev) => [...prev, pending.coach.id]);
                setPending(null);
              }}
            >
              {pending.free < weeks
                ? `Only available weeks (${pending.free})`
                : "Add anyway"}
            </Button>
          )}
          {pending.free < weeks && (
            <Button
              onClick={() => {
                setTeam((prev) => [...prev, pending.coach.id]);
                setAnyway((prev) => [...prev, pending.coach.id]);
                setPending(null);
              }}
            >
              All {weeks} weeks anyway
            </Button>
          )}
        </AssignWarning>
      )}
      {tooMany && (
        <p className="notice warning">
          This programme takes at most {maxCoaches(first)} coaches. Untick{" "}
          {team.length - maxCoaches(first)} before saving.
        </p>
      )}
      <p className="small muted">
        New team members are assigned for the full session every week they are
        available. Changes you made to single days are kept.
      </p>
      <div className="row wrap" style={{ justifyContent: "flex-end" }}>
        <Button
          variant="secondary"
          onClick={() => {
            if (unsaved.discard()) onClose();
          }}
        >
          Cancel
        </Button>
        <Button disabled={!dirty || tooMany} onClick={() => void save()}>
          Save team
        </Button>
      </div>
    </div>
  );
}
