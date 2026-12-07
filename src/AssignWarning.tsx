import type { ReactNode } from "react";
import { Button, Modal } from "./components";

/** Asks the head coach to confirm assigning a coach who hasn't said they are
 * available, or who reports to another head coach. Nothing is blocked. */
export function AssignWarning({
  coachName,
  reasons,
  onCancel,
  children,
}: {
  coachName: string;
  reasons: string[];
  onCancel: () => void;
  /** The confirm buttons. */
  children: ReactNode;
}) {
  return (
    <Modal title={`Assign ${coachName}?`} onClose={onCancel}>
      <div className="stack">
        <ul className="notice warning assign-warning">
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <div className="actions">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          {children}
        </div>
      </div>
    </Modal>
  );
}
