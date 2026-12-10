import { useState } from "react";
import { Bell, CalendarDays, FileText, Package } from "lucide-react";
import { Link, useOutletContext } from "react-router-dom";
import HeaderMenu from "./HeaderMenu";
import "../styles/AccountNotifications.css";

const ICONS = { Appointments: CalendarDays, Orders: Package, Prescriptions: FileText };

function NotificationList({ feed, preview = false, onNavigate }) {
  const [filter, setFilter] = useState("All");
  const [requestedPage, setPage] = useState(1);
  const matching = filter === "All" ? feed.entries : feed.entries.filter((entry) => entry.category === filter);
  const pageSize = preview ? 8 : 12;
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const from = (page - 1) * pageSize;
  const visible = matching.slice(from, from + pageSize);
  const failed = filter === "All" ? feed.failed : feed.failed.filter((category) => category === filter);
  const hasMore = filter === "All" ? feed.more.length > 0 : feed.more.includes(filter);

  return (
    <section className={`account-notifications${preview ? " account-notifications--preview" : ""}`} aria-label="Notifications">
      <div className="account-notifications__body account-notifications__body--card">
        <header className={`account-notifications__header${preview ? "" : " justify-end"}`}>
          {preview && <h2>Notifications</h2>}
          <button type="button" className="account-notifications__mark-read" disabled={!feed.unreadCount}
            onClick={() => feed.markRead(feed.entries.filter((entry) => entry.unread).map((entry) => entry.key))}>
            Mark all as read
          </button>
        </header>
        <div className="account-notifications__filters" role="group" aria-label="Filter notifications">
          {["All", ...feed.categories].map((category) => (
            <button key={category} type="button" aria-pressed={filter === category}
              onClick={() => { setFilter(category); setPage(1); }}>
              {category}
            </button>
          ))}
        </div>
        {feed.loading && <p className="account-notifications__empty" role="status">Loading notifications…</p>}
        {!feed.loading && failed.length > 0 && (
          <p className="account-notifications__empty" role="status">
            Could not load {failed.join(" and ").toLowerCase()}.{" "}
            <button type="button" className="account-notifications__mark-read" onClick={feed.refresh}>Try again</button>
          </p>
        )}
        {!feed.loading && visible.length === 0 && failed.length === 0 && (
          <p className="account-notifications__empty" role="status">
            {hasMore ? "Open the workspace section to check for more items." : "No items need attention in this view."}
          </p>
        )}
        {visible.length > 0 && (
          <ul className="account-notifications__rows">
            {visible.map((entry) => {
              const Icon = ICONS[entry.category];
              return (
                <li className={`account-notifications__row${entry.unread ? " is-unread" : ""}`} key={entry.key}>
                  {entry.unread && <span className="account-notifications__dot"><span className="sr-only">Unread</span></span>}
                  <span className="account-notifications__icon"><Icon size={16} aria-hidden="true" /></span>
                  <div className="account-notifications__message"><strong>{entry.title}</strong><p>{entry.detail}</p></div>
                  <Link to={entry.to} className="account-notifications__action" onClick={() => {
                    if (entry.unread) feed.markRead([entry.key]);
                    onNavigate?.();
                  }}>{entry.action}</Link>
                </li>
              );
            })}
          </ul>
        )}
        {!preview && hasMore && <p className="account-notifications__empty">More records may be available in the workspace sections.</p>}
        {preview && <footer className="account-notifications__footer"><Link to={feed.path} onClick={onNavigate}>View all notifications</Link></footer>}
        {!preview && pageCount > 1 && (
          <nav className="account-notifications__pagination" aria-label="Notification pages">
            <span aria-live="polite">{from + 1}–{from + visible.length} of {matching.length}</span>
            <div>
              <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
              <button type="button" disabled={page === pageCount} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          </nav>
        )}
      </div>
    </section>
  );
}

export function WorkspaceNotificationBell({ feed }) {
  return (
    <HeaderMenu label={feed.unreadCount ? `Notifications, ${feed.unreadCount} unread` : "Notifications"}
      count={feed.unreadCount} icon={<Bell strokeWidth={1.65} aria-hidden="true" />}
      panelClassName="system-header__notification-panel apo-workspace-notification-panel">
      {(closeMenu) => <NotificationList feed={feed} preview onNavigate={closeMenu} />}
    </HeaderMenu>
  );
}

export default function WorkspaceNotifications() {
  const feed = useOutletContext();
  return (
    <div className="apo-dashboard">
      <header className="apo-dashboard-header">
        <div className="apo-dashboard-title-row">
          <div><h1>Notifications</h1><p className="apo-dashboard-date">See what needs your attention.</p></div>
        </div>
      </header>
      <div className="mt-4"><NotificationList feed={feed} /></div>
    </div>
  );
}
