import { useState } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import RioDeskAssistant from "./components/RioDeskAssistant";
import { useAuth } from "./context/AuthContext";
import EmployeePortal from "./pages/EmployeePortal";
import ITDashboard from "./pages/ITDashboard";
import ITTicketList from "./pages/ITTicketList";
import LoginPage from "./pages/LoginPage";
import ManagerDashboard from "./pages/ManagerDashboard";
import ManagerPendingApprovals from "./pages/ManagerPendingApprovals";
import ManagerTickets from "./pages/ManagerTickets";
import ProfilePage from "./pages/ProfilePage";
import EmployeeDashboard from "./pages/EmployeeDashboard";
import KnowledgeBase from "./pages/KnowledgeBase";
import Notifications from "./pages/Notifications";
import SearchableTickets from "./pages/SearchableTickets";
import { ApprovalHistory, ReportsAndAnalytics, SLAMonitoring, TeamOverview } from "./pages/ManagementPages";

function homeForRole(role) {
  if (role === "it_agent") return "/it";
  if (role === "manager") return "/manager";
  return "/";
}

function ProtectedLayout() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  if (loading) return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading your workspace…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <div className="min-h-screen bg-page">
      <Navbar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((current) => !current)}
      />
      <main className={`min-h-screen min-w-0 overflow-x-hidden transition-[margin-left] duration-200 ease-in-out ${sidebarCollapsed ? "md:ml-20" : "md:ml-64"}`}>
        <Outlet />
      </main>
      <RioDeskAssistant />
    </div>
  );
}

function RolePage({ roles, children }) {
  const { user } = useAuth();
  if (!roles.includes(user.role)) return <Navigate to={homeForRole(user.role)} replace />;
  return children;
}

function HomePage() {
  const { user } = useAuth();
  if (user.role === "employee") return <Navigate to="/employee/dashboard" replace />;
  return <Navigate to={homeForRole(user.role)} replace />;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading your workspace…</div>;
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route element={<ProtectedLayout />}>
        <Route index element={<HomePage />} />
        <Route path="my-tickets" element={<RolePage roles={["employee"]}><SearchableTickets eyebrow="Employee portal" title="My tickets" description="View approval decisions, updates, and your ticket history." employee exportLabel="Export CSV" /></RolePage>} />
        <Route path="employee/dashboard" element={<RolePage roles={["employee"]}><EmployeeDashboard /></RolePage>} />
        <Route path="employee/raise" element={<RolePage roles={["employee"]}><EmployeePortal /></RolePage>} />
        <Route path="employee/resolved" element={<RolePage roles={["employee"]}><SearchableTickets eyebrow="Employee portal" title="Resolved tickets" description="Resolved support requests belonging to your account." employee status="Resolved" /></RolePage>} />
        <Route path="knowledge" element={<RolePage roles={["employee"]}><KnowledgeBase /></RolePage>} />
        <Route path="it" element={<RolePage roles={["it_agent"]}><ITDashboard /></RolePage>} />
        <Route path="it/tickets" element={<RolePage roles={["it_agent"]}><ITTicketList /></RolePage>} />
        <Route path="it/approved-tickets" element={<RolePage roles={["it_agent"]}><ITTicketList approvalStatus="Approved" /></RolePage>} />
        <Route path="it/assigned" element={<RolePage roles={["it_agent"]}><SearchableTickets eyebrow="IT support workspace" title="My assigned tickets" description="Approved tickets assigned to your signed-in account." approvalStatus="Approved" assignedToMe /></RolePage>} />
        <Route path="it/in-progress" element={<RolePage roles={["it_agent"]}><SearchableTickets eyebrow="IT support workspace" title="In progress" description="Approved tickets currently being processed." approvalStatus="Approved" status="In Progress" /></RolePage>} />
        <Route path="it/resolved" element={<RolePage roles={["it_agent"]}><SearchableTickets eyebrow="IT support workspace" title="Resolved tickets" description="Completed approved tickets you can review." approvalStatus="Approved" status="Resolved" /></RolePage>} />
        <Route path="it/reports" element={<RolePage roles={["it_agent"]}><ReportsAndAnalytics itSupport /></RolePage>} />
        <Route path="manager" element={<RolePage roles={["manager"]}><ManagerDashboard /></RolePage>} />
        <Route path="manager/pending-approvals" element={<RolePage roles={["manager"]}><ManagerPendingApprovals /></RolePage>} />
        <Route path="manager/tickets" element={<RolePage roles={["manager"]}><ManagerTickets /></RolePage>} />
        <Route path="manager/team" element={<RolePage roles={["manager"]}><TeamOverview /></RolePage>} />
        <Route path="manager/reports" element={<RolePage roles={["manager"]}><ReportsAndAnalytics /></RolePage>} />
        <Route path="manager/sla" element={<RolePage roles={["manager"]}><SLAMonitoring /></RolePage>} />
        <Route path="manager/approval-history" element={<RolePage roles={["manager"]}><ApprovalHistory /></RolePage>} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="*" element={<HomePage />} />
      </Route>
      <Route path="*" element={user ? <HomePage /> : <Navigate to="/login" replace />} />
    </Routes>
  );
}
