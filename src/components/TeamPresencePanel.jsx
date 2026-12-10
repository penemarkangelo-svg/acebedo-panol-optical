import { useEffect, useState } from "react";
import { Circle, RefreshCw, Wifi, WifiOff } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../lib/supabaseClient";

const roleLabels = {
  admin: "System Admin",
  super_admin: "Super Admin",
  clinic_staff: "Clinic Staff",
  optometrist: "Optometrist",
};
const lastSeenFormat = new Intl.DateTimeFormat("en-PH", {
  month: "short", day: "numeric", year: "numeric",
  hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila",
});

export default function TeamPresencePanel() {
  const { user } = useAuth();
  const userId = user?.id;
  const [snapshot, setSnapshot] = useState(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    if (!userId) return undefined;
    const controller = new AbortController();
    let pending = false;

    async function refreshPresence() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      try {
        if (!navigator.onLine) throw new Error("Offline");
        const { data, error } = await supabase.rpc("get_team_presence").abortSignal(controller.signal);
        if (error || !Array.isArray(data)) throw error || new Error("Invalid presence response");
        if (!controller.signal.aborted) setSnapshot({ userId, data, checkedAt: Date.now() });
      } catch (error) {
        if (!controller.signal.aborted) setSnapshot({
          userId, error: true, notEnabled: ["PGRST202", "42883"].includes(error?.code),
        });
      } finally {
        pending = false;
      }
    }

    function refreshWhenVisible() {
      if (document.visibilityState === "visible") refreshPresence();
    }

    refreshPresence();
    const timer = window.setInterval(refreshPresence, 30_000);
    window.addEventListener("online", refreshPresence);
    window.addEventListener("offline", refreshPresence);
    window.addEventListener("focus", refreshPresence);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("online", refreshPresence);
      window.removeEventListener("offline", refreshPresence);
      window.removeEventListener("focus", refreshPresence);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [userId, refreshVersion]);

  const current = snapshot?.userId === userId ? snapshot : null;
  const rows = current?.data;
  const onlineCount = rows?.filter((member) => member.is_online).length;

  return (
    <section className="apo-dashboard-panel apo-staff-info-panel">
      <div className="apo-panel-heading">
        <div><h2>Team activity</h2><p>Team accounts connected to the workspace</p></div>
        <button className="apo-team-presence-refresh" type="button" aria-label="Refresh team online status"
          onClick={() => setRefreshVersion((version) => version + 1)}><RefreshCw size={16} aria-hidden="true" /></button>
      </div>
      {!current ? <p className="apo-staff-note" role="status">Checking team connections…</p>
        : current.error ? <div className="apo-team-presence-message" role="status">
          <WifiOff size={18} aria-hidden="true" /><span>{current.notEnabled
            ? "Team online status has not been enabled yet."
            : "Online status is unavailable. Use Refresh to try again."}</span>
        </div>
          : <>
            <p className="apo-team-presence-count"><strong>{onlineCount}</strong> online
              <small>Checked {lastSeenFormat.format(new Date(current.checkedAt))}</small>
            </p>
            {rows.length === 0 ? <p className="apo-staff-note">No team accounts to display.</p> : (
              <ul className="apo-team-presence-list">
                {rows.map((member) => <li key={member.user_id}>
                  <div><strong>{member.display_name}</strong><small>{roleLabels[member.team_role] || "Team member"}</small></div>
                  <div className="apo-team-presence-state">
                    <span className={`apo-team-presence-status${member.is_online ? " is-online" : ""}`}>
                      {member.is_online ? <Wifi size={13} aria-hidden="true" /> : <Circle size={12} aria-hidden="true" />}
                      {member.is_online ? "Online" : "Offline"}
                    </span>
                    <small>{member.last_seen_at ? `Last seen ${lastSeenFormat.format(new Date(member.last_seen_at))}` : "No connection recorded yet"}</small>
                  </div>
                </li>)}
              </ul>
            )}
            <p className="apo-staff-note">Online means connected within the last 90 seconds. Refreshes every 30 seconds.</p>
          </>}
    </section>
  );
}
