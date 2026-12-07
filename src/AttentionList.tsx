import { Link } from "react-router-dom";
import { useStore } from "./store";
import { attentionTasks, type AttentionTask } from "./attentionTasks";
/** Optionally only one kind of task, e.g. a Head Coach's assignments. */
export function AttentionList({ kind }: { kind?: AttentionTask["kind"] }) {
  const { state, role, coachId, now, owns } = useStore();
  const tasks = attentionTasks(state, role, coachId, now, owns).filter(
    (t) => !kind || t.kind === kind,
  );
  if (!tasks.length) return null;
  return (
    <section
      className={`card stack attention-list ${role === "Head Coach" ? "attention-list-neutral" : ""}`}
      aria-label="Attention required"
    >
      <h2>
        Attention required{" "}
        <span className="attention-badge">{tasks.length}</span>
      </h2>
      <p className="muted">Sessions requiring action across all months.</p>
      {tasks.map((t) => (
        <div className="row between wrap" key={t.id}>
          <div>
            <strong>{t.title}</strong>
            <p>{t.date}</p>
          </div>
          <Link className="button secondary" to={t.to}>
            {t.action}
          </Link>
        </div>
      ))}
    </section>
  );
}
