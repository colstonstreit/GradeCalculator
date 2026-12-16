import { useState, useEffect, type ReactNode } from "react";
import useLoginStatus from "../hooks/useLoginStatus";
import NetworkAPI, { type NetworkError } from "../lib/networkAPI";
import Dialog from "./Dialog";

interface AuthenticatedPageProps {
  children?: ReactNode;
  initiallyLoggedIn: boolean;
}

/** Wraps pages that save online: if the session expires, asks the user to log in again in place. */
export default function AuthenticatedPage({ children, initiallyLoggedIn }: AuthenticatedPageProps) {
  const loggedIn = useLoginStatus(initiallyLoggedIn);
  const [justLoggedIn, setJustLoggedIn] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  function handleSubmit() {
    setError("");
    NetworkAPI.post("/api/auth/login", { username, password })
      .then(() => {
        setJustLoggedIn(true);
        setPassword("");
      })
      .catch(({ status }: NetworkError) =>
        setError(status === 400 ? "That username and password don't match." : "Can't reach the server right now.")
      );
  }

  useEffect(() => {
    if (loggedIn) setJustLoggedIn(false);
  }, [loggedIn]);

  return (
    <>
      {children}
      <Dialog
        open={initiallyLoggedIn && !loggedIn && !justLoggedIn}
        title="Please log in again"
        onClose={() => {}}
        dismissable={false}
        onSubmit={handleSubmit}
        actions={
          <button type="submit" className="btn btnPrimary">
            Log in
          </button>
        }
      >
        <p>Your session expired. Log in to keep saving changes to your account.</p>
        <label>
          Username
          <input className="input" required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label>
          Password
          <input
            className="input"
            required
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="fieldError">{error}</p>}
      </Dialog>
    </>
  );
}
