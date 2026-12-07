import { useState } from "react";
import { Button, Modal } from "./components";
import { allProgrammeTypes, blockRuleText } from "./model";
import type { ProgrammeType, ProgrammeTypeInfo } from "./model";
import { useStore } from "./store";

/** Colour classes for programme types Admin added (built-in ones are in App.css). */
export function ProgrammeTypeStyles() {
  const { state } = useStore();
  const custom = (state.programmeTypes ?? []).filter((t) => t.colour);
  if (!custom.length) return null;
  return (
    <style>
      {custom
        .map(
          (t) =>
            `.programme-${t.type}{--programme-edge:${t.colour};--programme-fill:color-mix(in srgb, ${t.colour} 16%, white);}`,
        )
        .join("\n")}
    </style>
  );
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "type";

/** Admin: add a new programme type (Activity Name) with its block rule. */
export function AddProgrammeType({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded?: (type: ProgrammeType) => void;
}) {
  const { state, commit } = useStore();
  const [label, setLabel] = useState("");
  const [short, setShort] = useState("");
  const [length, setLength] = useState(60);
  const [rest, setRest] = useState(0);
  const [colour, setColour] = useState("#0f766e");
  const [error, setError] = useState("");
  const rule: ProgrammeTypeInfo = {
    type: "custom-preview",
    label,
    short,
    length,
    rest: length ? rest : 0,
  };
  return (
    <Modal title="Add programme type" onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const name = label.trim();
          if (!name) {
            setError("Enter the Activity Name.");
            return;
          }
          if (
            allProgrammeTypes(state).some(
              (t) => t.label.toLowerCase() === name.toLowerCase(),
            )
          ) {
            setError("That programme type already exists.");
            return;
          }
          let type = `custom-${slug(name)}` as ProgrammeType;
          for (
            let n = 2;
            allProgrammeTypes(state).some((t) => t.type === type);
            n++
          )
            type = `custom-${slug(name)}-${n}` as ProgrammeType;
          const info: ProgrammeTypeInfo = {
            type,
            label: name,
            short: short.trim() || name,
            length,
            rest: length ? rest : 0,
            colour,
          };
          if (
            !(await commit("Programme type added", name, (s) => {
              s.programmeTypes = [...(s.programmeTypes ?? []), info];
            }))
          )
            return;
          onAdded?.(type);
          onClose();
        }}
      >
        <label>
          Activity Name *
          <input
            required
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Academy Coaching - New Programme"
          />
        </label>
        <label>
          Short name for the colour legend
          <input
            value={short}
            onChange={(e) => setShort(e.target.value)}
            placeholder="New Programme"
          />
        </label>
        <div className="three-col">
          <label>
            Block length
            <select
              value={length}
              onChange={(e) => setLength(Number(e.target.value))}
            >
              <option value={60}>1 hour</option>
              <option value={90}>1.5 hours</option>
              <option value={120}>2 hours</option>
              <option value={0}>Whole session as one block</option>
            </select>
          </label>
          <label>
            Unpaid break between blocks
            <select
              value={length ? rest : 0}
              disabled={!length}
              onChange={(e) => setRest(Number(e.target.value))}
            >
              <option value={0}>No break</option>
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
            </select>
          </label>
          <label>
            Colour
            <input
              type="color"
              value={colour}
              onChange={(e) => setColour(e.target.value)}
            />
          </label>
        </div>
        <p className="small muted">
          {blockRuleText(rule.type, { programmeTypes: [rule] })}.
        </p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Add programme type</Button>
        </div>
      </form>
    </Modal>
  );
}
