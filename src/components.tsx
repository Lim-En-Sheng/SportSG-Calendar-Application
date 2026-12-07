import { confirmDiscard } from "./unsavedChanges";
import { SessionStatus } from "./SessionStatus";
import { useEffect, useId, useRef, useState, Component } from "react";
import type { ButtonHTMLAttributes, ErrorInfo, ReactNode } from "react";
import { format, parseISO } from "date-fns";
import type { Session, Slot } from "./model";
import { allProgrammeTypes } from "./model";
import { useStore } from "./store";

export interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: ReactNode; fallback?: ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Error caught by ErrorBoundary:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return <ErrorRecovery error={this.state.error} />;
    }
    return this.props.children;
  }
}

function ErrorRecovery({ error }: { error: Error | null }) {
  const [showDetails, setShowDetails] = useState(false);

  const handleReload = () => {
    window.location.reload();
  };

  const handleBackToCalendar = () => {
    window.location.href = `${import.meta.env.BASE_URL}calendar`;
  };

  return (
    <div className="error-recovery" role="alert">
      <div className="error-recovery-card">
        <div className="error-icon" aria-hidden="true">
          <svg
            width="64"
            height="64"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
        </div>
        <h2>Something went wrong</h2>
        <p className="error-message">
          An unexpected error occurred. Your data is safe.
        </p>
        {error && showDetails && (
          <details className="error-details">
            <summary>Show error details</summary>
            <pre>
              {error.message}\n{error.stack}
            </pre>
          </details>
        )}
        {error && (
          <Button
            variant="link"
            className="toggle-details"
            onClick={() => setShowDetails(!showDetails)}
          >
            {showDetails ? "Hide details" : "Show details"}
          </Button>
        )}
        <div className="error-actions">
          <Button
            variant="secondary"
            onClick={handleBackToCalendar}
            className="error-action-button"
          >
            Back to calendar
          </Button>
          <Button onClick={handleReload} className="error-action-button">
            Reload app
          </Button>
        </div>
      </div>
    </div>
  );
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "link";
}) {
  return (
    <button
      type="button"
      className={`button ${variant} ${className}`}
      {...props}
    />
  );
}
export function Heading({
  title,
  subtitle,
  action,
  level = 1,
}: {
  title: string;
  subtitle: string;
  action?: ReactNode;
  /** 2 when the heading introduces a section inside a page. */
  level?: 1 | 2;
}) {
  const Title = level === 1 ? "h1" : "h2";
  return (
    <div className="page-heading">
      <div>
        <Title>{title}</Title>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  );
}
export function Badge({
  children,
  tone = "",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function SessionInfo({ session }: { session: Session }) {
  return (
    <div className="session-info">
      <h3>{session.title}</h3>
      <SessionStatus session={session} />
      <p>
        {format(parseISO(session.date), "EEEE, d MMMM yyyy")} · {session.start}–
        {session.end} · SGT
      </p>
      <p>{session.venue}</p>
      <p>Head coach: {session.headCoachName || "Not assigned"}</p>
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current!;
    const previous = document.activeElement as HTMLElement;
    d.showModal();
    return () => {
      d.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (confirmDiscard(ref.current)) onClose();
      }}
    >
      <div className="row between">
        <h2 id={titleId}>{title}</h2>
        <Button
          variant="link"
          aria-label="Close dialog"
          onClick={() => {
            if (confirmDiscard(ref.current)) onClose();
          }}
        >
          ×
        </Button>
      </div>
      {children}
    </dialog>
  );
}
export function SlotsEditor({
  value,
  onChange,
  min,
  max,
}: {
  value: Slot[];
  onChange: (v: Slot[]) => void;
  min: string;
  max: string;
}) {
  return (
    <div className="stack">
      {value.map((slot, i) => (
        <div className="row slot-editor" key={i}>
          <label>
            Start time
            <input
              type="time"
              min={min}
              max={max}
              value={slot.start}
              onChange={(e) =>
                onChange(
                  value.map((v, n) =>
                    n === i ? { ...v, start: e.target.value } : v,
                  ),
                )
              }
              required
            />
          </label>
          <label>
            End time
            <input
              type="time"
              min={min}
              max={max}
              value={slot.end}
              onChange={(e) =>
                onChange(
                  value.map((v, n) =>
                    n === i ? { ...v, end: e.target.value } : v,
                  ),
                )
              }
              required
            />
          </label>
          <Button
            variant="secondary"
            aria-label={`Remove time slot ${i + 1}`}
            onClick={() => onChange(value.filter((_, n) => i !== n))}
          >
            Remove
          </Button>
        </div>
      ))}
      <Button
        variant="secondary"
        onClick={() => onChange([...value, { start: min, end: max }])}
      >
        Add time slot
      </Button>
      {!value.length && (
        <p className="muted">
          No hours worked. Verify this only if you did not attend.
        </p>
      )}
    </div>
  );
}

export function ProgrammeLegend() {
  return (
    <div className="programme-legend" aria-label="Programme colours">
      {allProgrammeTypes(useStore().state).map(({ type, short }) => (
        <span key={type}>
          <i className={`legend-swatch programme-${type}`} aria-hidden="true" />
          {short}
        </span>
      ))}
    </div>
  );
}
