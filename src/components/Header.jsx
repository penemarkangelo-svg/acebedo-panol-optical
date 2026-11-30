import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Bell, CalendarDays, FileText, Heart, LogOut, Package, UserRound } from "lucide-react";
import toast from "react-hot-toast";
import AccountNotifications from "./AccountNotifications";
import { useAuth } from "../context/AuthContext";
import { useAccountUpdates } from "../context/AccountUpdatesContext";
import { useCart } from "../context/CartContext";
import { ScreeningLink } from "../vision-screening/components/ScreeningEntry";
import "../styles/SystemHeader.css";

const profileIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="8" r="3.5" />
    <path d="M5.5 20v-1.5a6.5 6.5 0 0 1 13 0V20" />
  </svg>
);

const ACCOUNT_MENU_LINKS = [
  { section: "profile", label: "Profile", icon: UserRound },
  { section: "appointments", label: "Appointments", icon: CalendarDays },
  { section: "orders", label: "Orders", icon: Package },
  { section: "prescriptions", label: "Prescriptions", icon: FileText },
  { section: "wishlist", label: "Wishlist", icon: Heart },
];

function HeaderMenu({ label, icon, count = 0, panelClassName, children }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event) => {
      if (!menuRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className="system-header__menu" ref={menuRef} onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button type="button" className="system-header__account-button" ref={triggerRef} aria-label={label}
        aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((previous) => !previous)}>
        {icon}
        {count > 0 && <span className="system-header__unread-badge" aria-hidden="true">{count > 99 ? "99+" : count}</span>}
      </button>
      <div className={`system-header__menu-panel${panelClassName ? ` ${panelClassName}` : ""}`} id={panelId} hidden={!open}>
        {children(() => setOpen(false))}
      </div>
    </div>
  );
}

function CustomerAccountMenu({ user, pathname, onAccountSectionOpen }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const metadata = user.user_metadata;
  const displayName = [metadata?.full_name, metadata?.first_name, metadata?.name, user.email?.split("@")[0]]
    .find((value) => typeof value === "string" && value.trim())?.trim() || "Customer";

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const { error } = await signOut();
      if (error) throw error;
      navigate("/", { replace: true });
    } catch {
      toast.error("Could not sign out. Please try again.");
      setSigningOut(false);
    }
  }

  return (
    <HeaderMenu label="My Account" icon={profileIcon} panelClassName="system-header__profile-panel">
      {(closeMenu) => <>
        <div className="system-header__profile-identity">
          <span className="system-header__profile-avatar" aria-hidden="true">{displayName.charAt(0).toUpperCase()}</span>
          <div>
            <strong>{displayName}</strong>
            {user.email && <span>{user.email}</span>}
          </div>
        </div>
        <nav className="system-header__profile-links" aria-label="Account sections">
          {ACCOUNT_MENU_LINKS.map(({ section, label, icon: IconComponent }) => {
            const Icon = IconComponent;
            const path = `/account/${section}`;
            return (
              <Link key={section} to={path} aria-current={pathname === path ? "page" : undefined} onClick={() => {
                onAccountSectionOpen?.(section);
                closeMenu();
              }}>
                <Icon size={17} aria-hidden="true" /> {label}
              </Link>
            );
          })}
        </nav>
        <button type="button" className="system-header__profile-signout" disabled={signingOut} onClick={handleSignOut}>
          <LogOut size={17} aria-hidden="true" /> {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </>}
    </HeaderMenu>
  );
}

export default function Header({ onAccountSectionOpen }) {
  const { totalItems } = useCart();
  const { user } = useAuth();
  const { orders, appointments } = useAccountUpdates();
  const updateCount = orders + appointments;
  const location = useLocation();
  const isAuthPage = location.pathname === "/login" || location.pathname === "/register";
  const isAbout = location.pathname === "/" && location.hash === "#about";

  const navLink = (to, label, active) => (
    <Link to={to} className={`system-header__link${active ? " is-active" : ""}`} key={label}>{label}</Link>
  );

  return (
    <header className="system-header">
      <Link to="/" className="system-header__brand" aria-label="Acebedo Panol Optical home">
        <span>ACEBEDO</span><small>PANOL OPTICAL</small>
      </Link>
      {!isAuthPage && <nav className="system-header__nav" aria-label="Main navigation">
        {!user && navLink("/", "Home", location.pathname === "/" && !isAbout)}
        {navLink("/shop", "Shop Frames", location.pathname.startsWith("/shop"))}
        <ScreeningLink className="system-header__link">Vision Screening</ScreeningLink>
        {navLink("/appointments/book", "Appointments", location.pathname.startsWith("/appointments"))}
        {!user && navLink("/#about", "About Us", isAbout)}
      </nav>}
      <div className="system-header__actions">
        {!isAuthPage && <>
          <Link className={`system-header__cart${location.pathname === "/cart" ? " is-active" : ""}`} to="/cart" aria-label={`Shopping cart, ${totalItems} items`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3h2l2.2 12.2a2 2 0 0 0 2 1.7h8.5a2 2 0 0 0 1.9-1.4L22 8H6"/><circle cx="10" cy="21" r="1"/><circle cx="18" cy="21" r="1"/></svg>
            {totalItems > 0 && <span>{totalItems}</span>}
          </Link>
          {user ? <>
            <HeaderMenu key={`notifications-${location.key}`} label={updateCount ? `Notifications, ${updateCount} unread` : "Notifications"}
              icon={<Bell strokeWidth={1.65} aria-hidden="true" />} count={updateCount} panelClassName="system-header__notification-panel">
              {(closeMenu) => <AccountNotifications preview onNavigate={closeMenu} />}
            </HeaderMenu>
            <CustomerAccountMenu key={`account-${location.key}`} user={user} pathname={location.pathname} onAccountSectionOpen={onAccountSectionOpen} />
          </> : (
            <HeaderMenu key={location.key} label="Open account options" icon={profileIcon}>
              {(closeMenu) => <>
                <Link to="/login" onClick={closeMenu}>Log In</Link>
                <Link to="/register" onClick={closeMenu}>Create an Account</Link>
              </>}
            </HeaderMenu>
          )}
        </>}
      </div>
    </header>
  );
}
