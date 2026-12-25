import { useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const navigationByRole = {
  employee: [
    { label: "Dashboard", to: "/employee/dashboard", icon: "dashboard" },
    { label: "Raise a Ticket", to: "/employee/raise", icon: "ticket" },
    { label: "My Tickets", to: "/my-tickets", icon: "list" },
    { label: "Resolved Tickets", to: "/employee/resolved", icon: "check" },
    { label: "Knowledge Base", to: "/knowledge", icon: "book" },
  ],
  it_agent: [
    { label: "Dashboard", to: "/it", icon: "dashboard" },
    { label: "All Tickets", to: "/it/tickets", icon: "list" },
    { label: "Approved Tickets", to: "/it/approved-tickets", icon: "check" },
    { label: "My Assigned Tickets", to: "/it/assigned", icon: "user" },
    { label: "In Progress", to: "/it/in-progress", icon: "clock" },
    { label: "Resolved Tickets", to: "/it/resolved", icon: "check" },
    { label: "Performance Reports", to: "/it/reports", icon: "chart" },
  ],
  manager: [
    { label: "Dashboard", to: "/manager", icon: "dashboard" },
    { label: "Pending Approvals", to: "/manager/pending-approvals", icon: "clock" },
    { label: "All Tickets", to: "/manager/tickets", icon: "list" },
    { label: "Team Overview", to: "/manager/team", icon: "users" },
    { label: "Reports & Analytics", to: "/manager/reports", icon: "chart" },
    { label: "SLA Monitoring", to: "/manager/sla", icon: "clock" },
    { label: "Approval History", to: "/manager/approval-history", icon: "history" },
  ],
};

const roleLabels = {
  employee: "Employee",
  it_agent: "IT Support",
  manager: "Manager",
};

function isActive(item, location) {
  if (item.hash) return location.pathname === item.to.split("#")[0] && location.hash === item.hash;
  if (item.approval) {
    return location.pathname === "/it" && new URLSearchParams(location.search).get("approval") === item.approval;
  }
  return location.pathname === item.to && !location.hash && !location.search;
}

function NavIcon({ name }) {
  const paths = {
    ticket: "M4 5.5h16v13H4z M8 9h8 M8 13h5",
    list: "M9 6h11 M9 12h11 M9 18h11 M4 6h.01 M4 12h.01 M4 18h.01",
    dashboard: "M3.5 4.5h7v7h-7z M13.5 4.5h7v5h-7z M13.5 13.5h7v6h-7z M3.5 15.5h7v4h-7z",
    check: "M5 12.5l4.2 4.2L19.5 6.5",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3.5 2",
    menu: "M4 6h16 M4 12h16 M4 18h16",
    close: "M6 6l12 12 M18 6L6 18",
    user: "M20 21a8 8 0 0 0-16 0 M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    signout: "M10 17l5-5-5-5 M15 12H3 M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6",
    bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4",
    book: "M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5z M20 5.5A2.5 2.5 0 0 0 17.5 3H13v16h4.5A2.5 2.5 0 0 1 20 21.5z",
    chart: "M4 20V10 M10 20V4 M16 20v-7 M22 20V7",
    users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M22 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75",
    history: "M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l3 2",
    chevronLeft: "M14 18l-6-6 6-6",
    chevronRight: "M10 18l6-6-6-6",
  };
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0">
      <path d={paths[name]} />
    </svg>
  );
}

export default function Navbar({ collapsed, onToggleCollapse }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const links = navigationByRole[user.role] || [];

  function logout() {
    signOut();
    navigate("/login", { replace: true });
  }

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 shadow-sm md:hidden">
        <button
          type="button"
          className="rounded-xl p-2 text-ink transition hover:bg-brand-light"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <NavIcon name={menuOpen ? "close" : "menu"} />
        </button>
        <span className="text-sm font-bold tracking-tight text-ink">RioDesk</span>
        <span className="max-w-32 truncate text-xs font-medium text-slate-500">{user.name}</span>
      </div>
      {menuOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-ink/25 backdrop-blur-[1px] md:hidden"
          aria-label="Close navigation menu"
          onClick={closeMenu}
        />
      )}
      <aside
        id="application-sidebar"
        className={`${menuOpen ? "flex" : "hidden md:flex"} fixed inset-y-0 left-0 z-50 w-72 flex-col overflow-y-auto border-r border-slate-200 bg-white px-4 py-5 text-ink shadow-xl transition-[width,transform] duration-200 ease-in-out md:shadow-none ${collapsed ? "md:w-20" : "md:w-64"}`}
      >
        <div className={`px-1 ${collapsed ? "md:hidden" : ""}`}>
          <Link to="/" className="flex w-full items-center" aria-label="RioDesk home" onClick={closeMenu}>
            <img src="/MOURITech.jpg" alt="Mouri Tech" className="h-12 w-full max-w-48 object-contain object-left" />
          </Link>
          <div className="mt-3 border-b border-slate-200 pb-5">
            <p className="text-lg font-bold tracking-tight text-ink">RioDesk</p>
            <p className="mt-0.5 text-xs text-slate-500">Powered by Mouri Tech</p>
          </div>
        </div>

        <nav id="sidebar-navigation" className="mt-5 space-y-1" aria-label="Main navigation">
          <div className={`mb-2 flex items-center justify-between px-3 ${collapsed ? "md:justify-center md:px-0" : ""}`}>
            <p className={`text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400 ${collapsed ? "md:sr-only" : ""}`}>Workspace</p>
          </div>
          {links.map((item) => {
            const active = isActive(item, location);
            return (
              <Link
                key={item.label}
                to={item.to}
                onClick={closeMenu}
                title={collapsed ? item.label : undefined}
                aria-label={item.label}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${collapsed ? "md:justify-center md:gap-0 md:px-0" : ""} ${
                  active ? "bg-brand-light font-semibold text-brand-blue" : "text-slate-600 hover:bg-slate-50 hover:text-ink"
                }`}
              >
                <NavIcon name={item.icon} />
                <span className={collapsed ? "md:sr-only" : ""}>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className={`mt-auto border-t border-slate-200 pt-4 ${collapsed ? "md:text-center" : ""}`}>
          <Link
            to="/notifications"
            onClick={closeMenu}
            title={collapsed ? "Notifications" : undefined}
            aria-label="Notifications"
            aria-current={location.pathname === "/notifications" ? "page" : undefined}
            className={`mb-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${collapsed ? "md:justify-center md:gap-0 md:px-0" : ""} ${location.pathname === "/notifications" ? "bg-brand-light font-semibold text-brand-blue" : "text-slate-600 hover:bg-slate-50 hover:text-ink"}`}
          >
            <NavIcon name="bell" />
            <span className={collapsed ? "md:sr-only" : ""}>Notifications</span>
          </Link>
          <div className={`flex items-center gap-2 ${collapsed ? "md:flex-col md:gap-1" : ""}`}>
            <Link
              to="/profile"
              onClick={closeMenu}
              title={collapsed ? user.name : undefined}
              aria-label={`Open profile for ${user.name}`}
              aria-current={location.pathname === "/profile" ? "page" : undefined}
              className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-sm transition hover:bg-slate-50 ${collapsed ? "md:w-full md:flex-none md:justify-center md:gap-0 md:px-0" : ""}`}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-light text-brand-blue">
                <NavIcon name="user" />
              </span>
              <span className={`min-w-0 ${collapsed ? "md:sr-only" : ""}`}>
                <span className="block truncate font-semibold text-ink">{user.name}</span>
                <span className="mt-0.5 block truncate text-xs text-slate-500">{roleLabels[user.role] || user.role.replaceAll("_", " ")}</span>
              </span>
            </Link>
            <button
              type="button"
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-slate-500 transition hover:bg-error/5 hover:text-error ${collapsed ? "md:mt-1" : ""}`}
              aria-label="Sign out"
              title="Sign out"
              onClick={logout}
            >
              <NavIcon name="signout" />
            </button>
          </div>
          <button
            type="button"
            className={`mt-3 hidden h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-ink md:flex ${collapsed ? "mx-auto" : "ml-auto"}`}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-controls="application-sidebar"
            aria-expanded={!collapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={onToggleCollapse}
          >
            {collapsed
              ? <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
              : <PanelLeftClose className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </aside>
    </>
  );
}
