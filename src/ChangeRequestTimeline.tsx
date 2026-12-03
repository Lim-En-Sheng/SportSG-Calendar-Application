import { Fragment } from "react";
import type { Session, Slot } from "./model";
import { blocks, hours, sameSlots, slotText } from "./model";
export function ChangeRequestTimeline({
  session,
  original,
  requested,
  coach,
}: {
  session: Session;
  original: Slot[];
  requested: Slot[];
  coach: string;
}) {
  const timeline = blocks(session);
  const within = (slots: Slot[], block: Slot) =>
    slots
      .filter((s) => s.start < block.end && s.end > block.start)
      .map((s) => ({
        start: s.start < block.start ? block.start : s.start,
        end: s.end > block.end ? block.end : s.end,
      }));
  return (
    <section
      aria-label="Change request timeline comparison"
      className="assignment-comparison"
    >
      <p>
        <strong>{coach}</strong> · Singapore time
      </p>
      <div className="assignment-comparison-heading">
        <span />
        <h4>
          Original timeline<small>{hours(original)} hours</small>
        </h4>
        <h4>
          Requested timeline<small>{hours(requested)} hours</small>
        </h4>
      </div>
      {timeline.map((block, index) => {
        const before = within(original, block),
          after = within(requested, block);
        const changed = !sameSlots(before, after);
        return (
          <Fragment key={block.start}>
            <div className="assignment-comparison-row">
              <div className="assignment-comparison-time">
                <time>{block.start}</time>
                <time>{block.end}</time>
              </div>
              {[
                { label: "Original", slots: before, tone: "removed" },
                { label: "Requested", slots: after, tone: "added" },
              ].map((side) => (
                <section
                  key={side.label}
                  className="assignment-comparison-block"
                  aria-label={side.label + " " + block.start}
                >
                  <h5>
                    {side.label}
                    <span>
                      {side.slots.length
                        ? changed
                          ? "Changed"
                          : "Unchanged"
                        : "Not assigned"}
                    </span>
                  </h5>
                  {side.slots.length ? (
                    <div
                      className={
                        "assignment-preview-coach " +
                        (changed ? side.tone : "unchanged")
                      }
                    >
                      <strong>{coach}</strong>
                      <span>{slotText(side.slots)}</span>
                    </div>
                  ) : (
                    <p className="small muted">
                      No coaching time in this block.
                    </p>
                  )}
                </section>
              ))}
            </div>
            {index < timeline.length - 1 && (
              <div className="assignment-comparison-break">15-minute break</div>
            )}
          </Fragment>
        );
      })}
      {!requested.length && (
        <p className="notice warning">
          This request removes all assigned timeslots for this coach.
        </p>
      )}
    </section>
  );
}
