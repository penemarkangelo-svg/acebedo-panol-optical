import AccountMessage from "../components/AccountMessage";
import AccountSectionHeading from "../components/AccountSectionHeading";
import StatusIcon from "../components/StatusIcon";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useAccountUpdates } from "../context/AccountUpdatesContext";
import { supabase } from "../lib/supabaseClient";
import { AppointmentFooter } from "../appointments/AppointmentChrome";
import AccountLoading from "../components/AccountLoading";
import Header from "../components/Header";
import { APPOINTMENT_TYPE, formatAppointmentDate, formatAppointmentTime, getAppointmentReference, getStatusLabel } from "../appointments/appointmentUtils";
import "../styles/AppointmentPage.css";

export default function MyAppointmentsPage({ embedded = false, checkingAccess = false }) {
  const { user } = useAuth();
  const { acknowledge } = useAccountUpdates();
  const userId = checkingAccess ? null : user?.id;
  const [appointments, setAppointments] = useState([]);
  const [checkoutVisits, setCheckoutVisits] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const Content = embedded ? "div" : "main";

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let latestRequest = 0;
    async function loadAppointments() {
      const request = ++latestRequest;
      setLoading(true);
      const [appointmentsResult, visitsResult] = await Promise.allSettled([
        supabase.from("appointments")
          .select("id, appointment_date, appointment_time, status")
          .eq("user_id", userId)
          .order("appointment_date", { ascending: false })
          .order("appointment_time", { ascending: false }),
        supabase.rpc("customer_visit_checkouts"),
      ]);
      if (!active || request !== latestRequest) return;
      const appointments = appointmentsResult.status === "fulfilled" ? appointmentsResult.value : null;
      const failed = !appointments || Boolean(appointments.error);
      setLoadError(failed);
      if (!failed) {
        const rows = appointments.data || [];
        const eligibleVisits = visitsResult.status === "fulfilled" ? visitsResult.value.data : null;
        setCheckoutVisits({ userId, ids: new Set((eligibleVisits || []).map((visit) => visit.id)) });
        setAppointments(rows);
        acknowledge("appointments", rows);
      }
      setLoading(false);
    }
    loadAppointments();
    window.addEventListener("focus", loadAppointments);
    return () => { active = false; window.removeEventListener("focus", loadAppointments); };
  }, [userId, acknowledge, retry]);

  return (
    <div className={`appointment-page appointment-my-page${embedded ? " appointment-my-page--embedded" : ""}`}>
      {!embedded && <Header />}
      <Content className={`appointment-my-main${embedded ? " appointment-my-main--embedded" : ""}`}>
        {!embedded && <p className="appointment-eyebrow">Appointments</p>}
        <AccountSectionHeading
          title="Appointments"
          description="Review your upcoming and past visits."
          className={embedded ? undefined : "appointment-my-title-row"}
        >
          <Link className="appointment-primary-button" to="/appointments/book">Book an Appointment</Link>
        </AccountSectionHeading>
        {checkingAccess || loading ? <AccountLoading section="appointments" /> : loadError ? (
          <AccountMessage title="Could not load appointments" onRetry={() => setRetry((count) => count + 1)} />
        ) : appointments.length === 0 ? (
          <AccountMessage
            title="No appointments yet"
            description="Choose a date and time for your eye examination."
            to="/appointments/book"
            actionLabel="Book an appointment"
          />
        ) : (
          <div className="appointment-list">
            {appointments.map((appointment) => (
              <article className="appointment-list-card" key={appointment.id}>
                <div className="appointment-list-main">
                  <div className="appointment-list-date"><span>{new Intl.DateTimeFormat("en-US", { month: "short" }).format(new Date(`${appointment.appointment_date}T00:00:00`))}</span><strong>{new Date(`${appointment.appointment_date}T00:00:00`).getDate()}</strong></div>
                  <div className="appointment-list-info"><h2>{APPOINTMENT_TYPE}</h2><p>{formatAppointmentDate(appointment.appointment_date)} · {formatAppointmentTime(appointment.appointment_time)}</p><small>{getAppointmentReference(appointment)}</small></div>
                  <span className={`appointment-status-badge appointment-status-${appointment.status}`}><StatusIcon status={appointment.status} />{getStatusLabel(appointment.status)}</span>
                </div>
                <div className="appointment-list-footer">
                  <Link to={`/appointments/confirmation/${appointment.id}`}>View details</Link>
                  {checkoutVisits?.userId === userId && checkoutVisits?.ids.has(appointment.id) && <Link to="/shop">Shop prescription eyewear</Link>}
                </div>
              </article>
            ))}
          </div>
        )}
      </Content>
      {!embedded && <AppointmentFooter />}
    </div>
  );
}
