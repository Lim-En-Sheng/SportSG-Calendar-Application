import { useEffect, useState, useRef } from "react";
import type { ReactNode } from "react";
import { supabase } from "./supabase";
import { cloudEnabled } from "./dataConfig";
import { AuthContext } from "./useAuth";
import type { AuthProfile } from "./useAuth";
export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<AuthProfile | null>(null),
    [loading, setLoading] = useState(cloudEnabled),
    [error, setError] = useState("");
  const generation = useRef(0);
  const loadedId = useRef<string | null>(null);
  useEffect(() => {
    if (!cloudEnabled) return;
    let mounted = true;
    const refresh = async (id?: string) => {
      const current = ++generation.current;
      if (loadedId.current !== id) {
        setLoading(true);
        setProfile(null);
      }
      if (!id) loadedId.current = null;
      setError("");
      try {
        if (id) {
          const { data, error } = await supabase
            .from("coach_calendar_profiles")
            .select("id,full_name,sportsync_id,coach_id,role,active")
            .eq("id", id)
            .single();
          if (error || !data?.active)
            throw new Error(
              "Your account has no active Coach Calendar profile. Contact the administrator.",
            );
          if (mounted && current === generation.current) {
            loadedId.current = id;
            setProfile(data as AuthProfile);
          }
        }
      } catch (e) {
        if (mounted && current === generation.current) {
          loadedId.current = null;
          setProfile(null);
          setError(
            e instanceof Error ? e.message : "Unable to load your profile.",
          );
        }
      } finally {
        if (mounted && current === generation.current) setLoading(false);
      }
    };
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "TOKEN_REFRESHED") return;
      setTimeout(() => {
        if (mounted) void refresh(session?.user.id);
      }, 0);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) {
        setError("Could not restore your session. Please sign in again.");
        setLoading(false);
      } else void refresh(data.session?.user.id);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);
  async function login(identifier: string, password: string) {
    setError("");
    const { data, error } = await supabase.functions.invoke(
      "coach-calendar-login",
      { body: { identifier: identifier.trim(), password } },
    );
    if (error) {
      const status =
        error.context instanceof Response ? error.context.status : undefined;
      if (status === 429)
        throw new Error(
          "Sign-in is temporarily unavailable or too many attempts were made. Wait 15 minutes before retrying. If it persists, contact the administrator.",
        );
      if (status === 403)
        throw new Error(
          "Sign-in is not allowed from this website address. Contact the administrator.",
        );
      if (status === 404 || (status && status >= 500))
        throw new Error(
          "The sign-in service is unavailable. Contact the administrator to check the Supabase login function.",
        );
      if (!status)
        throw new Error(
          "Could not reach the sign-in service. Check your connection and try again.",
        );
    }
    if (error || !data?.access_token || !data?.refresh_token)
      throw new Error(
        "Unable to sign in. Check your name/SportSync ID and password. If names are duplicated, use your ID.",
      );
    setLoading(true);
    const result = await supabase.auth.setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
    });
    if (result.error) {
      setLoading(false);
      throw new Error("Could not start your session. Please try again.");
    }
  }
  async function logout() {
    ++generation.current;
    setProfile(null);
    setError("");
    await supabase.auth.signOut({ scope: "local" });
  }
  return (
    <AuthContext.Provider value={{ profile, loading, error, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
