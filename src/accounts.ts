import { useEffect, useState } from "react";
import { cloudEnabled } from "./dataConfig";
import { supabase } from "./supabase";

/** Admin-only account service (list, create, update coach logins). */
export type Account = {
  id: string;
  full_name: string;
  sportsync_id: string;
  role: string;
  active: boolean;
};
export async function accountRequest(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke(
    "coach-calendar-accounts",
    { body },
  );
  if (error) {
    let message =
      "Account service unavailable. Deploy coach-calendar-accounts and run its SQL setup first.";
    if (error.context instanceof Response) {
      try {
        const response = await error.context.json();
        if (typeof response.error === "string") message = response.error;
      } catch {
        /* Use setup message for an unavailable endpoint. */
      }
    }
    throw new Error(message);
  }
  return data;
}

/** Admin: the login accounts, loaded from the account service (cloud only). */
export function useAccounts(enabled: boolean) {
  const load = enabled && cloudEnabled;
  const [accounts, setAccounts] = useState<Account[]>([]),
    [loading, setLoading] = useState(load),
    [error, setError] = useState("");
  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const data = await accountRequest({ action: "list" });
      setAccounts(data.accounts);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load accounts");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (!load) return;
    let active = true;
    void accountRequest({ action: "list" })
      .then((data) => {
        if (active) setAccounts(data.accounts);
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Could not load accounts");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load]);
  return { enabled: load, accounts, loading, error, refresh };
}
