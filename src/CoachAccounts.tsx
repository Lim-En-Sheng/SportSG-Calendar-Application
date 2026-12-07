import { useState } from "react";
import { accountRequest, type Account } from "./accounts";
import { Button, Modal } from "./components";
import { useUnsavedChanges } from "./unsavedChanges";
export function AccountEditor({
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
