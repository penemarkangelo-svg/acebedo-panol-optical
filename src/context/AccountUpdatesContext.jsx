import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "./AuthContext";

const AccountUpdatesContext = createContext(null);
const refreshInterval = 30_000;
const dayMs = 86_400_000;
const manilaDay = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Asia/Manila" });
const sections = {
  orders: {
    columns: ["id", "order_status", "step_statuses", "created_at", "updated_at"],
    signature: (row) => JSON.stringify([row.order_status?.toLowerCase()]),
  },
  appointments: {
    columns: ["id", "status", "appointment_date", "appointment_time", "created_at", "updated_at"],
    signature: (row) => JSON.stringify([row.status, row.appointment_date, row.appointment_time]),
  },
};

function snapshot(section, rows) {
  return Object.fromEntries(rows.map((row) => [row.id, sections[section].signature(row)]));
}

function indexRecords(rows) {
  return Object.fromEntries(rows.map((row) => [row.id, row]));
}

export function AccountUpdatesProvider({ children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const userId = user?.id;
  const storageKey = userId && `acebedo-account-updates:${userId}`;
  const enabled = Boolean(userId) && !/^\/(?:admin|super-admin|staff|optometrist|vision-screening|login|register|accept-invite)(?:\/|$)/.test(pathname);
  const memory = useRef(new Map());
  const acknowledgementVersion = useRef(0);
  const [account, setAccount] = useState(null);
  const [refreshRequest, setRefreshRequest] = useState(0);
  const [seenState, setSeenState] = useState(null);

  const readSeen = useCallback(() => {
    try {
      return JSON.parse(window.localStorage.getItem(storageKey)) || memory.current.get(storageKey) || {};
    } catch {
      return memory.current.get(storageKey) || {};
    }
  }, [storageKey]);

  const saveSeen = useCallback((seen) => {
    memory.current.set(storageKey, seen);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(seen));
    } catch {
      // Keep the current session usable when browser storage is unavailable.
    }
    setSeenState({ userId, seen });
  }, [storageKey, userId]);

  const recordSeen = useCallback((updates) => {
    if (!userId) return;
    const seen = readSeen();
    for (const [section, viewed] of Object.entries(updates)) {
      seen[section] = { ...seen[section], ...viewed };
    }
    saveSeen(seen);
  }, [readSeen, saveSeen, userId]);

  const acknowledge = useCallback((section, rows) => {
    if (!userId) return;
    acknowledgementVersion.current += 1;
    recordSeen({ [section]: snapshot(section, rows) });
    setAccount((previous) => {
      if (previous?.userId !== userId) return previous;
      const current = { ...previous.current[section] };
      for (const row of rows) {
        const fields = sections[section].columns.filter((column) => Object.hasOwn(row, column));
        current[row.id] = { ...current[row.id], ...Object.fromEntries(fields.map((column) => [column, row[column]])) };
      }
      return { ...previous, current: { ...previous.current, [section]: current } };
    });
  }, [recordSeen, userId]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let loading = false;

    const refresh = async () => {
      if (loading || document.visibilityState === "hidden") return;
      loading = true;
      const version = acknowledgementVersion.current;
      const results = await Promise.allSettled(Object.entries(sections).map(async ([section, { columns }]) => {
        const { data, error } = await supabase.from(section).select(columns.join(", ")).eq("user_id", userId).order("id", { ascending: false });
        return error ? null : [section, indexRecords(data || [])];
      }));
      loading = false;
      if (!active || version !== acknowledgementVersion.current) return;

      const current = Object.fromEntries(results.flatMap((result) => (
        result.status === "fulfilled" && result.value ? [result.value] : []
      )));
      const seen = readSeen();
      const baseline = { ...seen };
      for (const section of Object.keys(current)) {
        baseline[section] ??= snapshot(section, Object.values(current[section]));
      }
      if (Object.keys(baseline).length !== Object.keys(seen).length) saveSeen(baseline);
      else setSeenState({ userId, seen });
      const checkedAt = Date.now();
      setAccount((previous) => ({
        userId,
        checkedAt,
        refreshRequest,
        failedSections: Object.keys(sections).filter((section) => !Object.hasOwn(current, section)),
        current: { ...(previous?.userId === userId ? previous.current : null), ...current },
      }));
    };

    const syncSeen = (event) => {
      if (event.key !== storageKey) return;
      setSeenState({ userId, seen: readSeen() });
      refresh();
    };

    refresh();
    const timer = window.setInterval(refresh, refreshInterval);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", syncSeen);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", syncSeen);
    };
  }, [enabled, readSeen, saveSeen, storageKey, userId, refreshRequest]);

  const current = userId && account?.userId === userId ? account.current : null;
  const seen = userId && seenState?.userId === userId ? seenState.seen : null;
  const today = current ? manilaDay.format(account.checkedAt) : null;
  const tomorrow = current ? manilaDay.format(account.checkedAt + dayMs) : null;
  const reminders = Object.values(current?.appointments || {})
    .filter((row) => row.status === "confirmed" && row.appointment_date === tomorrow)
    .map((row) => ({ ...row, section: "appointments", readKey: `reminder-${row.id}`, reminder: true,
      timestamp: Date.parse(`${today}T00:00:00+08:00`) }));
  const latestUpdates = Object.keys(sections).flatMap((section) => (
    Object.values(current?.[section] || {}).map((row) => ({ ...row, section, readKey: row.id,
      timestamp: Date.parse(row.updated_at || row.created_at) || 0 }))
  ));
  const unreadCounts = { orders: 0, appointments: 0 };
  const notifications = [...latestUpdates, ...reminders].map((entry) => {
    const { section, readKey } = entry;
    const signature = sections[section].signature(entry);
    const unread = Boolean(seen?.[section] && seen[section][readKey] !== signature);
    if (unread) unreadCounts[section] += 1;
    return { ...entry, signature, unread };
  }).sort((a, b) => b.timestamp - a.timestamp || b.id - a.id);

  function markRead({ section, readKey, signature }) {
    recordSeen({ [section]: { [readKey]: signature } });
  }

  function markAllRead() {
    if (!current) return;
    const viewed = {};
    for (const { section, readKey, signature } of notifications) (viewed[section] ??= {})[readKey] = signature;
    recordSeen(viewed);
  }

  return (
    <AccountUpdatesContext.Provider value={{ ...unreadCounts, acknowledge, notifications, markRead, markAllRead,
      loading: enabled && (!current || account.refreshRequest !== refreshRequest),
      failedSections: current ? account.failedSections : [],
      retryNotifications: () => setRefreshRequest((count) => count + 1),
    }}>
      {children}
    </AccountUpdatesContext.Provider>
  );
}

export const useAccountUpdates = () => useContext(AccountUpdatesContext);
