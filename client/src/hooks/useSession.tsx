import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, fetchLoggedIn } from "../lib/api";

export interface Credentials {
  username: string;
  password: string;
}

interface SessionContextValue {
  /** Whether this browser has an account session. False also when there's no server at all (offline mode). */
  loggedIn: boolean;
  /** Logs in, or throws an ApiError with the server's reason (e.g. a wrong password). */
  logIn: (credentials: Credentials) => Promise<void>;
  /** Creates an account and logs into it, or throws an ApiError with the server's reason (e.g. the name is taken). */
  register: (credentials: Credentials) => Promise<void>;
  /** Logs out. Never fails: if the server can't be told, its session still expires on its own. */
  logOut: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/**
 * Who is logged in, for the whole app. Renders nothing until the first check with the server is done,
 * so pages never start out in the wrong mode.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    // No answer means no server, so the app works offline
    fetchLoggedIn().then(setLoggedIn, () => setLoggedIn(false));
  }, []);

  const logIn = useCallback(async (credentials: Credentials) => {
    await api("POST", "/api/auth/login", credentials);
    setLoggedIn(true);
  }, []);

  const register = useCallback(async (credentials: Credentials) => {
    await api("POST", "/api/auth/register", credentials);
    setLoggedIn(true);
  }, []);

  const logOut = useCallback(async () => {
    await api("POST", "/api/auth/logout").catch(() => {});
    setLoggedIn(false);
  }, []);

  const value = useMemo(() => (loggedIn === null ? null : { loggedIn, logIn, register, logOut }), [loggedIn, logIn, register, logOut]);

  return value && <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export default function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}
