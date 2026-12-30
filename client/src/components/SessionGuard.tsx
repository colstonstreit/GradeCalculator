import type { ReactNode } from "react";
import { useSession } from "../context/SessionContext";
import { CredentialFields, useCredentialsForm } from "./CredentialsForm";
import { Dialog } from "./Dialog";

/** Wraps pages that save online: if the session expires, asks the user to log in again in place. */
export function SessionGuard({ children }: { children?: ReactNode }) {
  const { expired, logIn } = useSession();
  const { error, submit, clearError } = useCredentialsForm(logIn, "Can't reach the server right now.");

  async function handleSubmit(form: HTMLFormElement) {
    if (await submit(form)) form.reset();
  }

  return (
    <>
      {children}
      <Dialog
        open={expired}
        title="Please log in again"
        onClose={() => {}}
        dismissable={false}
        onSubmit={(form) => void handleSubmit(form)}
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
