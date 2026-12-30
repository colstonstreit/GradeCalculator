import { type SubmitEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useSession } from "../context/SessionContext";
import { CredentialFields, useCredentialsForm } from "../components/CredentialsForm";
import styles from "./Auth.module.css";

export function RegisterPage() {
  const navigate = useNavigate();
  const { register } = useSession();
  const { error, busy, submit, clearError } = useCredentialsForm(async (credentials) => {
    await register(credentials);
    void navigate("/courses");
  }, "Can't reach the server right now. You can keep working offline in the meantime.");

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    void submit(e.currentTarget);
  }

  return (
    <main className={styles.page}>
      <form className={`card ${styles.card}`} method="POST" action="/api/auth/register" onSubmit={handleSubmit}>
        <h1>Create an account</h1>
        <p className={styles.sub}>Save your courses online and open them anywhere.</p>

        <CredentialFields kind="register" fieldClassName={styles.field} onEdit={clearError} />

        {error && (
          <p className={`fieldError ${styles.error}`} role="alert">
            {error}
          </p>
        )}

        <button type="submit" className={`btn btnPrimary ${styles.submit}`} disabled={busy}>
          {busy ? "Creating account…" : "Create account"}
        </button>

        <p className={styles.alt}>
          Already have an account? <Link to="/login">Log in</Link>.
        </p>
      </form>
    </main>
  );
}
