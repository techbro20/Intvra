import { useEffect, useState } from "react";
import { AuthState, getAuthState, getCachedAuthState, onAuthChanged, refreshAuth } from "@/lib/cloud";

const FOCUS_REFRESH_MS = 15_000;
let lastFocusRefresh = 0;

/** Live account state shared across windows; refreshed from the server on mount and when the window regains focus. */
export function useAuth() {
  const [state, setState] = useState<AuthState | null>(getCachedAuthState());

  useEffect(() => {
    const unsubscribe = onAuthChanged(setState);
    getAuthState(true)
      .then(setState)
      .catch(() =>
        setState({
          status: "signed_out",
          user: null,
          apiBase: "",
          loginPending: false,
          error: "Can't reach Ai.Intvra right now.",
        })
      );

    // Picks up purchases made in the browser as soon as the user comes back.
    const onFocus = () => {
      if (getCachedAuthState()?.status !== "signed_in") return;
      if (Date.now() - lastFocusRefresh < FOCUS_REFRESH_MS) return;
      lastFocusRefresh = Date.now();
      void refreshAuth().catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    return () => {
      unsubscribe();
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  return state;
}
