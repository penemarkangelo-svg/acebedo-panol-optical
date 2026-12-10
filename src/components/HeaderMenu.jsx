import { useEffect, useId, useRef, useState } from "react";
import "../styles/SystemHeader.css";

export default function HeaderMenu({ label, icon, count = 0, panelClassName, children }) {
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
