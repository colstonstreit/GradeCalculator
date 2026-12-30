import { useState, useEffect, type ReactNode } from "react";
import { useLoginStatus } from "../hooks/useLoginStatus";
import { useSession } from "../context/SessionContext";
import { CredentialFields, useCredentialsForm } from "./CredentialsForm";
import { Dialog } from "./Dialog";

/** Wraps pages that save online: if the session expires, asks the user to log in again in place. */
export function SessionGuard({ children }: { children?: ReactNode }) {
  const { loggedIn: startedLoggedIn, logIn } = useSession();
  const loggedIn = useLoginStatus(startedLoggedIn);
  const [justLoggedIn, setJustLoggedIn] = useState(false);
  const { error, submit, clearError } = useCredentialsForm(logIn, "Can't reach the server right now.");

  async function handleSubmit(form: HTMLFormElement) {
    if (!(await submit(form))) return;
    setJustLoggedIn(true);
    form.reset();
  }

  useEffect(() => {
    if (loggedIn) setJustLoggedIn(false);
  }, [loggedIn]);

  return (
    <>
      {children}
      <Dialog
        open={startedLoggedIn && !loggedIn && !justLoggedIn}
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
        <CredentialFields kind="login" onEdit={clearError} />
        {error && <p className="fieldError">{error}</p>}
      </Dialog>
    </>
  );
}
