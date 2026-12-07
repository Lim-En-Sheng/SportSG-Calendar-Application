import { useEffect, useState } from "react";
import { accountRequest, type Account } from "./accounts";
import { cloudEnabled } from "./dataConfig";
import { HEAD_COACH_NAMES } from "./headCoaches";
import type { State } from "./model";

/**
 * Head coach names to choose from (Admin): the active Head Coach accounts, falling back to
 * names already on programmes when the account list is unavailable.
 */
export function useHeadCoachNames(state: Pick<State, "sessions">): string[] {
  const [accounts, setAccounts] = useState<string[]>(
    cloudEnabled ? [] : [...HEAD_COACH_NAMES],
  );
  useEffect(() => {
    if (!cloudEnabled) return;
    let active = true;
    accountRequest({ action: "list" })
      .then((data: { accounts: Account[] }) => {
        if (active)
          setAccounts(
            data.accounts
              .filter((a) => a.role === "Head Coach" && a.active)
              .map((a) => a.full_name),
          );
      })
      .catch(() => {
        /* Fall back to names already on programmes. */
      });
    return () => {
      active = false;
    };
  }, []);
  return [
    ...new Set(
      (accounts.length
        ? accounts
        : state.sessions.map((s) => s.headCoachName ?? "")
      )
        .map((n) => n.trim())
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b));
}
