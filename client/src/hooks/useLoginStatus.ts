import { useState, useEffect } from "react";

import { fetchLoggedIn } from "../lib/api";
import { useToast } from "../components/Toast";

const refreshDelaySeconds = 15;

export default function useLoginStatus(initiallyLoggedIn: boolean): boolean {
  const [loggedIn, setLoggedIn] = useState(initiallyLoggedIn);
  const [shownError, setShownError] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (initiallyLoggedIn) {
      function fetchInfo() {
        fetchLoggedIn()
          .then((status) => {
            setLoggedIn(status);
            if (shownError) {
              toast("Back online. Changes are saving again.", "success");
              setShownError(false);
            }
          })
          .catch(() => {
            if (!shownError) {
              setShownError(true);
              toast("Lost connection to the server. Changes will save once it's back.", "error");
            }
          });
      }

      fetchInfo();
      const id = setInterval(fetchInfo, refreshDelaySeconds * 1000);
      return () => clearInterval(id);
    }
  }, [initiallyLoggedIn, shownError, toast]);

  return loggedIn;
}
