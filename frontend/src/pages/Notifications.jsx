import { useCallback, useEffect, useState } from "react";
import BrandPageHeader from "../components/BrandPageHeader";
import { api, errorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";

export default function Notifications() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const endpoint = user.role === "employee" ? "/tickets/my" : "/tickets";
      const params = user.role === "manager" ? { approval_status: "Pending" } : undefined;
      const { data } = await api.get(endpoint, { params });
      const notifications = data.slice(0, 30).map((ticket) => {
        if (user.role === "employee") {
          if (ticket.approval_status === "Rejected") return { ticket, title: "Ticket rejected", text: ticket.rejection_reason || "A manager provided a decision for this ticket.", kind: "error" };
          if (ticket.approval_status === "Approved") return { ticket, title: "Ticket approved", text: "Your request is now available for IT support processing.", kind: "success" };
          if (ticket.status === "Resolved") return { ticket, title: "Ticket resolved", text: ticket.resolution_summary || "Your support ticket has been resolved.", kind: "success" };
          if (ticket.status === "In Progress") return { ticket, title: "Work in progress", text: "An IT support agent is currently working on your ticket.", kind: "info" };
          return { ticket, title: "Ticket submitted", text: "Your request is awaiting manager approval.", kind: "info" };
        }
        if (user.role === "manager") return { ticket, title: "Approval required", text: "This ticket is awaiting your review.", kind: "warning" };
        if (ticket.assigned_to === user.email) return { ticket, title: "Ticket assigned", text: "This ticket is assigned to you.", kind: "info" };
        if (ticket.approval_status === "Approved") return { ticket, title: "Approved ticket available", text: "This ticket is available for IT support processing.", kind: "success" };
        return { ticket, title: "Ticket update", text: `Current status: ${ticket.status}.`, kind: "info" };
      });
      setItems(notifications);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow="RioDesk" title="Notifications" description="Relevant updates from your tickets and approval workflows." >
        <button type="button" className="btn-secondary" onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
      </BrandPageHeader>
      {error && <p role="alert" className="alert-error">{error}</p>}
      {loading ? <p className="panel px-6 py-12 text-center text-sm text-slate-500">Loading notifications…</p> : (
        <section className="panel divide-y divide-slate-100 overflow-hidden">
          {items.length ? items.map(({ ticket, title, text, kind }) => (
            <article key={ticket.id} className="flex gap-3 px-5 py-4 sm:px-6">
              <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${kind === "error" ? "bg-error" : kind === "warning" ? "bg-warning" : kind === "success" ? "bg-success" : "bg-brand-blue"}`} aria-hidden="true" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold text-ink">{title}</h2>
                  <span className="text-xs font-semibold text-brand-blue">{ticket.ticket_code}</span>
                </div>
                <p className="mt-1 break-words text-sm text-slate-600">{text}</p>
                <p className="mt-2 text-xs text-slate-400">{ticket.updated_at ? new Date(ticket.updated_at).toLocaleString() : ""}</p>
              </div>
            </article>
          )) : <p className="px-6 py-12 text-center text-sm text-slate-500">No new notifications.</p>}
        </section>
      )}
    </div>
  );
}
