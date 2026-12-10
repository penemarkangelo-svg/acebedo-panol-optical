import { useEffect } from "react";
import { supabase } from "../lib/supabaseClient";

export default function useTeamPresence(userId) {
  useEffect(() => {
    if (!userId) return undefined;
    const controller = new AbortController();
    let pending = false;

    async function recordConnection() {
      if (pending || controller.signal.aborted || !navigator.onLine) return;
      pending = true;
      try {
        await supabase.rpc("record_team_presence").abortSignal(controller.signal);
      } catch {
        // Connection tracking can retry without interrupting the staff member's task.
      } finally {
        pending = false;
      }
    }

    function recordVisibleConnection() {
      if (document.visibilityState === "visible") recordConnection();
    }

    recordConnection();
    const timer = window.setInterval(recordConnection, 30_000);
    window.addEventListener("online", recordConnection);
    window.addEventListener("focus", recordConnection);
    document.addEventListener("visibilitychange", recordVisibleConnection);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("online", recordConnection);
      window.removeEventListener("focus", recordConnection);
      document.removeEventListener("visibilitychange", recordVisibleConnection);
    };
  }, [userId]);
}
