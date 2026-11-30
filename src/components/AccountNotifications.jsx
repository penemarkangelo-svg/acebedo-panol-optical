import AccountMessage from "./AccountMessage";
import AccountSectionHeading from "./AccountSectionHeading";
import { useRef, useState } from "react";
import { CalendarDays, Package } from "lucide-react";
import { Link } from "react-router-dom";
import { formatAppointmentDate, formatAppointmentTime } from "../appointments/appointmentUtils";
import { useAccountUpdates } from "../context/AccountUpdatesContext";
import "../styles/AccountNotifications.css";

const FILTERS = [["all", "All"], ["orders", "Orders"], ["appointments", "Appointments"]];
const PREVIEW_LIMIT = 8;
const PAGE_SIZE = 5;

const ORDER_TITLES = {
  pending: "Order awaiting payment",
  processing: "Your order is being prepared",
  ready_for_pickup: "Your order is ready for pickup",
  out_for_delivery: "Your order is out for delivery",
  completed: "Order completed",
  cancelled: "Order closed",
  manual_review: "Payment under review",
};

const APPOINTMENT_TITLES = {
  pending: "Appointment requested",
  confirmed: "Appointment confirmed",
  completed: "Appointment completed",
  cancelled: "Appointment cancelled",
  no_show: "Appointment marked as missed",
};

const updateDate = new Intl.DateTimeFormat("en-PH", {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila",
});
const reminderDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });

function NotificationRow({ entry, onRead }) {
  const isOrder = entry.section === "orders";
  const Icon = isOrder ? Package : CalendarDays;
  const status = (isOrder ? entry.order_status : entry.status)?.toLowerCase();
  let title;
  let description;

  if (isOrder) {
    title = status === "confirmed"
      ? entry.step_statuses?.["2"] === "Completed" ? "Order confirmed" : "Order awaiting payment confirmation"
      : ORDER_TITLES[status] || "Order updated";
    description = `Order #APO-${entry.id}`;
  } else {
    title = entry.reminder ? "Reminder: appointment tomorrow" : APPOINTMENT_TITLES[status] || "Appointment updated";
    const date = entry.appointment_date && formatAppointmentDate(entry.appointment_date, { weekday: undefined, month: "short", year: undefined });
    const time = formatAppointmentTime(entry.appointment_time);
    description = `Eye exam${date ? ` · ${date}` : ""}${time ? ` at ${time}` : ""}`;
  }

  return (
    <li className={`account-notifications__row${entry.unread ? " is-unread" : ""}`}>
      {entry.unread && <span className="account-notifications__dot"><span className="sr-only">Unread</span></span>}
      <span className="account-notifications__icon"><Icon size={16} aria-hidden="true" /></span>
      <div className="account-notifications__message">
        <strong>{title}</strong>
        <p>{description}</p>
        {entry.timestamp !== 0 && <time dateTime={new Date(entry.timestamp).toISOString()}>
          {(entry.reminder ? reminderDate : updateDate).format(entry.timestamp)}
        </time>}
      </div>
      <Link className="account-notifications__action" to={isOrder ? `/order-status/${entry.id}` : `/appointments/confirmation/${entry.id}`} onClick={onRead}>
        {isOrder ? "View order" : "View details"}
      </Link>
    </li>
  );
}

export default function AccountNotifications({ preview = false, checkingAccess = false, onNavigate }) {
  const { notifications, orders, appointments, markRead, markAllRead, loading, failedSections, retryNotifications } = useAccountUpdates();
  const [filter, setFilter] = useState("all");
  const [requestedPage, setPage] = useState(1);
  const sectionRef = useRef(null);
  const matching = filter === "all" ? notifications : notifications.filter((entry) => entry.section === filter);
  const pageCount = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const start = preview ? 0 : (page - 1) * PAGE_SIZE;
  const visible = matching.slice(start, start + (preview ? PREVIEW_LIMIT : PAGE_SIZE));
  const waiting = checkingAccess || loading;
  const unavailable = filter === "all" ? failedSections.length > 0 : failedSections.includes(filter);
  const showCard = preview || (!waiting && visible.length > 0);

  function goToPage(nextPage) {
    setPage(nextPage);
    sectionRef.current?.scrollIntoView({ block: "start" });
  }

  const markReadButton = (
    <button className="account-notifications__mark-read" type="button" disabled={waiting || orders + appointments === 0} onClick={markAllRead}>
      Mark all as read
    </button>
  );

  return (
    <section className={`account-notifications${preview ? " account-notifications--preview" : ""}`} aria-label="Notifications" ref={sectionRef}>
      {!preview && (
        <AccountSectionHeading title="Notifications" description="See updates on your orders and appointments.">
          {markReadButton}
        </AccountSectionHeading>
      )}
      <div className={showCard ? "account-notifications__body account-notifications__body--card" : "account-notifications__body"}>
        {preview && (
          <header className="account-notifications__header">
            <h2>Notifications</h2>
            {markReadButton}
          </header>
        )}
        <div className="account-notifications__filters" role="group" aria-label="Filter notifications">
          {FILTERS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => {
              setFilter(value);
              setPage(1);
            }}>{label}</button>
          ))}
        </div>
        {waiting || (preview && visible.length === 0) ? (
          <p className="account-notifications__empty" role="status">
            {waiting ? "Loading notifications…" : unavailable ? "Notifications are unavailable right now." : "No notifications in this view."}
          </p>
        ) : visible.length === 0 && unavailable ? (
          <AccountMessage title="Could not load notifications" onRetry={retryNotifications} />
        ) : visible.length === 0 ? (
          <AccountMessage title="No notifications yet" description="Updates on your orders and appointments will appear here." />
        ) : (
          <ul className="account-notifications__rows">
            {visible.map((entry) => <NotificationRow key={`${entry.section}-${entry.readKey}`} entry={entry} onRead={() => {
              if (entry.unread) markRead(entry);
              onNavigate?.();
            }} />)}
          </ul>
        )}
        {preview && <footer className="account-notifications__footer"><Link to="/account/notifications" onClick={onNavigate}>View all notifications</Link></footer>}
        {!preview && !waiting && pageCount > 1 && (
          <nav className="account-notifications__pagination" aria-label="Notification pages">
            <span aria-live="polite">Showing {start + 1}–{start + visible.length} of {matching.length}</span>
            <div>
              <button type="button" disabled={page === 1} onClick={() => goToPage(page - 1)}>Previous</button>
              <button type="button" disabled={page === pageCount} onClick={() => goToPage(page + 1)}>Next</button>
            </div>
          </nav>
        )}
      </div>
    </section>
  );
}
