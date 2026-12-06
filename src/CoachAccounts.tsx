import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { cloudEnabled } from "./dataConfig";
import { Button, Modal } from "./components";
import { useUnsavedChanges } from "./unsavedChanges";
type Account = {
  id: string;
  full_name: string;
  sportsync_id: string;
  role: string;
  active: boolean;
};
async function accountRequest(body: Record<string, unknown>) {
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
export function CoachAccounts() {
  const [accounts, setAccounts] = useState<Account[]>([]),
    [loading, setLoading] = useState(cloudEnabled),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Account | null | undefined>(undefined);
  const [query, setQuery] = useState("");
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
    if (!cloudEnabled) return;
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
  }, []);
  if (!cloudEnabled)
    return (
      <section className="card">
        <h2>Coach account settings</h2>
        <p>Account management requires the Supabase-connected version.</p>
      </section>
    );
  return (
    <section className="card stack">
      <div className="actions wrap">
        <h2 className="grow">Coach account settings</h2>
        <Button
          disabled={loading || !!error}
          onClick={() => {
            setNotice("");
            setEditing(null);
          }}
        >
          Add coach
        </Button>
      </div>
      <p className="muted">
        Manage coach names, SportSync IDs, roles and account access. Existing
        records stay linked.
      </p>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="error">
          {error}{" "}
          <Button variant="secondary" onClick={() => void refresh()}>
            Retry
          </Button>
        </p>
      )}
      <label>
        Find account
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name or SportSync ID"
        />
      </label>
      {loading ? (
        <p role="status">Loading accounts...</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>SportSync ID</th>
                <th>Role</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {accounts
                .filter((a) =>
                  (a.full_name + " " + a.sportsync_id)
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .map((a) => (
                  <tr key={a.id}>
                    <td>{a.full_name}</td>
                    <td>{a.sportsync_id}</td>
                    <td>{a.role}</td>
                    <td>{a.active ? "Active" : "Inactive"}</td>
                    <td>
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setNotice("");
                          setEditing(a);
                        }}
                      >
                        Edit coach
                        <span className="sr-only"> for {a.full_name}</span>
                      </Button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      {editing !== undefined && (
        <AccountEditor
          account={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            setNotice(
              editing
                ? "Coach updated. Changes apply when the coach refreshes or signs in again."
                : "Coach account created. The coach can now sign in.",
            );
            void refresh();
          }}
        />
      )}
    </section>
  );
}
function AccountEditor({
  account,
  onClose,
  onSaved,
}: {
  account: Account | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(account?.full_name ?? ""),
    [login, setLogin] = useState(account?.sportsync_id ?? ""),
    [role, setRole] = useState(account?.role ?? "Assistant Coach"),
    [active, setActive] = useState(account?.active ?? true),
    [password, setPassword] = useState("SportSG"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const unsaved = useUnsavedChanges(
    account
      ? login !== account.sportsync_id ||
          name !== account.full_name ||
          role !== account.role ||
          active !== account.active
      : !!name ||
          !!login ||
          role !== "Assistant Coach" ||
          password !== "SportSG",
  );
  const close = () => {
    if (!busy && unsaved.discard()) onClose();
  };
  return (
    <Modal title={account ? "Edit coach" : "Add coach account"} onClose={close}>
      <form
        className="stack"
        ref={unsaved.ref}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            await accountRequest(
              account
                ? {
                    action: "update",
                    id: account.id,
                    sportsync_id: login,
                    full_name: name,
                    role,
                    active,
                  }
                : {
                    action: "create",
                    full_name: name,
                    sportsync_id: login,
                    role,
                    password,
                  },
            );
            unsaved.saved();
            onSaved();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Unable to save");
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className="stack">
          <label>
            Full name
            <input
              required
              maxLength={160}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Role
            <select
              value={role}
              disabled={account?.role === "Admin"}
              onChange={(e) => setRole(e.target.value)}
            >
              {account?.role === "Admin" ? (
                <option>Admin</option>
              ) : (
                <>
                  <option>Assistant Coach</option>
                  <option>Head Coach</option>
                </>
              )}
            </select>
          </label>
          {account && (
            <>
              <label>
                Account status
                <select
                  value={active ? "active" : "inactive"}
                  disabled={account.role === "Admin"}
                  onChange={(e) => setActive(e.target.value === "active")}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
              <p className="small muted">
                The password stays unchanged. Inactive accounts cannot access
                shared data. Existing programme assignments remain; review them
                separately when changing roles or deactivating a coach.
              </p>
            </>
          )}
          <label>
            SportSync ID
            <input
              required
              maxLength={160}
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              autoComplete="off"
            />
          </label>
          {!account && (
            <>
              <label>
                Initial password
                <input
                  type="password"
                  required
                  minLength={6}
                  maxLength={128}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <p className="small muted">
                SportSG is prefilled for demo testing.
              </p>
            </>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="actions">
            <Button variant="secondary" type="button" onClick={close}>
              Cancel
            </Button>
            <Button type="submit">
              {busy ? "Saving..." : account ? "Save changes" : "Create account"}
            </Button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
