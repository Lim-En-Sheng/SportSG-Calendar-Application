import { useAuth } from "./useAuth";
import { CURRENT_HEAD_COACH } from "./headCoaches";
import { cloudEnabled } from "./dataConfig";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "./store";
import { Button } from "./components";
import demoAccounts from "../supabase/login-accounts.json";

export function Login() {
  const { state, signIn } = useStore();
  const [account, setAccount] = useState("");
  const navigate = useNavigate();
  const auth = useAuth();
  const [password, setPassword] = useState(cloudEnabled ? "SportSG" : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (cloudEnabled && auth.profile) navigate("/calendar", { replace: true });
  }, [auth.profile, navigate]);
  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <h1 id="login-title">Welcome Log in</h1>
        <p className="login-subtitle">Sign in to Coach Calendar</p>
        <div className="login-divider" />
        <form
          className="login-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!account || busy) return;
            if (cloudEnabled) {
              setBusy(true);
              setError("");
              try {
                await auth.login(account, password);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Unable to sign in");
              } finally {
                setBusy(false);
              }
              return;
            }
            if (account === "head") signIn("Head Coach");
            else if (account === "admin") signIn("Admin");
            else if (state.coaches.some((coach) => coach.id === account))
              signIn("Assistant Coach", account);
            else return;
            navigate("/calendar", { replace: true });
          }}
        >
          <label htmlFor="login-account">
            {cloudEnabled ? "SportSync ID" : "Full name / Coach ID"}
          </label>
          {cloudEnabled ? (
            <>
              <input
                id="login-account"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                autoComplete="username"
                list="demo-login-accounts"
                aria-describedby="account-help"
                required
                placeholder="Enter your SportSync ID or select an account"
              />
              <datalist id="demo-login-accounts">
                {demoAccounts.map((coach) => (
                  <option key={coach.sportsync_id} value={coach.sportsync_id}>
                    {coach.full_name} (
                    {coach.role === "Head Coach"
                      ? "HC"
                      : coach.role === "Assistant Coach"
                        ? "AC"
                        : "Admin"}
                    )
                  </option>
                ))}
              </datalist>
            </>
          ) : (
            <select
              id="login-account"
              value={account}
              onChange={(event) => setAccount(event.target.value)}
              required
              aria-describedby="account-help"
            >
              <option value="" disabled>
                Select a demo account
              </option>
              <option value="head">{CURRENT_HEAD_COACH} (HC)</option>
              {state.coaches.map((coach) => (
                <option key={coach.id} value={coach.id}>
                  {coach.name} (AC)
                </option>
              ))}
              <option value="admin">Admin</option>
            </select>
          )}
          <p id="account-help" className="login-field-help">
            {cloudEnabled
              ? "Your SportSync ID, or the ID your administrator gave you."
              : "HC: Head Coach · AC: Assistant Coach"}
          </p>
          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            type="password"
            disabled={!cloudEnabled}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required={cloudEnabled}
            placeholder={
              cloudEnabled
                ? "Enter your password"
                : "Not required in local test mode"
            }
            aria-describedby="password-help"
          />
          <p id="password-help" className="login-field-help">
            {cloudEnabled
              ? "Accounts start with the password SportSG. This is not your SportSync password."
              : "Offline development mode."}
          </p>
          {(error || auth.error) && (
            <p role="alert" className="error">
              {error || auth.error}
            </p>
          )}
          <Button
            type="submit"
            disabled={!account || busy || (cloudEnabled && !password)}
          >
            Log in
          </Button>
        </form>
        <p className="login-note">
          {cloudEnabled
            ? "Trouble signing in? Contact your administrator."
            : "Demo accounts only. Your data is saved in this browser."}
        </p>
      </section>
    </main>
  );
}
