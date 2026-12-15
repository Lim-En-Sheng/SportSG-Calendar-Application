import { MonthNavigation } from "./MonthNavigation";
import { GenerateTimesheet } from "./TimesheetExport";
import { ChangeRequestTimeline } from "./ChangeRequestTimeline";
import { CantMakeIt } from "./CantMakeIt";
import { SessionStatus } from "./SessionStatus";
import { AssignmentEditor } from "./AssignmentEditor";
import { ConfirmOwnAttendance } from "./OwnAttendance";
import { ConfirmHours } from "./ConfirmHours";
import { SessionDetails } from "./SessionDetails";
import { SessionTimeline } from "./SessionTimeline";
import { WeekPlan } from "./WeekPlan";
import { useState } from "react";
import {
  addDays,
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
import {
  Badge,
  Button,
  Heading,
  Modal,
  ProgrammeLegend,
  SessionInfo,
} from "./components";
import { useStore } from "./store";
import {
  blocks,
  slotText,
  programmeClass,
  canAskToLeave,
  leaveRequested,
  isAvailable,
  attendanceDone,
  sessionConfirmed,
  canVerify,
  headCoachRecord,
  headCoachWorked,
  hours,
  reportRows,
  submittedRecord,
} from "./model";
import type { Session } from "./model";

export function Calendar() {
  const { state, role, coachId, now, owns } = useStore();
  const [calendarParams, setCalendarParams] = useSearchParams();
  const requestedDate = calendarParams.get("date");
  const initialDate =
    requestedDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) &&
    !Number.isNaN(Date.parse(requestedDate))
      ? requestedDate
      : now.slice(0, 10);
  const assistant = role === "Assistant Coach";
  const head = role === "Head Coach";
  // Head Coaches can switch to a detailed week plan (kept in the URL).
  const weekPlan = head && calendarParams.get("view") === "week";
  const showView = (view: "month" | "week") =>
    setCalendarParams(view === "week" ? { view } : {});
  const isAssigned = (id: string) =>
    state.assignments.some(
      (a) => !a.cancelled && a.coachId === coachId && a.sessionId === id,
    );
  // Assistant Coaches only see programmes they are confirmed for; they browse
  // and apply for all other programmes from the Programmes page.
  // Head Coaches only see programmes they are in charge of; the Programmes page lists the rest.
  const activeSessions = state.sessions.filter(
    (s) =>
      !s.cancelled && (!assistant || isAssigned(s.id)) && (!head || owns(s)),
  );
  const navigate = useNavigate();
  const [viewSession, setViewSession] = useState<Session | null>(null);
  // Assistant coach asking to be taken off an upcoming day.
  const [leaving, setLeaving] = useState<Session | null>(null);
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
  const [month, setMonth] = useState(() => startOfMonth(parseISO(initialDate)));
  // Week view state for mobile: start of the week (Monday)
  const [weekStart, setWeekStart] = useState(() => {
    const today = parseISO(initialDate);
    return startOfWeek(today, { weekStartsOn: 1 });
  });
  const [selected, setSelected] = useState(() => initialDate);
  const [availabilityDate, setAvailabilityDate] = useState<string | null>(null);
  const [availabilitySessions, setAvailabilitySessions] = useState<Session[]>(
    [],
  );
  const available = (state.availability[coachId] ?? []).filter((date) =>
    activeSessions.some(
      (session) =>
        session.date === date && isAvailable(state, coachId, session),
    ),
  );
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
        return owns(s);
      }
      return true; // Admin sees all
    })
    .sort((a, b) =>
      (a.date + "T" + a.start).localeCompare(b.date + "T" + b.start),
    );
  const nextUpcomingSession = upcomingSessions[0] || null;
  const isTodaySelected = selected === todayStr;
  function choose(date: string) {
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
            ? "My confirmed sessions"
            : head
              ? "Deploy your coaching team"
              : "Programme calendar"
        }
        subtitle={
          assistant
            ? "Basketball Academy · Sessions you are deployed for. Submit availability from Programmes."
            : head
              ? "Basketball Academy · Assign available coaches and review change requests."
              : "Basketball Academy · View sessions and manage your programmes."
        }
      />
      {head && (
        <div className="tabs" role="tablist" aria-label="Calendar view">
          {(["month", "week"] as const).map((v) => (
            <Button
              key={v}
              role="tab"
              aria-selected={(v === "week") === weekPlan}
              variant={(v === "week") === weekPlan ? "primary" : "secondary"}
              onClick={() => showView(v)}
            >
              {v === "week" ? "Week plan" : "Month"}
            </Button>
          ))}
        </div>
      )}
      {weekPlan ? (
        <WeekPlan
          sessions={activeSessions}
          weekStart={weekStart}
          onPrevious={goToPrevWeek}
          onNext={goToNextWeek}
          onThisWeek={goToTodayWeek}
          onOpen={setViewSession}
        />
      ) : (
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
                    className={`week-day-button ${isSelected ? "selected" : ""} ${isToday ? "today" : ""} ${events.length ? "has-events" : ""} ${key < now.slice(0, 10) ? "past" : ""} ${assistant && requestForDate(key, "Pending") ? "change-pending" : ""}`}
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
                      className={`week-session-link ${programmeClass(s)}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setViewSession(s);
                      }}
                    >
                      {s.title}
                    </button>
                  ))}
              </div>
            )}
            <div className="week-legend">
              <ProgrammeLegend />
              {assistant && (
                <span className="legend-item">
                  <i
                    className="legend-swatch legend-change"
                    aria-hidden="true"
                  />
                  Change req.
                </span>
              )}
            </div>
            <p className="muted small week-hint">
              {assistant ? (
                <>
                  Your confirmed sessions. Browse{" "}
                  <Link to="/programmes">Programmes</Link> to submit
                  availability.
                </>
              ) : (
                "Tap a date to view sessions."
              )}
            </p>
          </section>

          {/* Desktop: Full month calendar view */}
          <section className="card calendar-card desktop-month-view">
            <MonthNavigation
              month={monthKey}
              onChange={(value) => browseDate(value + "-01")}
            />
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
                      disabled={!events.length}
                      aria-pressed={
                        assistant
                          ? available.includes(key) || hasAssignment(key)
                          : selected === key
                      }
                      className={`day ${key < now.slice(0, 10) ? "past" : ""} ${!isSameMonth(day, month) ? "outside" : ""} ${selected === key ? "selected" : ""} ${assistant && requestForDate(key, "Pending") ? "change-pending-date" : ""}`}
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
                          className={`day-event ${programmeClass(s)}`}
                          title={s.title}
                          key={s.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewSession(s);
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
              <ProgrammeLegend />
              {assistant && (
                <span>
                  <i
                    className="legend-swatch legend-change"
                    aria-hidden="true"
                  />
                  Pending change
                </span>
              )}
            </div>
            <p className="muted small">
              <br></br>
              {assistant ? (
                <>
                  Showing your confirmed sessions. Browse{" "}
                  <Link to="/programmes">Programmes</Link> to see all programmes
                  and submit availability.
                </>
              ) : (
                "Select a programme date to assign coaches."
              )}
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
                  <>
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
                    {sessions.some(
                      (s) =>
                        canAskToLeave(state, coachId, s, now) ||
                        leaveRequested(state, coachId, s),
                    ) && (
                      <div className="stack leave-actions">
                        {sessions.map((s) =>
                          canAskToLeave(state, coachId, s, now) ? (
                            <Button
                              key={s.id}
                              variant="secondary"
                              onClick={() => setLeaving(s)}
                            >
                              Can&apos;t make it · {s.title} {s.start}–{s.end}
                            </Button>
                          ) : leaveRequested(state, coachId, s) ? (
                            <small className="muted" key={s.id}>
                              {s.title}: change requested · waiting for head
                              coach
                            </small>
                          ) : null,
                        )}
                      </div>
                    )}
                  </>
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
                                startOfMonth(
                                  parseISO(nextUpcomingSession.date),
                                ),
                              );
                              setWeekStart(
                                startOfWeek(
                                  parseISO(nextUpcomingSession.date),
                                  {
                                    weekStartsOn: 1,
                                  },
                                ),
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
                                startOfMonth(
                                  parseISO(nextUpcomingSession.date),
                                ),
                              );
                              setWeekStart(
                                startOfWeek(
                                  parseISO(nextUpcomingSession.date),
                                  {
                                    weekStartsOn: 1,
                                  },
                                ),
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
                                startOfMonth(
                                  parseISO(nextUpcomingSession.date),
                                ),
                              );
                              setWeekStart(
                                startOfWeek(
                                  parseISO(nextUpcomingSession.date),
                                  {
                                    weekStartsOn: 1,
                                  },
                                ),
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
                                startOfMonth(
                                  parseISO(nextUpcomingSession.date),
                                ),
                              );
                              setWeekStart(
                                startOfWeek(
                                  parseISO(nextUpcomingSession.date),
                                  {
                                    weekStartsOn: 1,
                                  },
                                ),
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
      )}
      {head && <ChangeQueue />}
      {viewSession && (
        <Modal title="Session details" onClose={() => setViewSession(null)}>
          <SessionDetails
            session={viewSession}
            onAction={() => {
              browseDate(viewSession.date);
              setViewSession(null);
            }}
            action={
              assistant && canAskToLeave(state, coachId, viewSession, now) ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setLeaving(viewSession);
                    setViewSession(null);
                  }}
                >
                  Can&apos;t make it
                </Button>
              ) : (
                assistant &&
                !isAssigned(viewSession.id) &&
                viewSession.date >= todayStr && (
                  <Button
                    onClick={() => {
                      setAvailabilityDate(viewSession.date);
                      setAvailabilitySessions([viewSession]);
                      setViewSession(null);
                    }}
                  >
                    {isAvailable(state, coachId, viewSession)
                      ? "Update availability"
                      : "Add availability"}
                  </Button>
                )
              )
            }
          />
        </Modal>
      )}
      {leaving && (
        <CantMakeIt session={leaving} onClose={() => setLeaving(null)} />
      )}
      {viewRequest && (
        <RequestReview
          requestId={viewRequest}
          onClose={() => setViewRequest(null)}
        />
      )}
      {availabilityDate && (
        <AvailabilityDialog
          date={availabilityDate}
          sessions={availabilitySessions}
          onClose={() => setAvailabilityDate(null)}
        />
      )}
    </>
  );
}

function SessionCard({ session, role }: { session: Session; role: string }) {
  const [editingAssignments, setEditingAssignments] = useState(false);
  const { state, manages } = useStore();
  const assignment = state.assignments.find(
    (a) => a.sessionId === session.id && !a.cancelled,
  );
  const coach = assignment
    ? state.coaches.find((c) => c.id === assignment.coachId)
    : null;

  return (
    <section className={`card session-card ${programmeClass(session)}`}>
      <div className="session-card-header">
        <h3>{session.title}</h3>
        <SessionStatus session={session} />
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
      {role === "Head Coach" && manages(session) && (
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
      <ConfirmOwnAttendance session={session} />
    </section>
  );
}

function ChangeQueue() {
  const { state, manages } = useStore();
  const [review, setReview] = useState<string | null>(null);
  const pending = state.requests.filter(
    (r) =>
      r.status === "Pending" &&
      state.sessions.some(
        (s) =>
          manages(s) &&
          state.assignments.some(
            (a) => a.id === r.assignmentId && a.sessionId === s.id,
          ),
      ),
  );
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
      <ChangeRequestTimeline
        session={session}
        original={request.originalSlots ?? assignment.slots}
        requested={request.requestedSlots ?? []}
        coach={
          state.coaches.find((c) => c.id === assignment.coachId)?.name ??
          "Coach"
        }
      />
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

/** Hour picker that saves the signed-in Assistant Coach's availability. */
export function AvailabilityDialog({
  date,
  sessions,
  onClose,
}: {
  date: string;
  sessions: Session[];
  onClose: () => void;
}) {
  const { state, coachId, commit } = useStore();
  const available = (state.availability[coachId] ?? []).some(
    (d) =>
      d === date &&
      state.sessions.some(
        (s) =>
          !s.cancelled &&
          s.date === d &&
          (state.availabilitySlots?.[coachId]?.[s.id]?.length ?? 0) > 0,
      ),
  );
  return (
    <AvailabilitySlots
      date={date}
      sessions={sessions}
      value={state.availabilitySlots?.[coachId] ?? {}}
      available={available}
      onClose={onClose}
      onSave={async (choices) => {
        const saved = await commit(
          available ? "Availability updated" : "Availability submitted",
          date,
          (s) => {
            s.availabilitySlots ??= {};
            s.availabilitySlots[coachId] ??= {};
            Object.assign(s.availabilitySlots[coachId], choices);
            const any = s.sessions.some(
              (p) =>
                p.date === date &&
                (s.availabilitySlots?.[coachId]?.[p.id]?.length ?? 0) > 0,
            );
            s.availability[coachId] = [
              ...new Set([
                ...(s.availability[coachId] ?? []).filter((d) => d !== date),
                ...(any ? [date] : []),
              ]),
            ];
            const key = date.slice(0, 7);
            s.availabilitySubmissions ??= {};
            s.availabilitySubmissions[coachId] ??= {};
            if (s.availability[coachId].some((d) => d.startsWith(key)))
              s.availabilitySubmissions[coachId][key] = {
                submittedAt: new Date().toISOString(),
              };
            else delete s.availabilitySubmissions[coachId][key];
          },
        );
        if (saved) onClose();
      }}
    />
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
    Object.fromEntries(sessions.map((s) => [s.id, value[s.id] ?? []])),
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
          <SessionStatus session={s} />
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
  const { state, role, coachId, now, owns } = useStore();
  const [params, setParams] = useSearchParams();
  // An Assistant Coach confirming hours: ?assignment=<id>, optionally &start=full|partial.
  const confirming = params.get("assignment");
  const confirmStart = params.get("start");
  // Links to one date or session (e.g. from the calendar) show just those.
  const linkedDate = params.get("date"),
    linkedSession = params.get("session");
  const linked = !!linkedDate || !!linkedSession;
  const [detail, setDetail] = useState<Session | null>(null);
  // Assistant coach asking to be taken off an upcoming day.
  const [leaving, setLeaving] = useState<Session | null>(null);
  const [moreUpcoming, setMoreUpcoming] = useState(false);
  const myActiveAssignments = (session: Session) =>
    state.assignments.filter(
      (a) =>
        a.sessionId === session.id && a.coachId === coachId && !a.cancelled,
    );
  const myAssignedSlots = (session: Session) =>
    myActiveAssignments(session)
      .flatMap((a) => a.slots)
      .sort((a, b) => a.start.localeCompare(b.start));
  const assigned = (s: Session) =>
    role === "Head Coach" ? owns(s) : myActiveAssignments(s).length > 0;
  // Only the days this coach is on: done, waiting or coming up.
  const mine = state.sessions
    .filter((s) => !s.cancelled && assigned(s))
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start),
    );
  // Assistant Coach: their assignment at a session, and the hours they confirmed for it.
  const myAssignment = (s: Session) => myActiveAssignments(s)[0];
  const myHours = (s: Session) => {
    const a = myAssignment(s);
    return a ? submittedRecord(state, a, s) : undefined;
  };
  const ended = (s: Session) => s.date + "T" + s.end <= now;
  const rows = reportRows(state);
  // Where an Assistant Coach's confirmed hours stand against the Head Coach's record.
  const hoursStatus = (s: Session) => {
    const r = rows.find((x) => x.id === myAssignment(s)?.id);
    if (!r) return "";
    if (r.partialPending) return "Partial · Head Coach to confirm";
    if (r.head === undefined) return "Waiting for Head Coach";
    if (r.resolved) return "Settled by Admin";
    if (r.final) return "Matches Head Coach";
    return "Admin reviewing";
  };
  // What still needs this coach: Head Coaches, attendance to take for a
  // started session; Assistant Coaches, hours to confirm for a finished one.
  const needsMe = (s: Session) => {
    if (role === "Head Coach")
      return (
        s.date + "T" + s.start <= now &&
        !sessionConfirmed(state, s.id) &&
        !attendanceDone(state, s)
      );
    return ended(s) && !myHours(s) && canVerify(s, now, state);
  };
  const needs = mine.filter(needsMe);
  const upcoming = mine.filter((s) => !needsMe(s) && !ended(s));
  const done = mine.filter((s) => !needsMe(s) && ended(s)).reverse();
  const UPCOMING_SHOWN = 5;
  const selected = mine.filter(
    (s) =>
      (!linkedDate || s.date === linkedDate) &&
      (!linkedSession || s.id === linkedSession),
  );
  const plural = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"}`;
  // A month's sessions at a glance: the timesheet in one line.
  const monthSummary = (list: Session[]) => {
    if (role === "Head Coach") {
      const recorded = list.filter((s) => headCoachRecord(state, s.id));
      const paid = recorded.reduce(
        (sum, s) => sum + hours(headCoachWorked(state, s)),
        0,
      );
      return `${plural(list.length, "session")} · ${recorded.length} with your attendance recorded · ${paid} h attended`;
    }
    const confirmed = list.filter((s) => myHours(s));
    const paid = confirmed.reduce(
      (sum, s) => sum + hours(myHours(s)!.slots),
      0,
    );
    return `${plural(list.length, "session")} · ${confirmed.length} confirmed · ${paid} h`;
  };
  const doneMonths = [...new Set(done.map((s) => s.date.slice(0, 7)))];
  const openConfirm = (s: Session, start?: "full" | "partial") =>
    setParams({
      ...(linkedDate ? { date: linkedDate } : {}),
      ...(linkedSession ? { session: linkedSession } : {}),
      assignment: myAssignment(s)!.id,
      ...(start ? { start } : {}),
    });
  const closeConfirm = () =>
    setParams({
      ...(linkedDate ? { date: linkedDate } : {}),
      ...(linkedSession ? { session: linkedSession } : {}),
    });
  const row = (s: Session) => (
    <div className="card session-row" key={s.id}>
      <div className="date-block">
        <small>{format(parseISO(s.date), "EEE")}</small>
        <strong>{format(parseISO(s.date), "d")}</strong>
        <small>{format(parseISO(s.date), "MMM")}</small>
      </div>
      <div className="grow">
        <h3>{s.title}</h3>
        <SessionStatus session={s} />
        {needsMe(s) && (
          <Badge tone="warning">
            {role === "Head Coach" ? "Attendance to take" : "To confirm"}
          </Badge>
        )}
        {role === "Assistant Coach" && leaveRequested(state, coachId, s) && (
          <Badge>Change requested · waiting for head coach</Badge>
        )}
        <p>
          {s.start}–{s.end} · {s.venue}
        </p>
        {role === "Assistant Coach" && (
          <p className="assigned-timeslots">
            <strong>Your assigned timeslots:</strong>{" "}
            {slotText(myAssignedSlots(s))}
          </p>
        )}
        {role === "Assistant Coach" && myHours(s) && (
          <p className="assigned-timeslots">
            <strong>
              You worked {hours(myHours(s)!.slots)} h
              {myHours(s)!.partial ? " (partial)" : ""}
            </strong>{" "}
            <Badge tone={hoursStatus(s) === "Admin reviewing" ? "warning" : ""}>
              {hoursStatus(s)}
            </Badge>
          </p>
        )}
        <small>Head coach: {s.headCoachName || "Not assigned"}</small>
      </div>
      <div className="session-actions">
        {role === "Head Coach" ? (
          s.date + "T" + s.start <= now && (
            <>
              <Link
                className={`button ${needsMe(s) ? "primary" : "secondary"}`}
                to={`/attendance/${s.id}`}
              >
                Take attendance
              </Link>
              <ConfirmOwnAttendance session={s} />
            </>
          )
        ) : (
          <>
            {needsMe(s) && (
              <>
                <Button onClick={() => openConfirm(s, "full")}>
                  Worked full session
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => openConfirm(s, "partial")}
                >
                  Worked partial…
                </Button>
              </>
            )}
            {myHours(s) && canVerify(s, now, state) && (
              <Button variant="secondary" onClick={() => openConfirm(s)}>
                Change hours
              </Button>
            )}
            {canAskToLeave(state, coachId, s, now) && (
              <Button variant="secondary" onClick={() => setLeaving(s)}>
                Can&apos;t make it
              </Button>
            )}
          </>
        )}
        <Button variant="secondary" onClick={() => setDetail(s)}>
          View details
        </Button>
      </div>
    </div>
  );
  return (
    <>
      <Heading
        title="Attendance"
        subtitle={
          role === "Head Coach"
            ? "Take attendance for your programmes and record your own. Your month's total is your timesheet."
            : "Confirm the hours you worked after each session. Your month's total is your timesheet."
        }
        action={<GenerateTimesheet />}
      />
      {confirming && (
        <ConfirmHours
          key={confirming}
          assignmentId={confirming}
          start={
            confirmStart === "full" || confirmStart === "partial"
              ? confirmStart
              : undefined
          }
          onClose={closeConfirm}
        />
      )}
      {linked ? (
        <section className="stack">
          <Button variant="secondary" onClick={() => setParams({})}>
            Show all my sessions
          </Button>
          <h2>Selected sessions</h2>
          {selected.length ? (
            selected.map(row)
          ) : (
            <div className="card empty">
              You&apos;re not on any session here.
            </div>
          )}
        </section>
      ) : (
        <>
          <section className="stack" aria-labelledby="needs-you">
            <h2 id="needs-you">
              Needs you
              {needs.length > 0 && (
                <span className="attention-badge">{needs.length}</span>
              )}
            </h2>
            {needs.length ? (
              needs.map(row)
            ) : (
              <div className="card empty">
                Nothing to do. You&apos;re all caught up.
              </div>
            )}
          </section>
          <section className="stack" aria-labelledby="coming-up">
            <h2 id="coming-up">Coming up</h2>
            {upcoming.length ? (
              <>
                {(moreUpcoming
                  ? upcoming
                  : upcoming.slice(0, UPCOMING_SHOWN)
                ).map(row)}
                {upcoming.length > UPCOMING_SHOWN && (
                  <Button
                    variant="secondary"
                    onClick={() => setMoreUpcoming(!moreUpcoming)}
                  >
                    {moreUpcoming
                      ? "Show fewer"
                      : `Show all ${upcoming.length} upcoming`}
                  </Button>
                )}
              </>
            ) : (
              <div className="card empty">No sessions coming up.</div>
            )}
          </section>
          <section className="stack" aria-labelledby="done">
            <h2 id="done">Done</h2>
            {!done.length && (
              <div className="card empty">No finished sessions yet.</div>
            )}
            {doneMonths.map((month, i) => {
              const list = done.filter((s) => s.date.startsWith(month));
              return (
                <details className="done-month" key={month} open={i === 0}>
                  <summary className="card month-total">
                    <strong>
                      {format(parseISO(month + "-01"), "MMMM yyyy")}:
                    </strong>{" "}
                    {monthSummary(list)}
                  </summary>
                  <div className="stack">{list.map(row)}</div>
                </details>
              );
            })}
          </section>
        </>
      )}
      {leaving && (
        <CantMakeIt session={leaving} onClose={() => setLeaving(null)} />
      )}
      {detail && (
        <Modal title="Session details" onClose={() => setDetail(null)}>
          <SessionDetails session={detail} />
        </Modal>
      )}
    </>
  );
}
