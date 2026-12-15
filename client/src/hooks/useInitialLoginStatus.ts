import { useState, useEffect } from "react";

import NetworkAPI from "../lib/networkAPI";

export default function useInitialLoginStatus(): boolean | null {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  function fetchInfo() {
    NetworkAPI.get<{ loggedIn: boolean }>("/api/user/loginStatus")
      .then(({ data }) => setLoggedIn(data.loggedIn))
      .catch(() => setLoggedIn(false));
  }

  useEffect(() => {
    fetchInfo();
  }, []);

  return loggedIn;
}
