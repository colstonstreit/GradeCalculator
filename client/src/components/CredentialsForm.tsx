import { useState } from "react";
import { serverMessageOr } from "../lib/api";
import type { Credentials } from "../context/SessionContext";

/**
 * The username and password fields shared by the login page, the register page and the "session expired"
 * dialog. "register" adds a confirmation field and the server's rules for new accounts (validation.ts).
 */
export function CredentialFields({
  kind,
  fieldClassName,
  onEdit,
}: {
  kind: "login" | "register";
  fieldClassName?: string;
  onEdit?: () => void;
}) {
  const register = kind === "register";
  return (
    <>
      <label className={fieldClassName}>
        Username
        <input
          className="input"
          required
          name="username"
          type="text"
          autoComplete="username"
          onChange={onEdit}
          {...(register && {
            minLength: 3,
            maxLength: 30,
            pattern: "[A-Za-z0-9._\\-]+",
            title: "3 to 30 letters, numbers, dots, dashes or underscores",
          })}
        />
      </label>
      <label className={fieldClassName}>
        Password
        <input
          className="input"
          required
          name="password"
          type="password"
          autoComplete={register ? "new-password" : "current-password"}
          onChange={onEdit}
          {...(register && { minLength: 8, maxLength: 200, title: "At least 8 characters" })}
        />
      </label>
      {register && (
        <label className={fieldClassName}>
          Confirm password
          <input className="input" required name="confirmPassword" type="password" autoComplete="new-password" onChange={onEdit} />
        </label>
      )}
    </>
  );
}

/**
 * Submitting a form of CredentialFields: checks the confirmation (if there is one), calls `send`, and turns
 * a failure into a message to show. `unreachable` is shown when the server gave no reason (e.g. it's down).
 * `submit` resolves with whether `send` succeeded.
 */
export function useCredentialsForm(send: (credentials: Credentials) => Promise<void>, unreachable: string) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(form: HTMLFormElement): Promise<boolean> {
    const data = new FormData(form);
    const field = (name: string) => {
      const value = data.get(name);
      return typeof value === "string" ? value : "";
    };
    const credentials = { username: field("username"), password: field("password") };
    if (data.has("confirmPassword") && field("confirmPassword") !== credentials.password) {
      setError("The passwords don't match.");
      return false;
    }

    setBusy(true);
    setError("");
    try {
      await send(credentials);
      return true;
    } catch (err) {
      setError(serverMessageOr(err, unreachable));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { error, busy, submit, clearError: () => setError("") };
}
