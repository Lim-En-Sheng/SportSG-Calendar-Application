import { useEffect } from "react";
import { useBlocker } from "react-router-dom";
import { hasUnsavedChanges, confirmDiscard } from "./unsavedChanges";
export function UnsavedNavigation() {
  const blocker = useBlocker(() => hasUnsavedChanges());
  useEffect(() => {
    if (blocker.state === "blocked") {
      if (confirmDiscard()) blocker.proceed();
      else blocker.reset();
    }
  }, [blocker]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges()) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  return null;
}
