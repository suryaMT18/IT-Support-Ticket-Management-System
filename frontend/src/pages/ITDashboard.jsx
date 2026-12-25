import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import BrandPageHeader from "../components/BrandPageHeader";
import StatCard from "../components/StatCard";
import TicketDetails from "../components/TicketDetails";
import TicketTable from "../components/TicketTable";
import { api, errorMessage } from "../services/api";

const initialFilters = { search: "", status: "", priority: "", category: "", team: "", assignee: "", date_from: "", date_to: "" };
const categories = ["Hardware", "Software / Application", "Network", "Access / Account", "Email / Collaboration", "Security", "Other / Unknown"];
const statuses = ["Pending Manager Approval", "New", "Human Review", "Open", "Assigned", "In Progress", "On Hold", "Resolved", "Reopened", "Closed", "Cancelled", "Rejected"];
const priorities = ["Critical", "High", "Medium", "Low"];

function filterParams(filters) {
  return Object.fromEntries(Object.entries(filters).filter(([key, value]) => key !== "approval" && value !== ""));
}

export default function ITDashboard() {
  const [searchParams] = useSearchParams();
  const approvalFromUrl = searchParams.get("approval") || "";
  const [filters, setFilters] = useState(() => ({ ...initialFilters, approval: approvalFromUrl }));
  const [tickets, setTickets] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastRefresh, setLastRefresh] = useState(null);

  const loadTickets = useCallback(async (currentFilters = filters) => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/tickets", { params: filterParams(currentFilters) });
      const visibleTickets = currentFilters.approval ? data.filter((ticket) => ticket.approval_status === currentFilters.approval) : data;
      setTickets(visibleTickets);
      setLastRefresh(new Date());
      setSelected((current) => current && visibleTickets.some((ticket) => ticket.id === current.id) ? current : null);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { loadTickets(); }, [loadTickets]);
  useEffect(() => {
    setFilters((current) => current.approval === approvalFromUrl ? current : { ...current, approval: approvalFromUrl });
  }, [approvalFromUrl]);

  function change(event) {
    setFilters((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function openTicket(ticket) {
    try {
      const { data } = await api.get(`/tickets/${ticket.id}`);
      setSelected(data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }

  function updated(ticket) {
    setSelected(ticket);
    loadTickets();
  }

  const humanReviewCount = tickets.filter((ticket) => ticket.status === "Human Review").length;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow="IT support workspace" title="Support queue" description="Review approved requests, assign work, and record resolution updates. Pending and rejected tickets are visible but cannot be processed." >
        <p className="text-xs text-slate-500">{lastRefresh ? `Updated ${lastRefresh.toLocaleTimeString()}` : "Loading queue"}</p>
      </BrandPageHeader>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total tickets" value={tickets.length} hint={filters.approval ? "Approved tickets" : "Current filtered queue"} />
        <StatCard label="Human review" value={humanReviewCount} hint="Manual triage required" accent="amber" />
        <StatCard label="Awaiting manager approval" value={tickets.filter((ticket) => ticket.approval_status === "Pending").length} accent="amber" />
        <StatCard label="Approved / open" value={tickets.filter((ticket) => ticket.approval_status === "Approved" && ticket.status === "Open").length} hint="Ready for support" accent="blue" />
        <StatCard label="In progress" value={tickets.filter((ticket) => ticket.status === "In Progress").length} hint="Actively being worked" accent="blue" />
        <StatCard label="Resolved" value={tickets.filter((ticket) => ticket.status === "Resolved").length} accent="green" />
        <StatCard label="Rejected" value={tickets.filter((ticket) => ticket.approval_status === "Rejected").length} accent="rose" />
        <StatCard label="Critical / high" value={tickets.filter((ticket) => ["Critical", "High"].includes(ticket.priority)).length} hint="Elevated priority" accent="rose" />
      </div>

      <section className="panel p-5">
        <form
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          onSubmit={(event) => { event.preventDefault(); loadTickets(filters); }}
        >
          <div className="sm:col-span-2">
            <label className="field-label" htmlFor="it-search">Search</label>
            <input id="it-search" name="search" className="field" value={filters.search} onChange={change} placeholder="Ticket ID, subject, requester…" />
          </div>
          <FilterSelect name="status" value={filters.status} onChange={change} label="Status" options={statuses} />
          <FilterSelect name="priority" value={filters.priority} onChange={change} label="Priority" options={priorities} />
          <FilterSelect name="category" value={filters.category} onChange={change} label="Category" options={categories} />
          <div>
            <label className="field-label" htmlFor="it-team">Team</label>
            <input id="it-team" name="team" className="field" value={filters.team} onChange={change} placeholder="Any team" />
          </div>
          <div>
            <label className="field-label" htmlFor="it-assignee">Assignee email</label>
            <input id="it-assignee" name="assignee" type="email" className="field" value={filters.assignee} onChange={change} placeholder="Any assignee" />
          </div>
          <div>
            <label className="field-label" htmlFor="it-date-from">Created from</label>
            <input id="it-date-from" name="date_from" type="date" className="field" value={filters.date_from} onChange={change} />
          </div>
          <div>
            <label className="field-label" htmlFor="it-date-to">Created to</label>
            <input id="it-date-to" name="date_to" type="date" className="field" value={filters.date_to} onChange={change} />
          </div>
          <div className="flex items-end gap-2">
            <button className="btn-primary flex-1" type="submit" disabled={loading}>{loading ? "Loading…" : "Apply filters"}</button>
            <button
              className="btn-secondary"
              type="button"
              onClick={() => {
                const cleared = { ...initialFilters, approval: approvalFromUrl };
                setFilters(cleared);
                loadTickets(cleared);
              }}
            >Clear</button>
          </div>
        </form>
      </section>

      <section id="all-tickets" className="panel overflow-hidden scroll-mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-bold text-ink">Ticket register</h2>
            <p className="mt-1 text-xs text-slate-500">Select a row to review details, AI suggestions, assignment, and history.</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{tickets.length} results</span>
        </div>
        {loading ? <p className="px-6 py-12 text-center text-sm text-slate-500">Loading support queue…</p> : (
          <TicketTable tickets={tickets} onSelect={openTicket} />
        )}
      </section>
      {selected && <TicketDetails ticket={selected} onTicketUpdated={updated} />}
    </div>
  );
}

function FilterSelect({ name, label, options, value, onChange }) {
  const allLabel = { Status: "All statuses", Priority: "All priorities", Category: "All categories" }[label];
  return (
    <div>
      <label className="field-label" htmlFor={`it-${name}`}>{label}</label>
      <select id={`it-${name}`} name={name} className="field" value={value} onChange={onChange}>
        <option value="">{allLabel}</option>
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
    </div>
  );
}
