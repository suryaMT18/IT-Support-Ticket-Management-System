import { useCallback, useEffect, useState } from "react";
import BrandPageHeader from "../components/BrandPageHeader";
import StatCard from "../components/StatCard";
import TicketDetails from "../components/TicketDetails";
import TicketTable from "../components/TicketTable";
import { api, errorMessage } from "../services/api";

export default function EmployeeDashboard() {
  const [tickets, setTickets] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/tickets/my");
      setTickets(data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function openTicket(ticket) {
    try {
      const { data } = await api.get(`/tickets/${ticket.id}`);
      setSelected(data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow="Employee portal" title="Dashboard" description="Your support requests and their latest status." >
        <button type="button" className="btn-secondary" onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
      </BrandPageHeader>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Total tickets" value={tickets.length} />
        <StatCard label="Pending approval" value={tickets.filter((ticket) => ticket.approval_status === "Pending").length} accent="amber" />
        <StatCard label="Approved" value={tickets.filter((ticket) => ticket.approval_status === "Approved").length} accent="green" />
        <StatCard label="In progress" value={tickets.filter((ticket) => ticket.status === "In Progress").length} accent="blue" />
        <StatCard label="Resolved" value={tickets.filter((ticket) => ticket.status === "Resolved").length} accent="green" />
      </div>
      <section className="panel overflow-hidden">
        <div className="px-5 py-4">
          <h2 className="font-bold text-ink">Recent ticket activity</h2>
        </div>
        {loading ? <p className="px-6 py-12 text-center text-sm text-slate-500">Loading activity…</p> : (
          <TicketTable tickets={[...tickets].sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at)).slice(0, 8)} compact onSelect={openTicket} />
        )}
      </section>
      {selected && <TicketDetails ticket={selected} onTicketUpdated={(ticket) => { setSelected(ticket); load(); }} />}
    </div>
  );
}
