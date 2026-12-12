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
