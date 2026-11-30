import AccountMessage from "../components/AccountMessage";
import AccountSectionHeading from "../components/AccountSectionHeading";
import { useLayoutEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useAccountUpdates } from "../context/AccountUpdatesContext";
import { AccountSkeleton } from "../components/AccountLoading";
import AccountNotifications from "../components/AccountNotifications";
import Header from "../components/Header";
import Footer from "../components/Footer";
import MyAppointmentsPage from "./MyAppointmentsPage";
import OrderHistoryPage from "./OrderHistoryPage";
import AccountProfileSection from "./AccountProfileSection";
import AccountPrescriptionsSection from "./AccountPrescriptionsSection";
import "../styles/AccountPage.css";

const NAV_GROUPS = [
  { heading: "My Account", links: [
    ["profile", "Profile"], ["appointments", "Appointments"], ["prescriptions", "Prescriptions"], ["orders", "Orders"], ["wishlist", "Wishlist"], ["notifications", "Notifications"],
  ] },
  { heading: "PREFERENCES & SUPPORT", links: [["settings", "Account settings"], ["help", "Help & support"]] },
];

const SECTION_TITLES = {
  profile: "Profile", appointments: "Appointments", prescriptions: "Prescriptions", orders: "Orders", wishlist: "Wishlist", notifications: "Notifications", settings: "Account settings", help: "Help & support",
};

function AccountUpdateBadge({ count }) {
  if (!count) return null;
  return <span className="account-update-badge" role="img" aria-label={`${count} unread updates`}>{count > 99 ? "99+" : count}</span>;
}

function AccountSection({ section, user, checkingAccess, retryAccess }) {
  if (retryAccess) return <>
    <AccountSectionHeading title={SECTION_TITLES[section]} />
    <AccountMessage title="Could not load your account" onRetry={retryAccess} />
  </>;
  if (section === "appointments") return <MyAppointmentsPage embedded checkingAccess={checkingAccess} />;
  if (section === "orders") return <OrderHistoryPage embedded checkingAccess={checkingAccess} />;
  if (section === "profile") return <AccountProfileSection user={user} />;
  if (section === "prescriptions") return <AccountPrescriptionsSection checkingAccess={checkingAccess} />;
  if (section === "notifications") return <AccountNotifications checkingAccess={checkingAccess} />;
  const messages = {
    wishlist: { title: "Wishlist coming soon", description: "You’ll be able to find your saved frames here." },
    settings: { title: "Manage your profile", description: "Edit your contact details or change your password in Profile.", to: "/account/profile", actionLabel: "Go to Profile" },
    help: { title: "Contact the clinic", description: "Get help with a booking or an order from Acebedo Panol Optical.", to: "/#about", actionLabel: "View clinic information" },
  };
  return <>
    <AccountSectionHeading title={SECTION_TITLES[section]} />
    <AccountMessage {...messages[section]} />
  </>;
}

export default function AccountPage({ checkingAccess = false, retryAccess }) {
  const { section: routeSection = "profile" } = useParams();
  const { hash, key: navigationKey } = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const updates = useAccountUpdates();
  const { orders, appointments } = checkingAccess ? { orders: 0, appointments: 0 } : updates;
  const sectionUpdates = { orders, appointments };
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sectionRefresh, setSectionRefresh] = useState(0);

  useLayoutEffect(() => {
    if (!hash) window.scrollTo({ top: 0, behavior: "instant" });
  }, [hash, navigationKey]);

  const validSection = Object.hasOwn(SECTION_TITLES, routeSection);
  if (!validSection && !checkingAccess) return <Navigate to="/account/profile" replace />;
  const section = validSection ? routeSection : "profile";
  const nameSource = user?.user_metadata?.first_name || user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Customer";
  const firstName = nameSource.trim().split(/\s+/)[0] || "Customer";
  const displayName = firstName.toUpperCase();
  const initial = firstName.charAt(0).toUpperCase();
  const selectedLink = NAV_GROUPS.flatMap((group) => group.links).find(([key]) => key === section);
  const sectionPath = (key) => `/account/${key}`;
  const logout = async () => { await signOut(); navigate("/"); };
  const refreshSelectedSection = (key) => {
    if (section === key && sectionUpdates[key]) setSectionRefresh((current) => current + 1);
  };

  return <div className="account-page">
    <Header onAccountSectionOpen={refreshSelectedSection} />
    <main className="account-shell">
      <header className="account-heading">
        <p className="account-heading-title">Your account</p>
        <p className="account-heading-description">Manage your details, appointments, and orders.</p>
      </header>
      <div className="account-layout">
        <aside className="account-sidebar" aria-label="Account navigation">
          <div className="account-sidebar-identity">
            {checkingAccess ? (
              <>
                <AccountSkeleton className="account-skeleton-avatar" />
                <AccountSkeleton width="5rem" />
              </>
            ) : (
              <>
                <span className="account-sidebar-avatar account-sidebar-avatar--large">{initial}</span>
                <div><strong>{displayName}</strong></div>
              </>
            )}
          </div>
          <button type="button" className="account-mobile-selector" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)}><span className="account-mobile-selector-icon">☰</span>{selectedLink?.[1]}<span className="account-mobile-selector-chevron">⌄</span><AccountUpdateBadge count={orders + appointments} /></button>
          <nav className={`account-sidebar-nav${mobileNavOpen ? " is-open" : ""}`}>
            {NAV_GROUPS.map((group) => (
              <section className="account-nav-group" key={group.heading}>
                <h2>{group.heading}</h2>
                {group.links.map(([key, label]) => (
                  <Link key={key} to={sectionPath(key)} className={`account-nav-link${section === key ? " is-active" : ""}`} aria-current={section === key ? "page" : undefined} onClick={() => {
                    setMobileNavOpen(false);
                    refreshSelectedSection(key);
                  }}>
                    {label}
                    <AccountUpdateBadge count={sectionUpdates[key]} />
                  </Link>
                ))}
              </section>
            ))}
          </nav>
          <button type="button" className="account-signout" onClick={logout} disabled={checkingAccess}>Sign out</button>
        </aside>
        <section className="account-content" aria-label={SECTION_TITLES[section]}>
          <AccountSection key={sectionRefresh} section={section} user={checkingAccess ? null : user} checkingAccess={checkingAccess} retryAccess={retryAccess} />
        </section>
      </div>
    </main>
    <Footer />
  </div>;
}
