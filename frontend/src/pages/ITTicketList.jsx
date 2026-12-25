import { useCallback, useEffect, useState } from "react";
import BrandPageHeader from "../components/BrandPageHeader";
import ExportTicketsButton from "../components/ExportTicketsButton";
import TicketDetails from "../components/TicketDetails";
import TicketTable from "../components/TicketTable";
import { api, errorMessage } from "../services/api";

export default function ITTicketList({ approvalStatus = "" }) {
  const [tickets, setTickets] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = approvalStatus ? { approval_status: approvalStatus } : undefined;
      const { data } = await api.get("/tickets", { params });
      setTickets(data);
      setSelected((current) => current && data.some((ticket) => ticket.id === current.id) ? current : null);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [approvalStatus]);

  useEffect(() => { loadTickets(); }, [loadTickets]);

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
    loadTickets();
  }

  const approvedOnly = approvalStatus === "Approved";
  const title = approvedOnly ? "Approved Tickets" : "All Tickets";

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader
        eyebrow="IT support workspace"
        title={title}
        description={approvedOnly
          ? "Review and process tickets approved by a manager."
          : "View all tickets, including those pending approval, approved, and rejected."}
      >
        <div className="flex flex-wrap items-center gap-2">
          <ExportTicketsButton
            params={approvalStatus ? { approval_status: approvalStatus } : undefined}
            disabled={loading || !tickets.length}
          />
          <button className="btn-secondary" type="button" onClick={loadTickets} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </BrandPageHeader>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
          <div>
            <h2 className="font-bold text-ink">Ticket register</h2>
            <p className="mt-1 text-xs text-slate-500">{tickets.length} tickets</p>
          </div>
        </div>
        {loading ? (
          <p className="px-6 py-12 text-center text-sm text-slate-500">Loading tickets…</p>
        ) : error ? null : (
          <TicketTable tickets={tickets} onSelect={openTicket} />
        )}
      </section>
      {selected && <TicketDetails ticket={selected} onTicketUpdated={updateTicket} />}
    </div>
  );
}
