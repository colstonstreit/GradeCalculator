import { useState, type SubmitEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import NetworkAPI, { type NetworkError } from "../lib/networkAPI";
import styles from "./Auth.module.css";

interface LoginFormElements extends HTMLFormElement {
  username: HTMLInputElement;
  password: HTMLInputElement;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const { username, password } = e.currentTarget as LoginFormElements;
    setBusy(true);
    setError("");
    NetworkAPI.post("/api/auth/login", {
      username: username.value,
      password: password.value,
    })
      .then(() => {
        navigate("/courses");
        navigate(0);
      })
      .catch(({ status }: NetworkError) => {
        setBusy(false);
        setError(
          status === 400
            ? "That username and password don't match."
            : "Can't reach the server right now. You can keep working offline in the meantime."
        );
      });
  }

  return (
    <main className={styles.page}>
      <form className={`card ${styles.card}`} method="POST" action="/api/auth/login" onSubmit={handleSubmit}>
        <h1>Log in</h1>
        <p className={styles.sub}>Your courses sync to your account.</p>

        <label className={styles.field}>
          Username
          <input className="input" required name="username" type="text" autoComplete="username" />
        </label>
        <label className={styles.field}>
          Password
          <input className="input" required name="password" type="password" autoComplete="current-password" />
        </label>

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
