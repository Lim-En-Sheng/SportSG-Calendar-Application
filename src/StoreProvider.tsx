import { useAuth } from "./useAuth";
import { CURRENT_HEAD_COACH, isCurrentHeadCoach } from "./headCoaches";
import { Context } from "./store";
import { cloudEnabled, cloudLabel } from "./dataConfig";
import { listenShared, saveShared, cloudError } from "./cloudStore";
import { useEffect, useState, useRef } from "react";
import type { ReactNode } from "react";
import { removeLegacyDemo } from "./migrations";
import { seed, sgtNow } from "./model";
import type { Role, Session, State } from "./model";
const KEY = "coach-calendar-v1";
function preferences(): { role: Role; coachId: string } {
  try {
    const saved = JSON.parse(
      sessionStorage.getItem("coach-calendar-view") ?? "{}",
    );
    return {
      role: ["Head Coach", "Assistant Coach", "Admin"].includes(saved.role)
        ? saved.role
        : "Head Coach",
      coachId: typeof saved.coachId === "string" ? saved.coachId : "c2",
    };
  } catch {
    return { role: "Head Coach", coachId: "c2" };
  }
}
function read(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed.schema === 1 &&
        Array.isArray(parsed.sessions) &&
        Array.isArray(parsed.assignments)
      ) {
        const migrated = removeLegacyDemo(parsed);
        if (migrated !== parsed) {
          try {
            localStorage.setItem(KEY, JSON.stringify(migrated));
          } catch {
            /* Use cleaned data in memory if storage is unavailable. */
          }
        }
        return migrated;
      }
    }
  } catch {
    /* Preserve unrecognised storage; the next successful save replaces it. */
  }
  return seed();
}
export function StoreProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  return (
    <AccountStore key={cloudEnabled ? (profile?.id ?? "signed-out") : "local"}>
      {children}
    </AccountStore>
  );
}
function AccountStore({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const profileId = auth.profile?.id;
  const [state, setState] = useState(() => (cloudEnabled ? seed() : read()));
  const [connection, setConnection] = useState(
    cloudEnabled
      ? profileId
        ? "Connecting to shared data..."
        : "Sign in to connect to shared data."
      : "Local demo",
  );
  const [ready, setReady] = useState(!cloudEnabled);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const revision = useRef(0);
  useEffect(() => {
    if (!cloudEnabled) return;
    if (!profileId) return;
    return listenShared(
      (value) => {
        if (value.revision < revision.current) return;
        revision.current = value.revision;
        setState(value.state);
        setReady(true);
        setConnection(`${cloudLabel} shared demo connected`);
      },
      (error) => {
        setReady(false);
        setConnection(cloudError(error));
      },
    );
  }, [profileId]);
  const [localRole, setRole] = useState<Role>(() => preferences().role);
  const [localCoachId, setCoachId] = useState(() =>
    state.coaches.some((c) => c.id === preferences().coachId)
      ? preferences().coachId
      : state.coaches[0].id,
  );
  const [localSignedIn, setSignedIn] = useState(() => {
    try {
      return sessionStorage.getItem("coach-calendar-signed-in") === "true";
    } catch {
      return false;
    }
  });
  const role = cloudEnabled
    ? (auth.profile?.role ?? "Assistant Coach")
    : localRole;
  const coachId = cloudEnabled ? (auth.profile?.coach_id ?? "") : localCoachId;
  const signedIn = cloudEnabled ? !!auth.profile : localSignedIn;
  const userName = cloudEnabled
    ? (auth.profile?.full_name ?? "")
    : role === "Admin"
      ? "Admin"
      : role === "Head Coach"
        ? CURRENT_HEAD_COACH
        : (state.coaches.find((c) => c.id === coachId)?.name ?? "Coach");
  // Local demo: the single head coach is the lead.
  const lead = cloudEnabled
    ? role === "Head Coach" && !!auth.profile?.lead
    : role === "Head Coach";
  const owns = (session: Session) =>
    role === "Head Coach" &&
    isCurrentHeadCoach(session.headCoachName, userName);
  const manages = (session: Session) =>
    role === "Head Coach" && (lead || owns(session));
  function signIn(nextRole: Role, id = "c2") {
    if (cloudEnabled) return;
    if (!state.coaches.some((coach) => coach.id === id)) return;
    setRole(nextRole);
    setCoachId(id);
    setSignedIn(true);
    try {
      sessionStorage.setItem("coach-calendar-signed-in", "true");
    } catch {
      /* In-memory session remains available. */
    }
  }
  function signOut() {
    if (cloudEnabled) void auth.logout();
    setSignedIn(false);
    notify("");
    try {
      sessionStorage.removeItem("coach-calendar-signed-in");
    } catch {
      /* In-memory session is cleared. */
    }
  }
  const [liveNow, setLiveNow] = useState(sgtNow);
  useEffect(() => {
    try {
      sessionStorage.setItem(
        "coach-calendar-view",
        JSON.stringify({ role, coachId }),
      );
    } catch {
      /* Session preferences are optional. */
    }
  }, [role, coachId]);
  useEffect(() => {
    const timer = window.setInterval(() => setLiveNow(sgtNow()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const [notice, notify] = useState("");
  const now = liveNow;
  async function commit(
    action: string,
    detail: string,
    fn: (s: State) => void,
  ) {
    if (!ready || savingRef.current) {
      notify("Wait for the shared demo to connect or finish saving.");
      return false;
    }
    const next = structuredClone(state);
    fn(next);
    next.audit.unshift({
      at: new Date().toISOString(),
      actor:
        role === "Assistant Coach"
          ? state.coaches.find((c) => c.id === coachId)!.name
          : role,
      action,
      detail,
    });
    if (cloudEnabled) {
      savingRef.current = true;
      setSaving(true);
      try {
        const result = await saveShared(revision.current, next);
        if (result.revision >= revision.current) {
          revision.current = result.revision;
          setState(result.state);
        }
        notify(action);
        return true;
      } catch (error) {
        notify(cloudError(error));
        return false;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      setState(next);
      notify(action);
      return true;
    } catch {
      notify(
        "Could not save: browser storage is unavailable or full. Your previous saved data is unchanged.",
      );
    }
    return false;
  }
  return (
    <Context.Provider
      value={{
        state,
        role,
        signedIn,
        signIn,
        signOut,
        coachId,
        userName,
        lead,
        manages,
        owns,
        now,
        notice,
        notify,
        commit,
      }}
    >
      {cloudEnabled && (
        <div className="cloud-status" role="status">
          {signedIn && !ready && !saving && (
            <button type="button" onClick={signOut}>
              Sign out
            </button>
          )}
          {saving ? "Saving to shared demo..." : connection}{" "}
          <small>
            {signedIn
              ? "Authenticated demo account"
              : "Sign in with your assigned demo account"}
          </small>
        </div>
      )}
      <fieldset
        className="store-content"
        disabled={signedIn && (!ready || saving)}
      >
        {children}
      </fieldset>
    </Context.Provider>
  );
}
