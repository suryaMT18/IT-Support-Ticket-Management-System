import { useCallback, useEffect, useState } from "react";
import BrandPageHeader from "../components/BrandPageHeader";
import ExportTicketsButton from "../components/ExportTicketsButton";
import TicketDetails from "../components/TicketDetails";
import TicketTable from "../components/TicketTable";
import { api, errorMessage } from "../services/api";

export default function MyTickets() {
  const [tickets, setTickets] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const { data } = await api.get("/tickets/my");
      setTickets(data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function selectTicket(ticket) {
    try {
      const { data } = await api.get(`/tickets/${ticket.id}`);
      setSelected(data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }

  function updateTicket(updated) {
    setSelected(updated);
    setTickets((current) => current.map((ticket) => ticket.id === updated.id ? updated : ticket));
    load();
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow="Employee portal" title="My tickets" description="View approval decisions, updates, and your ticket history.">
        <div className="flex flex-wrap items-center gap-2">
          <ExportTicketsButton disabled={loading || !tickets.length} />
          <button className="btn-secondary !py-2" onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
        </div>
      </BrandPageHeader>
      {error && <p role="alert" className="alert-error">{error}</p>}
      <section className="panel overflow-hidden">
        {loading ? <p className="px-6 py-12 text-center text-sm text-slate-500">Loading your tickets…</p> : (
          <TicketTable tickets={tickets} compact onSelect={selectTicket} />
        )}
      </section>
      {selected && <TicketDetails ticket={selected} onTicketUpdated={updateTicket} />}
    </div>
  );
}
