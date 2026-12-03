import { addMonths, format, parseISO } from "date-fns";
import { Button } from "./components";
export function MonthNavigation({
  month,
  onChange,
  currentMonth,
  picker = false,
  label = "Month navigation",
}: {
  month: string;
  onChange: (month: string) => void;
  currentMonth?: string;
  picker?: boolean;
  label?: string;
}) {
  const date = parseISO(month + "-01");
  return (
    <div className="month-navigation" role="group" aria-label={label}>
      <div className="month-navigation-controls">
        <Button
          variant="secondary"
          aria-label="Previous month"
          onClick={() => onChange(format(addMonths(date, -1), "yyyy-MM"))}
        >
          {"\u2039"}
        </Button>
        {picker ? (
          <label className="month-navigation-picker">
            <span className="sr-only">Month</span>
            <input
              type="month"
              value={month}
              onChange={(e) => {
                if (e.target.value) onChange(e.target.value);
              }}
            />
          </label>
        ) : (
          <h2 aria-live="polite">{format(date, "MMMM yyyy")}</h2>
        )}
        <Button
          variant="secondary"
          aria-label="Next month"
          onClick={() => onChange(format(addMonths(date, 1), "yyyy-MM"))}
        >
          {"\u203a"}
        </Button>
      </div>
      {currentMonth && (
        <Button variant="secondary" onClick={() => onChange(currentMonth)}>
          Current month
        </Button>
      )}
    </div>
  );
}
