import { createContext, useContext } from "react";
import type { Role, Session, State } from "./model";
type Store = {
  state: State;
  role: Role;
  signedIn: boolean;
  signIn: (r: Role, id?: string) => void;
  signOut: () => void;
  coachId: string;
  userName: string;
  /** Lead head coach: manages every programme, not only their own. */
  lead: boolean;
  /** Whether the signed-in Head Coach may assign and take attendance for a session. */
  manages: (session: Session) => boolean;
  /** Whether the signed-in Head Coach is the programme's own head coach (in charge). */
  owns: (session: Session) => boolean;

  now: string;
  notice: string;
  notify: (s: string) => void;
  commit: (
    action: string,
    detail: string,
    fn: (s: State) => void,
  ) => Promise<boolean>;
};
export const Context = createContext<Store | null>(null);
export function useStore() {
  const store = useContext(Context);
  if (!store) throw new Error("StoreProvider missing");
  return store;
}
