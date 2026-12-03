import { AssignmentEditor } from "./AssignmentEditor";
import { SessionDetails } from "./SessionDetails";
import { isCurrentHeadCoach } from "./headCoaches";
import { SessionTimeline } from "./SessionTimeline";
import { useState } from "react";
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  isSameDay,
} from "date-fns";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Badge, Button, Heading, Modal, SessionInfo } from "./components";
import { useStore } from "./store";
import { blocks, slotText, assignmentBlocks } from "./model";
import type { Session, Slot } from "./model";

export function Calendar() {
  const { state, role, coachId, commit, now } = useStore();
  const activeSessions = state.sessions.filter((s) => !s.cancelled);
  const navigate = useNavigate();
  const [viewRequest, setViewRequest] = useState<string | null>(null);
  const requestForDate = (date: string, status: string) =>
    state.requests.some(
      (r) =>
        r.status === status &&
        state.assignments.some(
          (a) =>
            a.id === r.assignmentId &&
            a.coachId === coachId &&
            activeSessions.some((s) => s.id === a.sessionId && s.date === date),
        ),
    );
  const [month, setMonth] = useState(() =>
    startOfMonth(parseISO(now.slice(0, 10))),
  );
  // Week view state for mobile: start of the week (Monday)
  const [weekStart, setWeekStart] = useState(() => {
    const today = parseISO(now.slice(0, 10));
    return startOfWeek(today, { weekStartsOn: 1 });
  });
  const [selected, setSelected] = useState(() => now.slice(0, 10));
  const [availabilityDate, setAvailabilityDate] = useState<string | null>(null);
  const [availabilitySessions, setAvailabilitySessions] = useState<Session[]>(
    [],
  );
  const available = state.availability[coachId] ?? [];
  const assistant = role === "Assistant Coach";
  const head = role === "Head Coach";
  const isAssigned = (id: string) =>
    state.assignments.some(
      (a) => !a.cancelled && a.coachId === coachId && a.sessionId === id,
    );
  function openPastSession(session: Session) {
    if (session.date + "T" + session.end > now) return false;
    const assigned = assistant
      ? isAssigned(session.id)
      : head && isCurrentHeadCoach(session.headCoachName);
    navigate(
      (assigned ? "/sessions?tab=Completed&session=" : "/programmes?session=") +
        encodeURIComponent(session.id),
    );
    return true;
  }
  const hasAssignment = (date: string) =>
    state.assignments.some(
      (a) =>
        !a.cancelled &&
        a.coachId === coachId &&
        activeSessions.some((s) => s.id === a.sessionId && s.date === date),
    );
  const monthKey = format(month, "yyyy-MM");

  // Week view: 7 days starting from weekStart (Monday)
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const weekEnd = addDays(weekStart, 6);

  // Month view: all days in the month grid
  const monthStart = startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
    monthEnd = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
  const monthDays = [];
  for (let d = monthStart; d <= monthEnd; d = addDays(d, 1)) monthDays.push(d);

  const sessions = activeSessions.filter((s) => s.date === selected);
  const session = sessions[0];

  // All dates in the current month that have sessions (for arrow navigation)
  const monthSessionDates = [
    ...new Set(
      activeSessions
        .filter((s) => s.date.startsWith(monthKey))
        .map((s) => s.date),
    ),
  ].sort();

  // For arrow navigation, use all session dates in the month
  const previousDate = monthSessionDates
    .filter((date) => date < selected)
    .at(-1);
  const nextDate = monthSessionDates.find((date) => date > selected);

  // Find next upcoming session for the user (for "Next session" button)
  const todayStr = now.slice(0, 10);
  const upcomingSessions = activeSessions
    .filter((s) => {
      const isFuture = s.date + "T" + s.end > now;
      if (!isFuture) return false;
      if (assistant) {
        return state.assignments.some(
          (a) => !a.cancelled && a.sessionId === s.id && a.coachId === coachId,
        );
      }
      if (head) {
        return isCurrentHeadCoach(s.headCoachName);
      }
      return true; // Admin sees all
    })
    .sort((a, b) =>
      (a.date + "T" + a.start).localeCompare(b.date + "T" + b.start),
    );
  const nextUpcomingSession = upcomingSessions[0] || null;
  const isTodaySelected = selected === todayStr;
  function choose(date: string) {
    const daySessions = activeSessions.filter((s) => s.date === date);
    if (daySessions.length === 1 && openPastSession(daySessions[0])) return;
    if (!activeSessions.some((s) => s.date === date)) return;
    browseDate(date);
  }
  function browseDate(date?: string) {
    if (!date) return;
    setSelected(date);
    const d = parseISO(date);
    setMonth(startOfMonth(d));
    setWeekStart(startOfWeek(d, { weekStartsOn: 1 }));
  }

  // Week navigation
  const goToPrevWeek = () =>
    browseDate(format(addWeeks(weekStart, -1), "yyyy-MM-dd"));
  const goToNextWeek = () =>
    browseDate(format(addWeeks(weekStart, 1), "yyyy-MM-dd"));
  const goToTodayWeek = () => browseDate(todayStr);

  // Check if current week contains today
  const today = parseISO(now.slice(0, 10));
  const isCurrentWeek = today >= weekStart && today <= weekEnd;
  return (
    <>
      <Heading
        title={
          assistant
            ? "Set your monthly availability"
            : head
              ? "Deploy your coaching team"
              : "Programme calendar"
        }
        subtitle={
          assistant
            ? "Basketball Academy · Mark the days you can coach"
            : head
              ? "Basketball Academy · Assign available coaches and review change requests."
              : "Basketball Academy · View sessions and manage your programmes."
        }
      />
      <div className="calendar-layout">
        {/* Mobile: Compact 7-day week view */}
        <section className="card calendar-card mobile-week-view">
          <div className="row between week-nav">
            <Button
              variant="secondary"
              aria-label="Previous week"
              onClick={goToPrevWeek}
            >
              ‹
            </Button>
            <div className="week-range" aria-live="polite">
              <span className="week-range-text">
                {format(weekStart, "d MMM")} – {format(weekEnd, "d MMM yyyy")}
              </span>
              {!isCurrentWeek && (
                <Button
                  variant="link"
                  className="today-button"
                  onClick={goToTodayWeek}
                >
                  Today
                </Button>
              )}
            </div>
            <Button
              variant="secondary"
              aria-label="Next week"
              onClick={goToNextWeek}
            >
              ›
            </Button>
          </div>
          <div
            className="week-day-buttons"
            role="tablist"
            aria-label="Select a day"
          >
            {weekDays.map((day) => {
              const key = format(day, "yyyy-MM-dd");
              const events = activeSessions.filter((s) => s.date === key);
              const isSelected = selected === key;
              const isToday = isSameDay(day, today);
              return (
                <button
                  key={key}
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={format(day, "EEEE, d MMMM yyyy")}
                  className={`week-day-button ${isSelected ? "selected" : ""} ${isToday ? "today" : ""} ${events.length ? "has-events" : ""} ${key < now.slice(0, 10) ? "past" : ""} ${assistant && requestForDate(key, "Pending") ? "change-pending" : assistant && hasAssignment(key) ? "assigned" : assistant && available.includes(key) && !requestForDate(key, "Approved") ? "pending" : ""}`}
                  onClick={() => choose(key)}
                  disabled={!events.length}
                >
                  <span className="week-day-name">{format(day, "EEE")}</span>
                  <span className="week-day-number">{format(day, "d")}</span>
                  {events.length > 0 && (
                    <span className="week-day-event-count" aria-hidden="true">
                      {events.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {selected && (
            <div className="week-selected-sessions">
              {activeSessions
                .filter((s) => s.date === selected)
                .map((s) => (
                  <button
                    key={s.id}
                    className="week-session-link"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (openPastSession(s)) return;
                      if (assistant) {
                        setAvailabilityDate(selected);
                        setAvailabilitySessions(
                          activeSessions.filter(
                            (ses) =>
                              ses.date === selected && !isAssigned(ses.id),
                          ),
                        );
                      } else {
                        navigate(
                          `${assistant && isAssigned(s.id) ? "/sessions" : "/programmes"}?date=${selected}&session=${encodeURIComponent(s.id)}`,
                        );
                      }
                    }}
                  >
                    {s.title}
                  </button>
                ))}
            </div>
          )}
          <div className="week-legend">
            {[
              ["pending", "Pending"],
              ["change", "Change req."],
              ["assigned", "Assigned"],
            ].map(([file, title]) => (
              <span key={file} className="legend-item">
                <i
                  className={`legend-swatch legend-${file}`}
                  aria-hidden="true"
                />
                {title}
              </span>
            ))}
          </div>
          <p className="muted small week-hint">
            {assistant
              ? "Tap a date to submit availability."
              : "Tap a date to view sessions."}
          </p>
        </section>

        {/* Desktop: Full month calendar view */}
        <section className="card calendar-card desktop-month-view">
          <div className="row between">
            <h2>{format(month, "MMMM yyyy")}</h2>
            <div className="row">
              <Button
                variant="secondary"
                className="month-control"
                aria-label="Previous month"
                onClick={() => {
                  const nextMonth = addMonths(month, -1);
                  browseDate(format(startOfMonth(nextMonth), "yyyy-MM-dd"));
                }}
              >
                ‹
              </Button>
              <Button
                variant="secondary"
                className="month-control"
                aria-label="Next month"
                onClick={() => {
                  const nextMonth = addMonths(month, 1);
                  browseDate(format(startOfMonth(nextMonth), "yyyy-MM-dd"));
                }}
              >
                ›
              </Button>
            </div>
          </div>
          <br></br>
          <div className="weekdays">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <br></br>
          <div className="date-grid">
            {monthDays.map((day) => {
              const key = format(day, "yyyy-MM-dd"),
                events = activeSessions.filter((s) => s.date === key);
              return (
                <div className="calendar-cell" key={key}>
                  <button
                    type="button"
                    key={key}
                    aria-label={format(day, "EEEE, d MMMM yyyy")}
                    aria-description={[
                      key < now.slice(0, 10) ? "Past date" : "",
                      events.map((s) => s.title).join("; ") || "No programme",
                    ]
                      .filter(Boolean)
                      .join(". ")}
                    disabled={
                      !events.length
                    }
                    aria-pressed={
                      assistant
                        ? available.includes(key) || hasAssignment(key)
                        : selected === key
                    }
                    className={`day ${key < now.slice(0, 10) ? "past" : ""} ${!isSameMonth(day, month) ? "outside" : ""} ${selected === key ? "selected" : ""} ${assistant && requestForDate(key, "Pending") ? "change-pending-date" : assistant && hasAssignment(key) ? "assigned-date" : assistant && available.includes(key) && !requestForDate(key, "Approved") ? "pending-date" : ""}`}
                    onDoubleClick={() => {
                      if (events.length)
                        navigate(
                          `${assistant && hasAssignment(key) ? "/sessions" : "/programmes"}?date=${key}`,
                        );
                    }}
                    onClick={() => choose(key)}
                  >
                    <strong>{format(day, "d")}</strong>
                    {events.length > 0 && (
                      <span className="day-mobile">
                        {events.length} session{events.length > 1 ? "s" : ""}
                      </span>
                    )}
                  </button>
                  <div className="calendar-event-links">
                    {events.map((s) => (
                      <button
                        className="day-event"
                        title={s.title}
                        key={s.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (openPastSession(s)) return;
                          if (assistant) {
                            if (isAssigned(s.id)) {
                              navigate(
                                `/sessions?session=${encodeURIComponent(s.id)}`,
                              );
                            } else {
                              setAvailabilityDate(key);
                              setAvailabilitySessions(
                                activeSessions.filter(
                                  (ses) =>
                                    ses.date === key && !isAssigned(ses.id),
                                ),
                              );
                            }
                          } else {
                            navigate(
                              `${assistant && isAssigned(s.id) ? "/sessions" : "/programmes"}?date=${key}&session=${encodeURIComponent(s.id)}`,
                            );
                          }
                        }}
                        onDoubleClick={(e) => e.stopPropagation()}
                      >
                        {s.title}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="legend">
            {[
              ["pending", "Pending deployment"],
              ["change", "Pending change"],
              ["assigned", "Assigned session"],
            ].map(([file, title]) => (
              <span key={file}>
                <i
                  className={`legend-swatch legend-${file}`}
                  aria-hidden="true"
                />
                {title}
              </span>
            ))}
          </div>
          <p className="muted small">
            <br></br>
            {assistant
              ? "Click on a date to submit availability."
              : "Select a programme date to assign coaches."}
          </p>
        </section>
        <aside className="card daily-panel">
          {assistant ? (
            <>
              <div className="timeline-date-navigation">
                <Button
                  variant="secondary"
                  aria-label="Previous availability or assigned date"
                  disabled={!previousDate}
                  onClick={() => browseDate(previousDate)}
                >
                  {"‹"}
                </Button>
                <h2>{format(parseISO(selected), "EEEE, d MMMM yyyy")}</h2>
                <Button
                  variant="secondary"
                  aria-label="Next availability or assigned date"
                  disabled={!nextDate}
                  onClick={() => browseDate(nextDate)}
                >
                  {"›"}
                </Button>
              </div>
              {sessions.length ? (
                <SessionTimeline
                  key={selected}
                  sessions={sessions}
                  onAvailability={(programme) => {
                    if (
                      programme.date < now.slice(0, 10) ||
                      isAssigned(programme.id)
                    )
                      return;
                    setAvailabilityDate(programme.date);
                    setAvailabilitySessions([programme]);
                  }}
                />
              ) : (
                <div className="empty">
                  <p>
                    {isTodaySelected
                      ? "No programmes today."
                      : "No programmes on this date."}
                  </p>
                  {!isTodaySelected && (
                    <div className="empty-actions">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setSelected(todayStr);
                          setMonth(startOfMonth(parseISO(todayStr)));
                          setWeekStart(
                            startOfWeek(parseISO(todayStr), {
                              weekStartsOn: 1,
                            }),
                          );
                        }}
                      >
                        Today
                      </Button>
                      {nextUpcomingSession && (
                        <Button
                          onClick={() => {
                            setSelected(nextUpcomingSession.date);
                            setMonth(
                              startOfMonth(parseISO(nextUpcomingSession.date)),
                            );
                            setWeekStart(
                              startOfWeek(parseISO(nextUpcomingSession.date), {
                                weekStartsOn: 1,
                              }),
                            );
                          }}
                        >
                          Next session: {nextUpcomingSession.title}
                        </Button>
                      )}
                    </div>
                  )}
                  {isTodaySelected &&
                    nextUpcomingSession &&
                    nextUpcomingSession.date !== todayStr && (
                      <div className="empty-actions">
                        <Button
                          onClick={() => {
                            setSelected(nextUpcomingSession.date);
                            setMonth(
                              startOfMonth(parseISO(nextUpcomingSession.date)),
                            );
                            setWeekStart(
                              startOfWeek(parseISO(nextUpcomingSession.date), {
                                weekStartsOn: 1,
                              }),
                            );
                          }}
                        >
                          Next session: {nextUpcomingSession.title}
                        </Button>
                      </div>
                    )}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="timeline-date-navigation">
                <Button
                  variant="secondary"
                  aria-label="Previous session date"
                  disabled={!previousDate}
                  onClick={() => browseDate(previousDate)}
                >
                  {"\u2039"}
                </Button>
                <h2 aria-live="polite">
                  {selected
                    ? format(parseISO(selected), "EEEE, d MMMM yyyy")
                    : "Select a date"}
                </h2>
                <Button
                  variant="secondary"
                  aria-label="Next session date"
                  disabled={!nextDate}
                  onClick={() => browseDate(nextDate)}
                >
                  {"\u203a"}
                </Button>
              </div>
              {!session ? (
                <div className="empty">
                  <p>
                    {isTodaySelected
                      ? "No programmes today."
                      : "No programmes on this date."}
                  </p>
                  {!isTodaySelected && (
                    <div className="empty-actions">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setSelected(todayStr);
                          setMonth(startOfMonth(parseISO(todayStr)));
                          setWeekStart(
                            startOfWeek(parseISO(todayStr), {
                              weekStartsOn: 1,
                            }),
                          );
                        }}
                      >
                        Today
                      </Button>
                      {nextUpcomingSession && (
                        <Button
                          onClick={() => {
                            setSelected(nextUpcomingSession.date);
                            setMonth(
                              startOfMonth(parseISO(nextUpcomingSession.date)),
                            );
                            setWeekStart(
                              startOfWeek(parseISO(nextUpcomingSession.date), {
                                weekStartsOn: 1,
                              }),
                            );
                          }}
                        >
                          Next session: {nextUpcomingSession.title}
                        </Button>
                      )}
                    </div>
                  )}
                  {isTodaySelected &&
                    nextUpcomingSession &&
                    nextUpcomingSession.date !== todayStr && (
                      <div className="empty-actions">
                        <Button
                          onClick={() => {
                            setSelected(nextUpcomingSession.date);
                            setMonth(
                              startOfMonth(parseISO(nextUpcomingSession.date)),
                            );
                            setWeekStart(
                              startOfWeek(parseISO(nextUpcomingSession.date), {
                                weekStartsOn: 1,
                              }),
                            );
                          }}
                        >
                          Next session: {nextUpcomingSession.title}
                        </Button>
                      </div>
                    )}
                  {role === "Admin" && (
                    <Link className="button primary" to="/programmes/new">
                      Add programme
                    </Link>
                  )}
                </div>
              ) : (
                <div className="session-cards">
                  {sessions.map((s) => (
                    <SessionCard key={s.id} session={s} role={role} />
                  ))}
                </div>
              )}
            </>
          )}
        </aside>
      </div>
      {head && <ChangeQueue />}
      {viewRequest && (
        <RequestReview
          requestId={viewRequest}
          onClose={() => setViewRequest(null)}
        />
      )}
      {availabilityDate && (
        <AvailabilitySlots
          date={availabilityDate}
          sessions={availabilitySessions}
          value={state.availabilitySlots?.[coachId] ?? {}}
          available={available.includes(availabilityDate)}
          onClose={() => setAvailabilityDate(null)}
          onSave={async (choices) => {
            const saved = await commit(
              available.includes(availabilityDate)
                ? "Availability updated"
                : "Availability submitted",
              availabilityDate,
              (s) => {
                s.availabilitySlots ??= {};
                s.availabilitySlots[coachId] ??= {};
                Object.assign(s.availabilitySlots[coachId], choices);
                const any = s.sessions.some(
                  (p) =>
                    p.date === availabilityDate &&
                    (s.availabilitySlots?.[coachId]?.[p.id]?.length ?? 0) > 0,
                );
                s.availability[coachId] = [
                  ...new Set([
                    ...(s.availability[coachId] ?? []).filter(
                      (d) => d !== availabilityDate,
                    ),
                    ...(any ? [availabilityDate] : []),
                  ]),
                ];
                const key = availabilityDate.slice(0, 7);
                s.availabilitySubmissions ??= {};
                s.availabilitySubmissions[coachId] ??= {};
                if (s.availability[coachId].some((d) => d.startsWith(key)))
                  s.availabilitySubmissions[coachId][key] = {
                    submittedAt: new Date().toISOString(),
                  };
                else delete s.availabilitySubmissions[coachId][key];
              },
            );
            if (saved) setAvailabilityDate(null);
          }}
        />
      )}
    </>
  );
}

function SessionCard({ session, role }: { session: Session; role: string }) {
  const [editingAssignments, setEditingAssignments] = useState(false);
  const { state } = useStore();
  const assignment = state.assignments.find(
    (a) => a.sessionId === session.id && !a.cancelled,
  );
  const coach = assignment
    ? state.coaches.find((c) => c.id === assignment.coachId)
    : null;

  return (
    <section className="card session-card">
      <div className="session-card-header">
        <h3>{session.title}</h3>
        <span className="session-time">
          {session.start}–{session.end}
        </span>
      </div>
      <p className="session-venue">{session.venue}</p>
      {assignment && (
        <div className="session-coach">
          <span className="coach-label">Coach:</span>
          <span className="coach-name">{coach?.name || "Not assigned"}</span>
        </div>
      )}
      {role === "Head Coach" && (
        <Button
          variant="secondary"
          className="session-card-action"
          onClick={() => setEditingAssignments(true)}
        >
          Update assignments
        </Button>
      )}
      {editingAssignments && (
        <Modal
          title="Update assignments"
          onClose={() => setEditingAssignments(false)}
        >
          <SessionInfo session={session} />
          <AssignmentEditor
            session={session}
            onClose={() => setEditingAssignments(false)}
          />
        </Modal>
      )}
      {role === "Head Coach" && (
        <Link
          className="button secondary session-card-action"
          to={`/attendance/${session.id}`}
        >
          Take attendance
        </Link>
      )}
    </section>
  );
}

function ChangeQueue() {
  const { state } = useStore();
  const [review, setReview] = useState<string | null>(null);
  const pending = state.requests.filter((r) => r.status === "Pending");
  return (
    <section className="card requests">
      <h2>Change requests · {pending.length} pending</h2>
      {!pending.length && <p className="small muted">No change requests.</p>}
      {pending.map((r) => {
        const a = state.assignments.find((a) => a.id === r.assignmentId);
        const session = state.sessions.find((s) => s.id === a?.sessionId);
        return a && session ? (
          <div className="request-row" key={r.id}>
            <strong>
              {state.coaches.find((c) => c.id === a.coachId)?.name} ·{" "}
              {session.title} · {session.date}
            </strong>
            <Button onClick={() => setReview(r.id)}>
              Review change request
            </Button>
          </div>
        ) : null;
      })}
      {review && (
        <RequestReview requestId={review} onClose={() => setReview(null)} />
      )}
    </section>
  );
}

function RequestReview({
  requestId,
  onClose,
}: {
  requestId: string;
  onClose: () => void;
}) {
  const { state, role, commit } = useStore();
  const request = state.requests.find((r) => r.id === requestId)!;
  const assignment = state.assignments.find(
    (a) => a.id === request.assignmentId,
  )!;
  const session = state.sessions.find((s) => s.id === assignment.sessionId)!;
  return (
    <Modal title="Change request details" onClose={onClose}>
      <SessionInfo session={session} />
      <div className="two-col">
        <section className="card stack">
          <h3>Original time slots</h3>
          <p>{slotText(request.originalSlots ?? assignment.slots)}</p>
        </section>
        <section className="card stack">
          <h3>Requested time slots</h3>
          <p>{slotText(request.requestedSlots ?? [])}</p>
        </section>
      </div>
      <h3>Reason for change</h3>
      <p>{request.reason}</p>
      <Badge>{request.status}</Badge>
      {role === "Head Coach" && request.status === "Pending" && (
        <div className="actions">
          <Button
            variant="secondary"
            onClick={async () => {
              if (
                !(await commit(
                  "Change request rejected",
                  request.reason,
                  (s) => {
                    s.requests.find((r) => r.id === requestId)!.status =
                      "Rejected";
                  },
                ))
              )
                return;
              onClose();
            }}
          >
            Reject
          </Button>
          <Button
            onClick={async () => {
              if (
                !(await commit(
                  "Change request approved",
                  request.reason,
                  (s) => {
                    s.requests.find((r) => r.id === requestId)!.status =
                      "Approved";
                    const updated = s.assignments.find(
                      (a) => a.id === assignment.id,
                    )!;
                    const slots = structuredClone(request.requestedSlots ?? []);
                    updated.slots = slots;
                    updated.cancelled = slots.length === 0;
                    s.availabilitySlots ??= {};
                    s.availabilitySlots[assignment.coachId] ??= {};
                    s.availabilitySlots[assignment.coachId][session.id] = (
                      request.requestedSlots ?? assignment.slots
                    ).map((b) => b.start);
                  },
                ))
              )
                return;
              onClose();
            }}
          >
            Approve
          </Button>
        </div>
      )}
    </Modal>
  );
}

function AvailabilitySlots({
  date,
  sessions,
  value,
  available,
  onClose,
  onSave,
}: {
  date: string;
  sessions: Session[];
  value: Record<string, string[]>;
  available: boolean;
  onClose: () => void;
  onSave: (value: Record<string, string[]>) => void;
}) {
  const [choices, setChoices] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      sessions.map((s) => [
        s.id,
        value[s.id] ?? (available ? blocks(s).map((b) => b.start) : []),
      ]),
    ),
  );
  const all = sessions.every((s) =>
    blocks(s).every((b) => choices[s.id].includes(b.start)),
  );
  return (
    <Modal title="Select available time slots" onClose={onClose}>
      <p>{format(parseISO(date), "EEEE, d MMMM yyyy")} (SGT)</p>
      <label className="check-line">
        <input
          type="checkbox"
          checked={all}
          onChange={(e) =>
            setChoices(
              Object.fromEntries(
                sessions.map((s) => [
                  s.id,
                  e.target.checked ? blocks(s).map((b) => b.start) : [],
                ]),
              ),
            )
          }
        />
        Tick all
      </label>
      {sessions.map((s) => (
        <section className="card stack" key={s.id}>
          <h3>{s.title}</h3>
          <p className="small muted">{s.venue}</p>
          {blocks(s).map((b) => (
            <label className="check-line" key={b.start}>
              <input
                type="checkbox"
                checked={choices[s.id].includes(b.start)}
                onChange={(e) =>
                  setChoices({
                    ...choices,
                    [s.id]: e.target.checked
                      ? [...choices[s.id], b.start]
                      : choices[s.id].filter((start) => start !== b.start),
                  })
                }
              />
              {b.start}–{b.end}
            </label>
          ))}
        </section>
      ))}
      <p className="small muted">
        Submit these time slots directly to the head coach. Reopen this date to
        update them. Clear all slots to withdraw unassigned availability.
      </p>
      <div className="actions">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={() => onSave(choices)}>
          {available ? "Update availability" : "Submit availability"}
        </Button>
      </div>
    </Modal>
  );
}

export function Sessions() {
  const { state, role, coachId, now, commit } = useStore();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState(() =>
    params.get("tab") === "Completed" ? "Completed" : "Assigned",
  );
  const linkedDate = params.get("date"),
    linkedSession = params.get("session");
  const linkedProgramme = state.sessions.find((s) => s.id === linkedSession);
  const requestedMonth = (
    linkedProgramme?.date ??
    linkedDate ??
    params.get("month") ??
    now
  ).slice(0, 7);
  const sessionMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth)
    ? requestedMonth
    : now.slice(0, 7);
  const monthDate = parseISO(sessionMonth + "-01");
  function changeSessionMonth(offset: number) {
    setParams({ month: format(addMonths(monthDate, offset), "yyyy-MM") });
  }
  const isPending = (s: Session) =>
    !!state.availabilitySubmissions?.[coachId]?.[s.date.slice(0, 7)] &&
    !!state.availability[coachId]?.includes(s.date) &&
    (state.availabilitySlots?.[coachId]?.[s.id]?.length ?? 1) > 0;
  const [request, setRequest] = useState<string | null>(null);
  const [detail, setDetail] = useState<Session | null>(null);
  const [reason, setReason] = useState("");
  const [requestedSlots, setRequestedSlots] = useState<Slot[]>([]);
  const requestAssignment = state.assignments.find((a) => a.id === request);
  const requestSession = state.sessions.find(
    (s) => s.id === requestAssignment?.sessionId,
  );
  const mine =
    role === "Head Coach"
      ? state.sessions.filter((s) => isCurrentHeadCoach(s.headCoachName))
      : state.sessions.filter(
          (s) =>
            state.assignments.some(
              (a) => a.sessionId === s.id && a.coachId === coachId,
            ) || isPending(s),
        );
  const myActiveAssignments = (session: Session) =>
    state.assignments.filter(
      (a) =>
        a.sessionId === session.id && a.coachId === coachId && !a.cancelled,
    );
  const myAssignedSlots = (session: Session) =>
    myActiveAssignments(session)
      .flatMap((a) => a.slots)
      .sort((a, b) => a.start.localeCompare(b.start));
  const hasActiveAssignment = (session: Session) =>
    (role === "Head Coach" && isCurrentHeadCoach(session.headCoachName)) ||
    state.assignments.some(
      (a) =>
        a.sessionId === session.id &&
        !a.cancelled &&
        (role === "Head Coach" || a.coachId === coachId),
    );
  const hasCancelledAssignment = (session: Session) =>
    state.assignments.some(
      (a) =>
        a.sessionId === session.id &&
        a.cancelled &&
        (role === "Head Coach" || a.coachId === coachId),
    );
  const visible = mine.filter((s) => {
    if (!s.date.startsWith(sessionMonth)) return false;
    if (linkedDate || linkedSession)
      return (
        (!linkedDate || s.date === linkedDate) &&
        (!linkedSession || s.id === linkedSession)
      );
    if (tab === "Cancelled sessions")
      return (
        s.cancelled || (hasCancelledAssignment(s) && !hasActiveAssignment(s))
      );
    if (s.cancelled) return false;
    if (tab === "Pending")
      return (
        !hasActiveAssignment(s) &&
        !hasCancelledAssignment(s) &&
        (role === "Assistant Coach"
          ? isPending(s)
          : state.coaches.some(
              (c) =>
                state.availability[c.id]?.includes(s.date) &&
                (state.availabilitySlots?.[c.id]?.[s.id]?.length ?? 1) > 0,
            ))
      );
    return (
      hasActiveAssignment(s) &&
      (tab === "Completed"
        ? s.date + "T" + s.end <= now
        : s.date + "T" + s.end > now)
    );
  });
  return (
    <>
      <Heading
        title="My sessions"
        subtitle="Manage upcoming sessions and revisit your coaching history."
      />
      {(linkedDate || linkedSession) && (
        <Button
          variant="secondary"
          onClick={() => setParams({ month: sessionMonth })}
        >
          Show all my sessions
        </Button>
      )}
      <div
        className="row between wrap sessions-month-navigation"
        role="group"
        aria-label="Session month navigation"
      >
        <Button
          variant="secondary"
          aria-label="Previous month"
          onClick={() => changeSessionMonth(-1)}
        >
          {"\u2039"}
        </Button>
        <h2 aria-live="polite">{format(monthDate, "MMMM yyyy")}</h2>
        <Button
          variant="secondary"
          aria-label="Next month"
          onClick={() => changeSessionMonth(1)}
        >
          {"\u203a"}
        </Button>
        <Button
          variant="secondary"
          onClick={() => setParams({ month: now.slice(0, 7) })}
        >
          Current month
        </Button>
      </div>
      <div className="tabs">
        {(role === "Head Coach"
          ? ["Assigned", "Completed", "Cancelled sessions"]
          : ["Assigned", "Pending", "Completed", "Cancelled sessions"]
        ).map((t) => (
          <Button
            variant={tab === t ? "primary" : "secondary"}
            key={t}
            onClick={() => {
              setParams({ month: sessionMonth });
              setTab(t);
            }}
          >
            {t}
          </Button>
        ))}
      </div>
      <section className="stack">
        <h2>
          {linkedDate || linkedSession
            ? "Selected sessions"
            : tab === "Cancelled sessions"
              ? "Cancelled sessions"
              : tab === "Pending"
                ? "Pending sessions"
                : tab === "Completed"
                  ? "Completed sessions"
                  : "My assigned sessions"}
        </h2>
        {!visible.length && (
          <div className="card empty">
            {tab === "Cancelled sessions"
              ? "No cancelled sessions."
              : `No ${tab.toLowerCase()} sessions.`}
          </div>
        )}
        {visible.map((s) => (
          <div className="card session-row" key={s.id}>
            <div className="date-block">
              <small>{format(parseISO(s.date), "MMM")}</small>
              <strong>{format(parseISO(s.date), "d")}</strong>
            </div>
            <div className="grow">
              <h3>{s.title}</h3>
              <p>
                {s.start}–{s.end} · {s.venue}
              </p>
              {role === "Assistant Coach" &&
                myActiveAssignments(s).length > 0 && (
                  <p className="assigned-timeslots">
                    <strong>Your assigned timeslots:</strong>{" "}
                    {slotText(myAssignedSlots(s))}
                  </p>
                )}
              {(s.cancelled ||
                (hasCancelledAssignment(s) && !hasActiveAssignment(s))) && (
                <p className="notice neutral">
                  <strong>Reason:</strong>{" "}
                  {s.cancelled
                    ? "Cancelled session"
                    : "Unassigned to the session"}
                </p>
              )}
              <small>Head coach: {s.headCoachName || "Not assigned"}</small>
            </div>
            <Button onClick={() => setDetail(s)}>View details</Button>
            {role === "Head Coach" ? (
              !s.cancelled && (
                <Link className="button secondary" to={`/attendance/${s.id}`}>
                  Take attendance
                </Link>
              )
            ) : (
              <>
                {tab === "Assigned" &&
                  state.assignments.some(
                    (a) =>
                      !a.cancelled &&
                      a.sessionId === s.id &&
                      a.coachId === coachId,
                  ) && (
                    <Button
                      variant="secondary"
                      disabled={state.requests.some(
                        (r) =>
                          r.status === "Pending" &&
                          r.assignmentId ===
                            state.assignments.find(
                              (a) =>
                                !a.cancelled &&
                                a.sessionId === s.id &&
                                a.coachId === coachId,
                            )?.id,
                      )}
                      onClick={() => {
                        setRequest(
                          state.assignments.find(
                            (a) =>
                              !a.cancelled &&
                              a.sessionId === s.id &&
                              a.coachId === coachId,
                          )!.id,
                        );
                        setRequestedSlots(
                          assignmentBlocks(
                            state.assignments.find(
                              (a) =>
                                !a.cancelled &&
                                a.sessionId === s.id &&
                                a.coachId === coachId,
                            )!,
                            s,
                          ),
                        );
                        setReason("");
                      }}
                    >
                      Request change
                    </Button>
                  )}
              </>
            )}
          </div>
        ))}
      </section>
      {request && (
        <Modal
          title="Request a session change"
          onClose={() => setRequest(null)}
        >
          <p>
            Your Head Coach will review your request. Your assignment stays
            active until it is approved.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!reason.trim()) return;
              if (
                !(await commit("Change request submitted", reason, (s) => {
                  s.requests.push({
                    id: crypto.randomUUID(),
                    assignmentId: request,
                    originalSlots: structuredClone(requestAssignment!.slots),
                    requestedSlots: structuredClone(requestedSlots),
                    reason: reason.trim(),
                    status: "Pending",
                  });
                }))
              )
                return;
              setRequest(null);
            }}
          >
            {requestSession && (
              <section className="stack">
                <h3>Requested time slots</h3>
                {blocks(requestSession).map((b) => (
                  <label className="check-line" key={b.start}>
                    <input
                      type="checkbox"
                      checked={requestedSlots.some(
                        (slot) => slot.start === b.start && slot.end === b.end,
                      )}
                      onChange={(e) =>
                        setRequestedSlots(
                          e.target.checked
                            ? [...requestedSlots, b].sort((a, b) =>
                                a.start.localeCompare(b.start),
                              )
                            : requestedSlots.filter(
                                (slot) => slot.start !== b.start,
                              ),
                        )
                      }
                    />
                    {b.start}–{b.end}
                  </label>
                ))}
                <p className="small muted">
                  Untick all slots if you cannot attend.
                </p>
              </section>
            )}
            <label>
              Reason
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
              />
            </label>
            <div className="actions">
              <Button variant="secondary" onClick={() => setRequest(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!reason.trim()}>
                Submit request
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {detail && (
        <Modal title="Session details" onClose={() => setDetail(null)}>
          <SessionDetails session={detail} />
        </Modal>
      )}
    </>
  );
}
