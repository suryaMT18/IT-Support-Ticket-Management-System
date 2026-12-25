import { useCallback, useEffect, useState } from "react";
import BrandPageHeader from "../components/BrandPageHeader";
import TicketDetails from "../components/TicketDetails";
import TicketForm from "../components/TicketForm";
import TicketTable from "../components/TicketTable";
import { api, errorMessage } from "../services/api";

export default function EmployeePortal() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);

  const loadTickets = useCallback(async () => {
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
    setTickets((current) => current.map((ticket) => ticket.id === updated.id ? updated : ticket));
    loadTickets();
  }

  return (
    <div className="mx-auto max-w-7xl space-y-7 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow="Employee portal" title="How can we help?" description="Send a request to Mouri Tech IT and follow its approval and support progress." />
      {error && <p role="alert" className="alert-error">{error}</p>}
      <div className="grid items-start gap-7 xl:grid-cols-[1.05fr_0.95fr]">
        <TicketForm onCreated={() => { setSelected(null); loadTickets(); }} />
        <section className="panel overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-5 sm:px-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-brand-blue">Your requests</p>
              <h2 className="mt-1 text-xl font-bold text-ink">Recent tickets</h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{tickets.length} total</span>
              <button className="btn-secondary !px-3 !py-2 text-xs" onClick={loadTickets} disabled={loading}>Refresh</button>
            </div>
          </div>
          {loading ? <p className="px-6 py-10 text-center text-sm text-slate-500">Loading your tickets…</p> : (
            <TicketTable tickets={tickets.slice(0, 5)} compact onSelect={openTicket} />
          )}
        </section>
      </div>
      {selected && <TicketDetails ticket={selected} onTicketUpdated={updateTicket} onClose={() => setSelected(null)} />}
    </div>
  );
}
