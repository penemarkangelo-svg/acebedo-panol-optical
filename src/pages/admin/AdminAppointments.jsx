import StatusIcon from "../../components/StatusIcon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  Loader2,
  Phone,
  RotateCw,
  Search,
  UserRound,
  X,
} from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { APPOINTMENT_SERVICES, getBookedAppointmentService } from "../../appointments/appointmentServices";
import { formatAppointmentDate, formatAppointmentTime, getAppointmentReference, toLocalDateKey } from "../../appointments/appointmentUtils";
import "../../styles/AdminAppointments.css";
import AppointmentAvailability from "../../components/AppointmentAvailability";
import AppointmentConsultationPayment from "./AppointmentConsultationPayment";
import useAppointmentAutoRefresh from "../../hooks/useAppointmentAutoRefresh";

const STATUS_OPTIONS = [
  ["pending", "Pending"],
  ["confirmed", "Confirmed"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
  ["no_show", "No-show"],
];
const APPOINTMENT_FIELDS = "id, user_id, customer_name, email, contact_number, appointment_date, appointment_time, status, notes, created_at, appointment_slot:appointment_slots!appointments_appointment_slot_id_fkey(id, slot_date, start_time, end_time, capacity, booked_count, status)";

const humanize = (status = "pending") => status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

function appointmentDateTime(appointment) {
  return new Date(`${appointment.appointment_date}T${appointment.appointment_time}`);
}

function isActive(status) {
  return status === "pending" || status === "confirmed";
}

function isSlotOpen(slot, now = new Date()) {
  return slot.status === "available"
    && Number(slot.booked_count) < Number(slot.capacity)
    && new Date(`${slot.slot_date}T${slot.start_time}`).getTime() > now.getTime();
}

function AppointmentCheckout({ appointmentId, checkout, loadError, onCheckoutStarted }) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setStarting(true);
    setError("");
    try {
      const { data, error: startError } = await supabase.rpc("staff_visit_checkout", {
        p_appointment_id: appointmentId, p_start: true,
      });
      if (startError) throw startError;
      onCheckoutStarted(data);
    } catch {
      setError("In-clinic checkout could not be started. Try again.");
    } finally {
      setStarting(false);
    }
  }

  const order = checkout?.order;
  const orderLabel = order?.status === "manual_review" ? "Payment under review"
    : order?.status === "cancelled" ? (order.paid ? "Closed · Paid" : "Closed")
      : order?.paid ? "Paid" : order?.payment_window_expired ? "Payment window expired" : "Awaiting payment";
  return (
    <section className="apo-appointment-detail-section">
      <div className="apo-appointment-detail-heading"><h3>In-clinic checkout</h3></div>
      {error && <p role="alert">{error}</p>}
      {loadError && <p role="alert">{loadError.code === "22023" ? loadError.message : "In-clinic checkout could not be loaded."}</p>}
      {!checkout && !loadError && <p role="status">Checking in-clinic checkout.</p>}
      {order && <p>Order #APO-{order.id} · {orderLabel}</p>}
      {checkout?.open && <p role="status">Checkout started. The customer can order from their account today.</p>}
      {checkout && !checkout.open && (!order || (order.status === "cancelled" && !order.paid)) && (
        <div className="apo-appointment-status-actions">
          <button type="button" disabled={starting} onClick={start}>{starting ? "Starting…" : "Start in-clinic checkout"}</button>
        </div>
      )}
    </section>
  );
}

function AppointmentVisitActions({ appointment, initialService }) {
  const { id, appointment_date: date, appointment_time: time, status } = appointment;
  const [openedAt] = useState(() => Date.now());
  const [selectedService, setSelectedService] = useState(initialService);
  const [bookedServiceResult, setBookedServiceResult] = useState(null);
  const [paymentResult, setPaymentResult] = useState(null);
  const [checkoutResult, setCheckoutResult] = useState(null);
  const canRecord = ["confirmed", "completed"].includes(status)
    && Date.parse(`${date}T${time}+08:00`) <= openedAt;
  const canStartCheckout = status === "completed";

  useEffect(() => {
    let active = true;
    async function loadVisitActions() {
      const result = await getBookedAppointmentService(id);
      if (!active) return;
      setBookedServiceResult(result);
      if (result.error) return;

      if (result.service !== "eyewear") {
        supabase.rpc("get_consultation_payment_records", { p_appointment_id: id })
          .maybeSingle().then(({ data, error }) => {
            if (active) setPaymentResult({ data, error });
          });
      }
      if (canStartCheckout && result.service !== "consultation") {
        supabase.rpc("staff_visit_checkout", { p_appointment_id: id }).then(({ data, error }) => {
          if (active) setCheckoutResult({ data, error });
        });
      }
    }
    loadVisitActions();
    return () => { active = false; };
  }, [id, canStartCheckout]);

  if (!bookedServiceResult) return <p role="status">Loading appointment type.</p>;
  if (bookedServiceResult.error) return <p role="alert">Appointment type could not be loaded. Reopen the appointment to try again.</p>;

  const bookedService = bookedServiceResult.service;
  const payment = paymentResult?.data;
  const checkout = checkoutResult?.data;
  const recordedService = payment ? "consultation" : checkout?.open || checkout?.order ? "eyewear" : "";
  const service = bookedService || selectedService || recordedService;

  return (
    <>
      {bookedService && (
        <section className="apo-appointment-detail-section">
          <div className="apo-appointment-detail-heading"><h3>Booked service</h3></div>
          <p>{APPOINTMENT_SERVICES[bookedService]}</p>
        </section>
      )}
      {!bookedService && (canRecord || canStartCheckout) && (
        <fieldset className="apo-appointment-visit-service">
          <legend>Service chosen at the visit</legend>
          {Object.entries(APPOINTMENT_SERVICES).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="visit-service" value={value} checked={service === value} onChange={() => setSelectedService(value)} />
              {label}
            </label>
          ))}
        </fieldset>
      )}
      {service === "consultation" && (canRecord || payment || !paymentResult) && (
        <AppointmentConsultationPayment appointmentId={id} canRecord={canRecord}
          payment={payment} loading={!paymentResult} loadError={paymentResult?.error}
          onPaymentRecorded={(data) => setPaymentResult({ data, error: null })} />
      )}
      {service === "eyewear" && (canRecord || canStartCheckout) && (canStartCheckout ? (
        <AppointmentCheckout appointmentId={id} checkout={checkout} loadError={checkoutResult?.error}
          onCheckoutStarted={(data) => setCheckoutResult({ data, error: null })} />
      ) : (
        <section className="apo-appointment-detail-section">
          <div className="apo-appointment-detail-heading"><h3>In-clinic checkout</h3></div>
          <p>Mark the appointment Completed to start checkout.</p>
        </section>
      ))}
    </>
  );
}

function AppointmentDetails({ appointment, initialService, onClose, onStatusSaved }) {
  const [nextStatus, setNextStatus] = useState(appointment.status);
  const [saving, setSaving] = useState(false);
  const closed = !isActive(appointment.status);
  const visitHasStarted = appointmentDateTime(appointment).getTime() <= Date.now();
  const slot = appointment.appointment_slot;
  const availableStatusOptions = STATUS_OPTIONS.filter(([value]) => (
    value === appointment.status
    || value === "cancelled"
    || (visitHasStarted && ["completed", "no_show"].includes(value))
    || (appointment.status === "pending" && value === "confirmed")
  ));

  const saveStatus = async () => {
    if (nextStatus === appointment.status || closed) return;
    setSaving(true);
    const { data, error } = await supabase
      .from("appointments")
      .update({ status: nextStatus })
      .eq("id", appointment.id)
      .select("id, status")
      .maybeSingle();

    if (error) {
      console.error("Could not update appointment status:", error);
      toast.error("Could not update this appointment. Check your active staff access and try again.");
      setSaving(false);
      return;
    }
    if (!data) {
      toast.error("This appointment was not updated. Refresh the list and try again.");
      setSaving(false);
      return;
    }

    toast.success("Appointment status updated.");
    await onStatusSaved(appointment.id, data.status);
    setSaving(false);
    onClose();
  };

  return (
    <div className="apo-appointment-overlay" role="presentation">
      <button className="apo-appointment-backdrop" type="button" aria-label="Close appointment details" onClick={onClose} />
      <aside className="apo-appointment-drawer" role="dialog" aria-modal="true" aria-labelledby="apo-appointment-detail-title">
        <header className="apo-appointment-drawer-header">
          <div>
            <p className="apo-appointment-eyebrow">Appointment details</p>
            <h2 id="apo-appointment-detail-title">{getAppointmentReference(appointment)}</h2>
            <p>Booked {appointment.created_at ? new Date(appointment.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" }) : "—"}</p>
            <span className={`apo-appointment-status is-${appointment.status}`}><StatusIcon status={appointment.status} />{humanize(appointment.status)}</span>
          </div>
          <button className="apo-appointment-close" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>

        <div className="apo-appointment-drawer-content">
          <section className="apo-appointment-detail-section">
            <div className="apo-appointment-detail-heading"><UserRound size={16} /><h3>Patient</h3></div>
            <dl className="apo-appointment-detail-grid">
              <div><dt>Name</dt><dd>{appointment.customer_name || "Not provided"}</dd></div>
              <div><dt>Email</dt><dd>{appointment.email || "Not provided"}</dd></div>
              <div><dt>Phone</dt><dd>{appointment.contact_number || "Not provided"}</dd></div>
            </dl>
          </section>

          <section className="apo-appointment-detail-section">
            <div className="apo-appointment-detail-heading"><CalendarDays size={16} /><h3>Visit time</h3></div>
            <dl className="apo-appointment-detail-grid">
              <div><dt>Date</dt><dd>{formatAppointmentDate(appointment.appointment_date)}</dd></div>
              <div><dt>Time</dt><dd>{formatAppointmentTime(appointment.appointment_time)}</dd></div>
              {slot && <div><dt>Time window</dt><dd>{formatAppointmentTime(slot.start_time)}–{formatAppointmentTime(slot.end_time)}</dd></div>}
              {slot && <div><dt>Booked capacity</dt><dd>{slot.booked_count} of {slot.capacity}</dd></div>}
            </dl>
          </section>

          {appointment.notes && (
            <section className="apo-appointment-detail-section">
              <div className="apo-appointment-detail-heading"><AlertCircle size={16} /><h3>Booking notes</h3></div>
              <p className="apo-appointment-notes">{appointment.notes}</p>
            </section>
          )}

          <AppointmentVisitActions appointment={appointment} initialService={initialService} />

          <div className="apo-appointment-clinical-note">
            <AlertCircle size={16} />
            <p>Clinical screening details are not shown in appointment management. They are available only through the approved clinical review workflow.</p>
          </div>
        </div>

        <footer className="apo-appointment-drawer-footer">
          {closed ? (
            <p className="apo-appointment-closed-note">This appointment is {humanize(appointment.status).toLowerCase()} and can’t be changed here.</p>
          ) : (
            <>
              <label htmlFor="apo-appointment-status">Update appointment status</label>
              <div className="apo-appointment-status-actions">
                <select id="apo-appointment-status" value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>
                  {availableStatusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <button type="button" onClick={saveStatus} disabled={saving || nextStatus === appointment.status}>
                  {saving ? <Loader2 size={15} className="is-spinning" /> : <Check size={15} />}
                  {saving ? "Saving…" : "Save status"}
                </button>
              </div>
              <small>Cancellation or no-show releases the reserved time slot.</small>
            </>
          )}
        </footer>
      </aside>
    </div>
  );
}

export default function AdminAppointments() {
  const [searchParams, setSearchParams] = useSearchParams();
  const appointmentId = searchParams.get("appointment");
  const [appointments, setAppointments] = useState([]);
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [availabilityRevision, setAvailabilityRevision] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("upcoming");
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [linkedAppointment, setLinkedAppointment] = useState(null);
  const activeRequest = useRef(null);

  const loadData = useCallback(async (background = false) => {
    if (background && activeRequest.current) return;
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;

    if (!background) {
      setLoading(true);
      setAvailabilityRevision((current) => current + 1);
      setLoadError(false);
    }

    try {
      const today = toLocalDateKey(new Date());
      const [appointmentsResult, slotsResult] = await Promise.all([
        supabase
          .from("appointments")
          .select(APPOINTMENT_FIELDS)
          .order("appointment_date", { ascending: true })
          .order("appointment_time", { ascending: true })
          .abortSignal(request.signal),
        supabase
          .from("appointment_slots")
          .select("id, slot_date, start_time, end_time, capacity, booked_count, status")
          .gte("slot_date", today)
          .order("slot_date", { ascending: true })
          .order("start_time", { ascending: true })
          .limit(250)
          .abortSignal(request.signal),
      ]);

      if (request.signal.aborted) return;
      if (appointmentsResult.error || slotsResult.error) throw appointmentsResult.error || slotsResult.error;
      setAppointments(appointmentsResult.data || []);
      setSlots(slotsResult.data || []);
      setLoadError(false);
    } catch (error) {
      if (!request.signal.aborted && !background) {
        console.error("Could not load appointment management data:", error);
        setLoadError(true);
        setAppointments([]);
        setSlots([]);
      }
    } finally {
      if (activeRequest.current === request) {
        activeRequest.current = null;
        if (!request.signal.aborted) setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData();
    return () => activeRequest.current?.abort();
  }, [loadData]);

  const refreshInBackground = useCallback(() => loadData(true), [loadData]);
  useAppointmentAutoRefresh(refreshInBackground);

  useEffect(() => {
    if (!appointmentId || !/^\d+$/.test(appointmentId)) return;
    let active = true;
    async function loadAppointment() {
      const { data } = await supabase.from("appointments").select(APPOINTMENT_FIELDS)
        .eq("id", appointmentId).maybeSingle();
      if (active) setLinkedAppointment({ id: appointmentId, data });
    }
    loadAppointment();
    return () => { active = false; };
  }, [appointmentId]);

  const activeLink = appointmentId && linkedAppointment?.id === appointmentId ? linkedAppointment : null;
  const openAppointment = selectedAppointment || activeLink?.data;

  function closeAppointment() {
    setSelectedAppointment(null);
    setLinkedAppointment(null);
    if (appointmentId) {
      setSearchParams((previous) => {
        const next = new URLSearchParams(previous);
        next.delete("appointment");
        next.delete("visitService");
        return next;
      }, { replace: true });
    }
  }

  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const nextWeek = new Date(now);
  nextWeek.setDate(nextWeek.getDate() + 7);
  const nextWeekKey = toLocalDateKey(nextWeek);

  const filteredAppointments = useMemo(() => appointments.filter((appointment) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [
      getAppointmentReference(appointment),
      appointment.customer_name,
      appointment.email,
      appointment.contact_number,
      appointment.appointment_date,
    ].some((value) => String(value || "").toLowerCase().includes(query));
    const matchesStatus = statusFilter === "all" || appointment.status === statusFilter;
    const time = appointmentDateTime(appointment).getTime();
    const matchesDate = dateFilter === "all"
      || (dateFilter === "today" && appointment.appointment_date === todayKey)
      || (dateFilter === "upcoming" && time >= now.getTime() && isActive(appointment.status))
      || (dateFilter === "week" && time >= now.getTime() && appointment.appointment_date <= nextWeekKey && isActive(appointment.status))
      || (dateFilter === "past" && (appointment.appointment_date < todayKey || (appointment.appointment_date === todayKey && time < now.getTime())));
    return matchesSearch && matchesStatus && matchesDate;
  }), [appointments, search, statusFilter, dateFilter, todayKey, nextWeekKey, now]);

  const todayAppointments = appointments.filter((appointment) => appointment.appointment_date === todayKey && isActive(appointment.status));
  const upcomingAppointments = appointments.filter((appointment) => appointment.appointment_date >= todayKey && appointmentDateTime(appointment) >= now && isActive(appointment.status));
  const pendingAppointments = appointments.filter((appointment) => appointment.status === "pending");
  const openSlots = slots.filter((slot) => isSlotOpen(slot, now));

  const handleStatusSaved = async (appointmentId, status) => {
    setAppointments((current) => current.map((appointment) => appointment.id === appointmentId ? { ...appointment, status } : appointment));
    setSelectedAppointment((current) => current?.id === appointmentId ? { ...current, status } : current);
    await loadData();
  };

  return (
    <div className="apo-appointments-page">
      <header className="apo-appointments-header">
        <div>
          <h1>Appointment Management</h1>
          <p className="apo-appointments-subtitle">Review patient bookings, monitor time-slot capacity, and update visit status.</p>
        </div>
        <button className="apo-appointments-refresh" type="button" onClick={() => loadData()} disabled={loading}>
          {loading ? <Loader2 size={15} className="is-spinning" /> : <RotateCw size={15} />} Refresh
        </button>
      </header>
      {activeLink && !activeLink.data && <p role="alert">The linked appointment could not be opened.</p>}

      <section className="apo-appointments-metrics" aria-label="Appointment overview">
        <article><span>Today’s appointments</span><strong>{loading || loadError ? "—" : todayAppointments.length}</strong><small>Active visits scheduled today</small></article>
        <article><span>Upcoming appointments</span><strong>{loading || loadError ? "—" : upcomingAppointments.length}</strong><small>Pending or confirmed visits</small></article>
        <article className={pendingAppointments.length ? "is-attention" : ""}><span>Pending appointments</span><strong>{loading || loadError ? "—" : pendingAppointments.length}</strong><small>Existing bookings awaiting follow-up</small></article>
        <article><span>Open time slots</span><strong>{loading || loadError ? "—" : openSlots.length}</strong><small>Available with capacity remaining</small></article>
      </section>

      <section className="apo-appointments-directory">
        <div className="apo-appointments-directory-heading">
          <div><h2>Appointment directory</h2><span>{filteredAppointments.length} {filteredAppointments.length === 1 ? "booking" : "bookings"}</span></div>
          <span className="apo-appointments-sort">Date and time · earliest first</span>
        </div>
        <div className="apo-appointments-filters">
          <label className="apo-appointments-search"><Search size={16} /><input aria-label="Search appointments" placeholder="Search patient, reference, or contact" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          <label><span>Date</span><select value={dateFilter} onChange={(event) => setDateFilter(event.target.value)}><option value="upcoming">Upcoming active</option><option value="today">Today</option><option value="week">Next 7 days</option><option value="past">Past visits</option><option value="all">All dates</option></select></label>
          <label><span>Status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </div>
        <div className="apo-appointments-table-wrap">
          <table className="apo-appointments-table">
            <thead><tr><th>Date &amp; time</th><th>Patient</th><th>Contact</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {loading ? <tr><td className="apo-appointments-table-message" colSpan="5"><Loader2 size={17} className="is-spinning" /> Loading appointments…</td></tr>
                : loadError ? <tr><td className="apo-appointments-table-message is-error" colSpan="5"><AlertCircle size={17} /> Appointment data could not be loaded. Refresh to try again.</td></tr>
                  : filteredAppointments.length === 0 ? <tr><td className="apo-appointments-table-message" colSpan="5"><CalendarDays size={18} /> No appointments match these filters.</td></tr>
                    : filteredAppointments.map((appointment) => (
                      <tr key={appointment.id}>
                        <td><strong>{formatAppointmentDate(appointment.appointment_date, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</strong><small><Clock3 size={12} />{formatAppointmentTime(appointment.appointment_time)}</small></td>
                        <td><strong className="apo-appointments-patient">{appointment.customer_name}</strong><small>{getAppointmentReference(appointment)}</small></td>
                        <td><span>{appointment.email || "Email not provided"}</span>{appointment.contact_number && <small><Phone size={11} />{appointment.contact_number}</small>}</td>
                        <td><span className={`apo-appointment-status is-${appointment.status}`}><StatusIcon status={appointment.status} />{humanize(appointment.status)}</span></td>
                        <td><button className="apo-appointments-view" type="button" onClick={() => setSelectedAppointment(appointment)}>Details <ArrowRight size={14} /></button></td>
                      </tr>
                    ))}
            </tbody>
          </table>
        </div>
        <footer className="apo-appointments-directory-footer"><span>Showing {filteredAppointments.length} of {appointments.length} appointments</span><span>Clinical details stay in the approved optometrist workflow</span></footer>
      </section>

      <AppointmentAvailability revision={availabilityRevision} refreshing={loading} onRefresh={loadData} />

      {openAppointment && <AppointmentDetails key={openAppointment.id} appointment={openAppointment}
        initialService={activeLink?.data && searchParams.get("visitService") === "consultation" ? "consultation" : ""}
        onClose={closeAppointment} onStatusSaved={handleStatusSaved} />}
    </div>
  );
}
