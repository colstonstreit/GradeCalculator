import { useState, useEffect, type FormEvent, type ReactNode } from "react";
import useLoginStatus from "../hooks/useLoginStatus";

import NetworkAPI, { type NetworkError } from "../lib/networkAPI";

interface LoginFormElements extends HTMLFormElement {
  username: HTMLInputElement;
  password: HTMLInputElement;
}

interface AuthenticatedPageProps {
  children?: ReactNode;
  initiallyLoggedIn: boolean;
  logout?: boolean;
}

export default function AuthenticatedPage({ children, initiallyLoggedIn }: AuthenticatedPageProps) {
  const loggedIn = useLoginStatus(initiallyLoggedIn);
  const [justLoggedIn, setJustLoggedIn] = useState(false);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { username, password } = e.currentTarget as LoginFormElements;
    NetworkAPI.post("/api/auth/login", {
      username: username.value,
      password: password.value,
    })
      .then(() => setJustLoggedIn(true))
      .catch(({ error }: NetworkError) => {
        alert("Error occurred while attempting to log in: " + error);
      });
  }

  useEffect(() => {
    if (loggedIn) setJustLoggedIn(false);
  }, [loggedIn]);

  return (
    <>
      {children}
      {initiallyLoggedIn && !loggedIn && !justLoggedIn && (
        <div className="darkOverlay">
          <div className="loginPrompt">
            <h2 style={{ textAlign: "center", marginBottom: "0.5em" }}>Please login again.</h2>
            <form method="POST" action="/api/auth/login" onSubmit={handleSubmit}>
              <div className="formEntry">
                <label htmlFor="usernameInput">Username: </label>
                <input required name="username" type="text" id="usernameInput" />
              </div>

              <div className="formEntry">
                <label htmlFor="passwordInput">Password: </label>
                <input required name="password" type="password" id="passwordInput" />
              </div>

              <button type="submit">Login</button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
