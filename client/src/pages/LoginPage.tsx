import { type SubmitEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useSession } from "../context/SessionContext";
import { CredentialFields, useCredentialsForm } from "../components/CredentialsForm";
import styles from "./Auth.module.css";

export function LoginPage() {
  const navigate = useNavigate();
  const { logIn } = useSession();
  const { error, busy, submit, clearError } = useCredentialsForm(async (credentials) => {
    await logIn(credentials);
    void navigate("/courses");
  }, "Can't reach the server right now. You can keep working offline in the meantime.");

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    void submit(e.currentTarget);
  }

  return (
    <main className={styles.page}>
      <form className={`card ${styles.card}`} method="POST" action="/api/auth/login" onSubmit={handleSubmit}>
        <h1>Log in</h1>
        <p className={styles.sub}>Your courses sync to your account.</p>

        <CredentialFields kind="login" fieldClassName={styles.field} onEdit={clearError} />

        {error && (
          <p className={`fieldError ${styles.error}`} role="alert">
            {error}
          </p>
        )}

        <button type="submit" className={`btn btnPrimary ${styles.submit}`} disabled={busy}>
          {busy ? "Logging in…" : "Log in"}
        </button>

        <p className={styles.alt}>
          New here? <Link to="/register">Create an account</Link> or <Link to="/courses">use it offline</Link>.
        </p>
      </form>
    </main>
  );
}
