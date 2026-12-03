import { useLayoutEffect, useRef } from "react";
type Entry = { dirty: boolean; node: HTMLElement | null };
const entries = new Set<Entry>();
export const hasUnsavedChanges = () => [...entries].some((e) => e.dirty);
export function confirmDiscard(scope?: HTMLElement | null) {
  const affected = [...entries].filter(
    (e) => e.dirty && (!scope || (!!e.node && scope.contains(e.node))),
  );
  if (!affected.length) return true;
  if (!window.confirm("You have unsaved changes. Leave without saving?"))
    return false;
  affected.forEach((e) => {
    e.dirty = false;
  });
  return true;
}
export function useUnsavedChanges(dirty: boolean) {
  const entry = useRef<Entry>({ dirty: false, node: null });
  useLayoutEffect(() => {
    entry.current.dirty = dirty;
  }, [dirty]);
  useLayoutEffect(() => {
    const item = entry.current;
    entries.add(item);
    return () => {
      entries.delete(item);
    };
  }, []);
  return {
    ref: (node: HTMLElement | null) => {
      entry.current.node = node;
    },
    saved: () => {
      entry.current.dirty = false;
    },
    discard: () => confirmDiscard(entry.current.node),
  };
}
