import { useState, useEffect } from "react";

import { fetchLoggedIn } from "../lib/api";

/** Whether the user is logged in when the app opens: null while checking, false if there's no server. */
export default function useInitialLoginStatus(): boolean | null {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    fetchLoggedIn().then(setLoggedIn, () => setLoggedIn(false));
  }, []);

  return loggedIn;
}
