import { createContext, useContext } from "react";
import type { Role } from "./model";
export type AuthProfile = {
  id: string;
  full_name: string;
  sportsync_id: string;
  coach_id: string | null;
  role: Role;
  active: boolean;
  /** Lead head coach: manages every programme. */
  lead?: boolean;
};
export type AuthValue = {
  profile: AuthProfile | null;
  loading: boolean;
  error: string;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};
export const AuthContext = createContext<AuthValue | null>(null);
export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("AuthProvider missing");
  return auth;
}
