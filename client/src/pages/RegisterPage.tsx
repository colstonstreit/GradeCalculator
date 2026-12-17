import { useState, type SubmitEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import NetworkAPI, { type NetworkError } from "../lib/networkAPI";
import styles from "./Auth.module.css";

interface RegisterFormElements extends HTMLFormElement {
  username: HTMLInputElement;
  password: HTMLInputElement;
  confirmPassword: HTMLInputElement;
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const { username, password, confirmPassword } = e.currentTarget as RegisterFormElements;
    if (password.value !== confirmPassword.value) {
      setError("The passwords don't match.");
      return;
    }
    setBusy(true);
    setError("");
    NetworkAPI.post("/api/auth/register", {
      username: username.value,
      password: password.value,
    })
      .then(() => {
        navigate("/courses");
        navigate(0);
      })
      .catch(({ status, error }: NetworkError) => {
        setBusy(false);
        if (status >= 500 || status < 0) {
          setError("Can't reach the server right now. You can keep working offline in the meantime.");
        } else {
          setError(typeof error === "string" && error ? error : "Couldn't create the account.");
        }
      });
  }

  return (
    <main className={styles.page}>
      <form className={`card ${styles.card}`} method="POST" action="/api/auth/register" onSubmit={handleSubmit}>
        <h1>Create an account</h1>
        <p className={styles.sub}>Save your courses online and open them anywhere.</p>

        <label className={styles.field}>
          Username
          <input
            className="input"
            required
            name="username"
            type="text"
            autoComplete="username"
            minLength={3}
            maxLength={30}
            pattern="[A-Za-z0-9._\-]+"
            title="3 to 30 letters, numbers, dots, dashes or underscores"
          />
        </label>
        <label className={styles.field}>
          Password
          <input
            className="input"
            required
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={200}
            title="At least 8 characters"
          />
        </label>
        <label className={styles.field}>
          Confirm password
          <input
            className="input"
            required
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            onChange={() => setError("")}
          />
        </label>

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
