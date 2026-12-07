import { useState } from "react";
import { format, parseISO } from "date-fns";
import { Button, Modal } from "./components";
import { MonthNavigation } from "./MonthNavigation";
import { cloudEnabled } from "./dataConfig";
import { useAuth } from "./useAuth";
import { useStore } from "./store";
import { coachTimesheetRows, headCoachTimesheetRows } from "./model";

type Cell = string | number;
const HEADER = [
  "Date",
  "Day",
  "Programme",
  "Venue",
  "Time",
  "Hours worked",
  "Paid hours",
  "Session",
  "Reason",
];
const WIDTHS = [12, 6, 45, 40, 13, 30, 10, 16, 40];
const columnLetter = (i: number) => String.fromCharCode(65 + i);

/** Whose timesheet: an Assistant Coach (by coach id) or a Head Coach (by name). */
export type TimesheetPerson = {
  name: string;
  role: "Assistant Coach" | "Head Coach";
  coachId?: string;
  sportsyncId?: string;
};

/**
 * "Generate timesheet": preview the Excel sheet, then download it.
 * Without a person it is the signed-in coach's own; Admin passes the person.
 */
export function GenerateTimesheet({
  person,
  month,
  label = "Generate timesheet",
  variant = "primary",
}: {
  person?: TimesheetPerson;
  month?: string;
  label?: string;
  variant?: "primary" | "secondary";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        {label}
      </Button>
      {open && (
        <Modal
          title={person ? `Timesheet · ${person.name}` : "Generate timesheet"}
          onClose={() => setOpen(false)}
        >
          <TimesheetPreview person={person} initialMonth={month} />
        </Modal>
      )}
    </>
  );
}

function TimesheetPreview({
  person,
  initialMonth,
}: {
  person?: TimesheetPerson;
  initialMonth?: string;
}) {
  const {
    state,
    role: myRole,
    coachId: myId,
    userName,
    now,
    owns,
    notify,
  } = useStore();
  const auth = useAuth();
  const [month, setMonth] = useState(() => initialMonth ?? now.slice(0, 7));
  const role = person?.role ?? myRole;
  const coachId = person?.coachId ?? myId;
  const name = person?.name ?? userName;
  const head = role === "Head Coach";
  const sameName = (s: { headCoachName?: string }) =>
    s.headCoachName?.trim().toLowerCase() === name.trim().toLowerCase();
  const rows = head
    ? headCoachTimesheetRows(
        state,
        state.sessions.filter(person ? sameName : owns),
        month,
        now,
      )
    : coachTimesheetRows(state, coachId, month, now);
  const total = rows.reduce((sum, r) => sum + r.paidHours, 0);
  const sportsyncId = person
    ? (person.sportsyncId ?? (head ? "—" : coachId))
    : cloudEnabled
      ? (auth.profile?.sportsync_id ?? "")
      : head
        ? "—"
        : coachId;
  const period = format(parseISO(month + "-01"), "MMMM yyyy");
  const pending = rows.filter(
    (r) => r.session === "Not verified" || r.session === "Not confirmed",
  ).length;

  // Exactly what goes into the workbook, so the preview matches the file.
  const sheet: Cell[][] = [
    ["Timesheet"],
    ["Name", name],
    ["SportSync ID", sportsyncId],
    ["Role", role],
    ["Period", period],
    [],
    HEADER,
    ...rows.map((r) => [
      format(parseISO(r.date), "d MMM yyyy"),
      format(parseISO(r.date), "EEE"),
      r.programme,
      r.venue,
      r.time,
      r.worked,
      r.paidHours,
      r.session,
      r.reason,
    ]),
    [],
    ["Total paid hours", "", "", "", "", "", total],
  ];
  const width = HEADER.length;
  const filename = `timesheet-${month}-${name.replace(/[^\w]+/g, "-")}`;

  async function download() {
    try {
      const { default: writeExcel } =
        await import("write-excel-file/universal");
      const data = sheet.map((row) =>
        Array.from({ length: width }, (_, i) =>
          row[i] === undefined || row[i] === "" ? null : { value: row[i] },
        ),
      );
      const blob = await writeExcel(data, {
        sheet: "Timesheet",
        columns: WIDTHS.map((w) => ({ width: w })),
      }).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${filename}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
      notify("Timesheet downloaded.");
    } catch (error) {
      console.error("Timesheet export failed", error);
      notify("Could not create the Excel file. Please try again.");
    }
  }

  return (
    <div className="stack">
      <MonthNavigation month={month} onChange={setMonth} picker />
      <p className="small muted">
        Preview of {filename}.xlsx · {rows.length}{" "}
        {rows.length === 1 ? "session" : "sessions"} · {total} paid hours.
        {pending > 0 &&
          ` ${pending} ${pending === 1 ? "session is" : "sessions are"} not ${head ? "confirmed" : "verified"} yet and count as 0 hours.`}
      </p>
      <div className="table-scroll sheet-preview" aria-label="Excel preview">
        <table>
          <thead>
            <tr>
              <th />
              {HEADER.map((_, i) => (
                <th key={i}>{columnLetter(i)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.map((row, r) => (
              <tr
                key={r}
                className={
                  r === 0
                    ? "sheet-title"
                    : r === 6 || r === sheet.length - 1
                      ? "sheet-strong"
                      : ""
                }
              >
                <th>{r + 1}</th>
                {Array.from({ length: width }, (_, i) => (
                  <td key={i}>{row[i] ?? ""}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p className="empty">
          No {head ? "sessions in charge of" : "completed sessions"} in {period}
          .
        </p>
      )}
      <div className="row wrap" style={{ justifyContent: "flex-end" }}>
        <Button onClick={() => void download()}>Download Excel</Button>
      </div>
    </div>
  );
}
