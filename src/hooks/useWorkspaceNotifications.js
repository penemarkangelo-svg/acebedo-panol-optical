import { useCallback, useEffect, useState } from "react";
import { formatAppointmentDate, formatAppointmentTime, getAppointmentReference } from "../appointments/appointmentUtils";
import { indexCurrentPrescriptionUploads } from "../lib/orderPrescriptionUploads";
import { supabase } from "../lib/supabaseClient";
import { VERIFIED_PAYMENT_STEP } from "../pages/admin/orderPrescriptionReview";

const STAFF_ORDER_TITLES = {
  confirmed: "Order ready to process",
  processing: "Order being prepared",
  ready_for_pickup: "Order ready for pickup",
  out_for_delivery: "Order out for delivery",
  manual_review: "Order on hold for review",
};
const EMPTY = [];
const manilaDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
});

async function loadStaffOrders() {
  const { data, error } = await supabase.from("orders").select("id, order_status, created_at")
    .in("order_status", Object.keys(STAFF_ORDER_TITLES))
    .or(`order_status.eq.manual_review,step_statuses->>2.eq.${VERIFIED_PAYMENT_STEP}`)
    .order("created_at", { ascending: false }).limit(101);
  if (error) throw error;
  return {
    more: data.length > 100,
    entries: data.slice(0, 100).map((order) => ({
      key: `order:${order.id}:${order.order_status}`, category: "Orders",
      title: STAFF_ORDER_TITLES[order.order_status], detail: `#APO-${order.id}`,
      timestamp: Date.parse(order.created_at) || 0, to: `/staff/orders/${order.id}`, action: "Open order",
    })),
  };
}

async function loadStaffAppointments(today) {
  const { data, error } = await supabase.from("appointments")
    .select("id, appointment_date, appointment_time, status")
    .or(`and(status.eq.pending,appointment_date.gte.${today}),and(status.eq.confirmed,appointment_date.eq.${today})`)
    .order("appointment_date").order("appointment_time").limit(101);
  if (error) throw error;
  return {
    more: data.length > 100,
    entries: data.slice(0, 100).map((visit) => appointmentEntry(visit, "staff")),
  };
}

function appointmentEntry(visit, workspace) {
  const reference = getAppointmentReference(visit);
  const date = formatAppointmentDate(visit.appointment_date, { weekday: "short", month: "short", year: undefined });
  const time = formatAppointmentTime(visit.appointment_time);
  return {
    key: `visit:${visit.id}:${visit.status}:${visit.appointment_date}:${visit.appointment_time}`,
    category: "Appointments",
    title: visit.status === "pending" ? "Appointment awaiting confirmation" : "Appointment today",
    detail: `${reference} · ${date}${time ? ` at ${time}` : ""}`,
    timestamp: Date.parse(`${visit.appointment_date}T${visit.appointment_time?.slice(0, 5) || "00:00"}:00+08:00`) || 0,
    to: workspace === "staff" ? `/staff/appointments?appointment=${visit.id}` : "/optometrist/appointments",
    action: workspace === "staff" ? "Open appointment" : "View appointments",
  };
}

async function loadOptometristAppointments(today) {
  const entries = [];
  const pageSize = 25;
  for (let offset = 0; offset < 100; offset += pageSize) {
    const { data, error } = await supabase.rpc("optometrist_visit_list", { p_offset: offset });
    if (error) throw error;
    for (const visit of data.slice(0, pageSize)) {
      if (visit.appointment_date === today && visit.status === "confirmed") {
        entries.push(appointmentEntry(visit, "optometrist"));
      }
    }
    if (data.length <= pageSize || data.at(-1).appointment_date < today) return { entries, more: false };
  }
  return { entries, more: true };
}

async function loadOptometristPrescriptions() {
  const { data, error } = await supabase.from("order_prescription_uploads")
    .select("id, order_id, status, uploaded_at").order("id", { ascending: false }).limit(501);
  if (error) throw error;
  const uploads = Array.from(indexCurrentPrescriptionUploads(data.slice(0, 500)).values());
  return {
    more: data.length > 500,
    entries: uploads.filter((upload) => upload.status === "pending_review").map((upload) => ({
      key: `prescription:${upload.id}`, category: "Prescriptions", title: "Prescription ready for review",
      detail: `Order #APO-${upload.order_id}`, timestamp: Date.parse(upload.uploaded_at) || 0,
      to: `/optometrist/prescriptions?upload=${upload.id}`, action: "Review prescription",
    })),
  };
}

const SOURCES = {
  staff: { Orders: loadStaffOrders, Appointments: loadStaffAppointments },
  optometrist: { Prescriptions: loadOptometristPrescriptions, Appointments: loadOptometristAppointments },
};

function readSeen(storageKey) {
  try {
    const seen = JSON.parse(window.localStorage.getItem(storageKey));
    return Array.isArray(seen) ? seen.filter((key) => typeof key === "string") : EMPTY;
  } catch {
    return EMPTY;
  }
}

export default function useWorkspaceNotifications(workspace, userId) {
  const storageKey = `apo-workspace-seen-v1:${workspace}:${userId}`;
  const [seen, setSeen] = useState(() => ({ storageKey, keys: readSeen(storageKey) }));
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((current) => current + 1), []);

  useEffect(() => {
    if (!workspace || !userId) return;
    const sources = Object.entries(SOURCES[workspace]);
    let active = true;
    let inFlight = false;
    async function load() {
      if (inFlight || document.hidden) return;
      inFlight = true;
      const today = manilaDate.format(new Date());
      const responses = await Promise.allSettled(sources.map(([, loader]) => loader(today)));
      inFlight = false;
      if (!active) return;
      const entries = responses.flatMap((response) => response.value?.entries || []);
      setResult({
        storageKey, revision,
        entries: entries.sort((a, b) => b.timestamp - a.timestamp),
        failed: sources.filter((_, index) => responses[index].status === "rejected").map(([category]) => category),
        more: sources.filter((_, index) => responses[index].value?.more).map(([category]) => category),
      });
    }
    load();
    const timer = window.setInterval(load, 30_000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [storageKey, workspace, userId, revision]);

  const current = result?.storageKey === storageKey ? result : null;
  const seenKeys = seen.storageKey === storageKey ? seen.keys : readSeen(storageKey);
  const entries = (current?.entries || EMPTY).map((entry) => ({ ...entry, unread: !seenKeys.includes(entry.key) }));

  function markRead(keys) {
    const next = Array.from(new Set([...seenKeys, ...keys])).slice(-1000);
    setSeen({ storageKey, keys: next });
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The open workspace can still track read items for this session.
    }
  }

  return {
    entries, unreadCount: entries.filter((entry) => entry.unread).length,
    categories: Object.keys(SOURCES[workspace] || {}),
    failed: current?.failed || EMPTY, more: current?.more || EMPTY,
    loading: current?.revision !== revision, refresh, markRead,
  };
}
