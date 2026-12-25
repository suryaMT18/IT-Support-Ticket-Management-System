import { useCallback, useEffect, useState } from "react";
import ApprovalQueue from "../components/ApprovalQueue";
import BrandPageHeader from "../components/BrandPageHeader";
import BrandedNotice from "../components/BrandedNotice";
import DistributionChart from "../components/DistributionChart";
import StatCard from "../components/StatCard";
import TicketDetails from "../components/TicketDetails";
import TicketTable from "../components/TicketTable";
import { api, errorMessage } from "../services/api";

const initialFilters = { search: "", status: "", priority: "", category: "", team: "", assignee: "", date_from: "", date_to: "", sla_state: "" };
const categories = ["Hardware", "Software / Application", "Network", "Access / Account", "Email / Collaboration", "Security", "Other / Unknown"];
const statuses = ["Pending Manager Approval", "New", "Human Review", "Open", "Assigned", "In Progress", "On Hold", "Resolved", "Reopened", "Closed", "Cancelled", "Rejected"];
const statusFilterOptions = [...statuses, "Open,In Progress"];
const priorities = ["Critical", "High", "Medium", "Low"];
const slaStates = ["Not Started", "On Track", "At Risk", "Breached", "Met", "Paused"];

function paramsFor(filters) {
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ""));
}

function csvCell(value) {
  const text = String(value ?? "");
  const safe = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function downloadCsv(tickets) {
  const headers = ["Ticket ID", "Subject", "Requester", "Email", "Category", "Priority", "Team", "Assignee", "Status", "Approval", "Created", "Response SLA", "Resolution SLA"];
  const rows = tickets.map((ticket) => [
    ticket.ticket_code, ticket.title, ticket.employee_name, ticket.employee_email,
    ticket.category, ticket.priority, ticket.assigned_team, ticket.assigned_to,
    ticket.status, ticket.approval_status, ticket.created_at, ticket.response_sla_state, ticket.resolution_sla_state,
  ]);
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "it-support-tickets.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export default function ManagerDashboard() {
  const [filters, setFilters] = useState(initialFilters);
  const [stats, setStats] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [approvalTickets, setApprovalTickets] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [approvalBusyId, setApprovalBusyId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (currentFilters = filters) => {
    const params = paramsFor(currentFilters);
    setLoading(true);
    setError("");
    try {
      const [statsResponse, ticketsResponse, approvalsResponse] = await Promise.all([
        api.get("/dashboard/stats", { params }),
        api.get("/tickets", { params }),
        api.get("/tickets", { params: { approval_status: "Pending" } }),
      ]);
      setStats(statsResponse.data);
      setTickets(ticketsResponse.data);
      setApprovalTickets(approvalsResponse.data);
      setSelected((current) => current && ticketsResponse.data.some((ticket) => ticket.id === current.id) ? current : null);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);

  function change(event) {
    setFilters((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function drill(key, value) {
    const nextFilters = { ...filters, [key]: value };
    setFilters(nextFilters);
    load(nextFilters);
  }

  function drillTeam(team) {
    const nextFilters = { ...filters, team, status: "Open,In Progress" };
    setFilters(nextFilters);
    load(nextFilters);
  }

  async function openTicket(ticket) {
    try {
      const { data } = await api.get(`/tickets/${ticket.id}`);
      setSelected(data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }

  function updateTicket(updated) {
    setSelected(updated);
    load();
  }

  async function decideApproval(ticketId, decision, reason) {
    setApprovalBusyId(ticketId);
    setError("");
    setNotice("");
    try {
      await api.post(`/tickets/${ticketId}/approval`, { decision, reason });
      setNotice(decision === "approve"
        ? "Ticket approved and opened for IT support."
        : "Ticket rejected. The employee can see your reason in My tickets.");
      await load();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setApprovalBusyId(null);
    }
  }

  const statusCounts = stats?.statuses || {};
  const workload = ["New", "Human Review", "Open", "Assigned", "In Progress", "On Hold", "Reopened"]
    .reduce((sum, status) => sum + (statusCounts[status] || 0), 0);
  const highPriority = (stats?.priorities?.High || 0) + (stats?.priorities?.Critical || 0);
  const slaBreachPercentage = Number(stats?.sla_breach_percentage || 0).toFixed(1);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow="Service operations" title="Manager dashboard" description="Review new requests, decide approvals, and monitor live service health.">
        {stats?.generated_at && <p className="text-xs text-slate-500">Refreshed {new Date(stats.generated_at).toLocaleTimeString()}</p>}
        <button className="btn-secondary" onClick={() => load()} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
      </BrandPageHeader>
      {error && <p role="alert" className="alert-error">{error}</p>}
      {notice && <BrandedNotice kind="success" title="Manager decision">{notice}</BrandedNotice>}
      <ApprovalQueue tickets={approvalTickets} busyId={approvalBusyId} onDecision={decideApproval} />

      <section className="panel p-5">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(event) => { event.preventDefault(); load(filters); }}>
          <div className="sm:col-span-2">
            <label className="field-label" htmlFor="manager-search">Search</label>
            <input id="manager-search" name="search" className="field" value={filters.search} onChange={change} placeholder="Ticket ID, subject, requester…" />
          </div>
          <ManagerFilter name="status" label="Status" value={filters.status} options={statusFilterOptions} onChange={change} />
          <ManagerFilter name="priority" label="Priority" value={filters.priority} options={priorities} onChange={change} />
          <ManagerFilter name="category" label="Category" value={filters.category} options={categories} onChange={change} />
          <ManagerFilter name="sla_state" label="SLA state" value={filters.sla_state} options={slaStates} onChange={change} />
          <div>
            <label className="field-label" htmlFor="manager-team">Team</label>
            <input id="manager-team" name="team" className="field" value={filters.team} onChange={change} placeholder="Any team" />
          </div>
          <div>
            <label className="field-label" htmlFor="manager-assignee">Assignee email</label>
            <input id="manager-assignee" name="assignee" type="email" className="field" value={filters.assignee} onChange={change} placeholder="Any assignee" />
          </div>
          <div>
            <label className="field-label" htmlFor="manager-date-from">Created from</label>
            <input id="manager-date-from" name="date_from" type="date" className="field" value={filters.date_from} onChange={change} />
          </div>
          <div>
            <label className="field-label" htmlFor="manager-date-to">Created to</label>
            <input id="manager-date-to" name="date_to" type="date" className="field" value={filters.date_to} onChange={change} />
          </div>
          <div className="flex items-end gap-2">
            <button className="btn-primary flex-1" type="submit" disabled={loading}>{loading ? "Loading…" : "Apply filters"}</button>
            <button className="btn-secondary" type="button" onClick={() => { setFilters(initialFilters); load(initialFilters); }}>Clear</button>
          </div>
        </form>
        <p className="mt-3 text-xs text-slate-500">Counts and ticket register use the same filters. Date range uses ticket creation date.</p>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Total tickets" value={stats?.total} hint="For selected date range" />
        <StatCard label="Pending approval" value={stats?.approvals?.Pending} accent="amber" />
        <StatCard label="Approved" value={stats?.approvals?.Approved} accent="green" />
        <StatCard label="Rejected" value={stats?.approvals?.Rejected} accent="rose" />
        <StatCard label="New" value={statusCounts.New} accent="blue" />
        <StatCard label="Human review" value={statusCounts["Human Review"]} accent="amber" />
        <StatCard label="Open workload" value={workload} hint="New through reopened" accent="teal" />
        <StatCard label="In progress" value={statusCounts["In Progress"]} accent="blue" />
        <StatCard label="On hold" value={statusCounts["On Hold"]} accent="slate" />
        <StatCard label="High / critical" value={highPriority} accent="rose" />
        <StatCard label="Resolved" value={statusCounts.Resolved} accent="green" />
        <StatCard label="Closed" value={statusCounts.Closed} accent="slate" />
        <StatCard label="Response SLA breached" value={stats?.response_sla_breached} hint="Configured targets only" accent="rose" />
        <StatCard label="Resolution SLA breached" value={stats?.resolution_sla_breached} hint="Configured targets only" accent="rose" />
        <StatCard label="Response SLA at risk" value={stats?.response_sla_at_risk} hint="Configured targets only" accent="amber" />
        <StatCard label="Resolution SLA at risk" value={stats?.resolution_sla_at_risk} hint="Configured targets only" accent="amber" />
        <StatCard label="SLA breach rate" value={`${slaBreachPercentage}%`} hint={`${stats?.sla_breached_total ?? 0} of ${stats?.sla_obligations ?? 0} tracked obligations`} accent="rose" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <DistributionChart title="Tickets by status" entries={stats?.statuses} onSelect={(value) => drill("status", value)} />
        <DistributionChart title="Tickets by priority" entries={stats?.priorities} onSelect={(value) => drill("priority", value)} />
        <DistributionChart title="Tickets by category" entries={stats?.categories} onSelect={(value) => drill("category", value)} />
        <DistributionChart title="Open / in-progress by team" entries={stats?.teams} onSelect={drillTeam} />
      </div>

      <section id="all-tickets" className="panel scroll-mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-bold text-ink">Ticket register</h2>
            <p className="mt-1 text-xs text-slate-500">{stats?.total ?? 0} tickets · select a row to view history and service details</p>
          </div>
          <button className="btn-secondary !py-2" disabled={!tickets.length} onClick={() => downloadCsv(tickets)}>Export filtered CSV</button>
        </div>
        {loading ? <p className="px-6 py-12 text-center text-sm text-slate-500">Loading dashboard…</p> : (
          <TicketTable tickets={tickets} onSelect={openTicket} />
        )}
      </section>
      {selected && <TicketDetails ticket={selected} onTicketUpdated={updateTicket} />}
    </div>
  );
}

function ManagerFilter({ name, label, value, options, onChange }) {
  const allLabels = {
    Status: "All statuses",
    Priority: "All priorities",
    Category: "All categories",
    "SLA state": "All SLA states",
  };
  return (
    <div>
      <label className="field-label" htmlFor={`manager-${name}`}>{label}</label>
      <select id={`manager-${name}`} name={name} className="field" value={value} onChange={onChange}>
        <option value="">{allLabels[label]}</option>
        {options.map((option) => <option key={option} value={option}>{option === "Open,In Progress" ? "Open + In progress" : option}</option>)}
      </select>
    </div>
  );
}
