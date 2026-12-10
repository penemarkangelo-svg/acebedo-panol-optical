import { useEffect } from "react";

const REFRESH_INTERVAL_MS = 30_000;

export default function useAppointmentAutoRefresh(refresh) {
  useEffect(() => {
    function refreshWhenVisible() {
      if (!document.hidden) refresh();
    }

    const timer = window.setInterval(refreshWhenVisible, REFRESH_INTERVAL_MS);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refresh]);
}
