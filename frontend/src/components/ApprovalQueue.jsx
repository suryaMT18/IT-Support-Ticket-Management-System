import { useState } from "react";

export default function ApprovalQueue({ tickets, busyId, onDecision }) {
  const [reasons, setReasons] = useState({});

  return (
    <section id="pending-approvals" className="panel scroll-mt-6 overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-wide text-brand-blue">Manager approval</p>
        <h2 className="mt-1 text-lg font-bold text-ink">Pending approvals</h2>
        <p className="mt-1 text-sm text-slate-500">Review the employee’s request and AI suggestions before opening it for IT support.</p>
      </div>
      {tickets.length ? (
        <div className="divide-y divide-slate-100">
          {tickets.map((ticket) => {
            const reason = reasons[ticket.id] || "";
            const busy = busyId === ticket.id;
            return (
              <article key={ticket.id} className="space-y-4 p-5 transition-colors hover:bg-slate-50/70 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-brand-blue">{ticket.ticket_code} · {ticket.employee_name}</p>
                    <h3 className="mt-1 text-lg font-bold text-ink">{ticket.title}</h3>
                    <p className="mt-1 break-all text-xs text-slate-500">
                      {ticket.employee_email} · Submitted {new Date(ticket.created_at).toLocaleString()}
                    </p>
                  </div>
                  <span className="rounded-full bg-warning/15 px-3 py-1 text-xs font-semibold text-[#8a641a]">Awaiting approval</span>
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Employee description</h4>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{ticket.description}</p>
                  </div>
                  <div className="rounded-2xl border border-brand-blue/15 bg-brand-light p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-brand-blue">AI triage suggestions</h4>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{ticket.ai_summary || "AI summary is unavailable; review the employee’s description."}</p>
                    <p className="mt-2 text-xs text-slate-600">
                      Category: <strong>{ticket.suggested_category || "Pending"}</strong>
                      <span className="mx-2">·</span>
                      Priority: <strong>{ticket.suggested_priority || "Pending"}</strong>
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Suggestion only; review the request before deciding.</p>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                  <div>
                    <label className="field-label" htmlFor={`approval-reason-${ticket.id}`}>Rejection reason</label>
                    <textarea
                      id={`approval-reason-${ticket.id}`}
                      className="field min-h-20"
                      value={reason}
                      onChange={(event) => setReasons((current) => ({ ...current, [ticket.id]: event.target.value }))}
                      maxLength={500}
                      placeholder="Required only when rejecting"
                    />
                  </div>
                  <button type="button" className="btn-primary" disabled={busy} onClick={() => onDecision(ticket.id, "approve")}>
                    {busy ? "Saving…" : "Approve"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary !border-error/25 !text-error hover:!bg-error/5"
                    disabled={busy || !reason.trim()}
                    onClick={() => onDecision(ticket.id, "reject", reason.trim())}
                  >
                    Reject
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="px-6 py-10 text-center text-sm text-slate-500">No tickets are waiting for approval.</p>
      )}
    </section>
  );
}
