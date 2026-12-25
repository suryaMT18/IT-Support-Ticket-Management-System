import { useCallback, useEffect, useState } from "react";
import BrandPageHeader from "../components/BrandPageHeader";
import TicketDetails from "../components/TicketDetails";
import TicketTable from "../components/TicketTable";
import { api, errorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";

export default function SearchableTickets({
  eyebrow,
  title,
  description,
  employee = false,
  approvalStatus = "",
  status = "",
  assignedToMe = false,
  exportLabel = "",
}) {
  const { user } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [category, setCategory] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (status) params.status = status;
      if (assignedToMe) params.assignee = user.email;
      if (search) params.search = search;
      if (priority) params.priority = priority;
      if (category) params.category = category;
      const endpoint = employee ? "/tickets/my" : "/tickets";
      if (approvalStatus) params.approval_status = approvalStatus;
      const { data } = await api.get(endpoint, { params });
      setTickets(data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [approvalStatus, assignedToMe, category, employee, priority, search, status, user.email]);

  useEffect(() => { load(); }, [load]);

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
    load();
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow={eyebrow} title={title} description={description}>
        {exportLabel && (
          <button type="button" className="btn-secondary" onClick={async () => {
            const response = await api.get("/tickets/export", { params: approvalStatus ? { approval_status: approvalStatus } : undefined, responseType: "blob" });
            const url = URL.createObjectURL(response.data);
            const link = document.createElement("a");
            link.href = url;
            link.download = "riodesk-tickets.csv";
            link.click();
            URL.revokeObjectURL(url);
          }}>{exportLabel}</button>
        )}
        <button type="button" className="btn-secondary" onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
      </BrandPageHeader>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <section className="panel p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_12rem_14rem]">
          <div>
            <label className="field-label" htmlFor="ticket-search">Search tickets</label>
            <input id="ticket-search" className="field" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ticket ID or subject" />
          </div>
          <div>
            <label className="field-label" htmlFor="ticket-priority">Priority</label>
            <select id="ticket-priority" className="field" value={priority} onChange={(event) => setPriority(event.target.value)}>
              <option value="">All priorities</option>
              {["Critical", "High", "Medium", "Low"].map((value) => <option key={value}>{value}</option>)}
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="ticket-category">Category</label>
            <select id="ticket-category" className="field" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {["Hardware", "Software / Application", "Network", "Access / Account", "Email / Collaboration", "Security", "Other / Unknown"].map((value) => <option key={value}>{value}</option>)}
            </select>
          </div>
        </div>
      </section>
      <section className="panel overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4">
          <h2 className="font-bold text-ink">Ticket register</h2>
          <span className="text-xs font-semibold text-slate-500">{tickets.length} tickets</span>
        </div>
        {loading ? <p className="px-6 py-12 text-center text-sm text-slate-500">Loading tickets…</p> : (
          <TicketTable tickets={tickets} compact={employee} onSelect={openTicket} />
        )}
      </section>
      {selected && <TicketDetails ticket={selected} onTicketUpdated={updated} />}
    </div>
  );
}
