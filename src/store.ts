import { createContext, useContext } from "react";
import type { Role, State } from "./model";
type Store = {
  state: State;
  role: Role;
  signedIn: boolean;
  signIn: (r: Role, id?: string) => void;
  signOut: () => void;
  coachId: string;
  userName: string;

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
