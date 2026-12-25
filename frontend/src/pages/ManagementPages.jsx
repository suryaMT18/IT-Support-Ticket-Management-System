import { useCallback, useEffect, useState } from "react";
import BrandPageHeader from "../components/BrandPageHeader";
import DistributionChart from "../components/DistributionChart";
import StatCard from "../components/StatCard";
import TicketDetails from "../components/TicketDetails";
import TicketTable from "../components/TicketTable";
import { api, errorMessage } from "../services/api";

export function ReportsAndAnalytics({ itSupport = false }) {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/dashboard/stats");
      setStats(data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow={itSupport ? "IT support workspace" : "Manager workspace"} title="Performance reports" description="Statistics generated from actual ticket data." >
        <button type="button" className="btn-secondary" onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
      </BrandPageHeader>
      {error && <p role="alert" className="alert-error">{error}</p>}
      {loading ? <p className="panel px-6 py-12 text-center text-sm text-slate-500">Loading report…</p> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Total" value={stats?.total} />
            <StatCard label="In progress" value={stats?.statuses?.["In Progress"]} accent="blue" />
            <StatCard label="Resolved" value={stats?.statuses?.Resolved} accent="green" />
            <StatCard label="High / critical" value={(stats?.priorities?.High || 0) + (stats?.priorities?.Critical || 0)} accent="rose" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
            <DistributionChart title="Tickets by category" entries={stats?.categories} />
            <DistributionChart title="Tickets by priority" entries={stats?.priorities} />
            <DistributionChart title="Tickets by status" entries={stats?.statuses} />
            <DistributionChart title="Approval distribution" entries={stats?.approvals} />
          </div>
        </>
      )}
    </div>
  );
}

export function TeamOverview() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get("/dashboard/stats").then(({ data }) => setStats(data)).catch((requestError) => setError(errorMessage(requestError)));
  }, []);
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow="Manager workspace" title="Team overview" description="Workload information supported by ticket assignment fields." />
      {error && <p role="alert" className="alert-error">{error}</p>}
      <section className="grid gap-4 md:grid-cols-2">
        {Object.entries(stats?.teams || {}).map(([team, count]) => (
          <article className="panel p-5" key={team}>
            <p className="text-xs font-bold uppercase tracking-wide text-brand-blue">{team || "Unassigned"}</p>
            <p className="mt-3 text-3xl font-bold text-ink">{count}</p>
            <p className="mt-1 text-xs text-slate-500">Open or in-progress tickets</p>
          </article>
        ))}
      </section>
      {!stats?.teams && <p className="panel px-6 py-12 text-center text-sm text-slate-500">No team assignment data is available.</p>}
    </div>
  );
}

export function SLAMonitoring() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get("/dashboard/stats").then(({ data }) => setStats(data)).catch((requestError) => setError(errorMessage(requestError)));
  }, []);
  const breachRate = Number(stats?.sla_breach_percentage || 0).toFixed(1);
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow="Manager workspace" title="SLA monitoring" description="Monitoring based on the application's existing SLA fields and rules." />
      {error && <p role="alert" className="alert-error">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Tracked obligations" value={stats?.sla_obligations} />
        <StatCard label="Breaches" value={stats?.sla_breached_total} accent="rose" />
        <StatCard label="At risk" value={(stats?.response_sla_at_risk || 0) + (stats?.resolution_sla_at_risk || 0)} accent="amber" />
        <StatCard label="Breach rate" value={`${breachRate}%`} accent="rose" />
      </div>
      <section className="panel p-5 text-sm leading-6 text-slate-600">
        Response and resolution SLA states are calculated only where due dates and configured targets exist. This page does not estimate compliance where SLA configuration is unavailable.
      </section>
    </div>
  );
}

export function ApprovalHistory() {
  const [tickets, setTickets] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get("/tickets").then(({ data }) => setTickets(data.filter((ticket) => ["Approved", "Rejected"].includes(ticket.approval_status)))).catch((requestError) => setError(errorMessage(requestError))).finally(() => setLoading(false));
  }, []);
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow="Manager workspace" title="Approval history" description="Tickets with an approved or rejected manager decision." />
      {error && <p role="alert" className="alert-error">{error}</p>}
      <section className="panel overflow-hidden">
        {loading ? <p className="px-6 py-12 text-center text-sm text-slate-500">Loading approval history…</p> : <TicketTable tickets={tickets} onSelect={(ticket) => setSelected(ticket)} />}
      </section>
      {selected && <TicketDetails ticket={selected} />}
    </div>
  );
}
