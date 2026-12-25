import { useEffect, useState } from "react";
import BrandedNotice from "./BrandedNotice";
import { ApprovalBadge } from "./TicketBadges";
import { useAuth } from "../context/AuthContext";
import { api, errorMessage } from "../services/api";

const categories = [
  "Hardware",
  "Software / Application",
  "Network",
  "Access / Account",
  "Email / Collaboration",
  "Security",
  "Other / Unknown",
];
const priorities = ["Critical", "High", "Medium", "Low"];
const teams = [
  "Hardware Support",
  "Application Support",
  "Network Support",
  "Access Management",
  "Messaging & Collaboration Support",
  "Security Operations / Human Review",
  "General IT / Human Review",
];
const nextStatuses = {
  New: ["Human Review", "Open", "Cancelled"],
  "Human Review": ["Open", "Assigned", "Cancelled"],
  Open: ["Assigned", "In Progress", "On Hold", "Cancelled"],
  Assigned: ["In Progress", "Open", "On Hold", "Cancelled"],
  "In Progress": ["On Hold", "Resolved", "Open"],
  "On Hold": ["In Progress", "Open", "Cancelled"],
  Resolved: ["Closed", "Reopened"],
  Reopened: ["Open", "Assigned", "In Progress"],
  Closed: ["Reopened"],
  Cancelled: [],
};

function dateTime(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function SlaBadge({ label, value }) {
  const colors = {
    Breached: "bg-error/10 text-error",
    "At Risk": "bg-warning/15 text-[#8a641a]",
    "On Track": "bg-success/10 text-success",
    Met: "bg-success/10 text-success",
    Paused: "bg-slate-100 text-slate-700",
    "Not Started": "bg-slate-100 text-slate-500",
  };
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs">
      <span className="text-slate-500">{label}</span>
      <span className={`rounded-full px-2 py-0.5 font-semibold ${colors[value] || colors["Not Started"]}`}>{value}</span>
    </span>
  );
}

export default function TicketDetails({ ticket, onTicketUpdated, onClose }) {
  const { user } = useAuth();
  const isStaff = user.role === "it_agent";
  const canProcess = isStaff && ticket.approval_status === "Approved";
  const canComment = canProcess || (user.role === "employee" && !["Closed", "Cancelled"].includes(ticket.status));
  const [form, setForm] = useState({});
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setForm({
      category: ticket.category || "",
      priority: ticket.priority,
      assigned_team: ticket.assigned_team,
      assigned_to: ticket.assigned_to || "",
      status: ticket.status,
      resolution_summary: ticket.resolution_summary || "",
    });
  }, [ticket.id, ticket.category, ticket.priority, ticket.assigned_team, ticket.assigned_to, ticket.status, ticket.resolution_summary]);

  useEffect(() => {
    setReason("");
    setError("");
    setNotice("");
  }, [ticket.id]);

  function change(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function refreshTicket() {
    const { data } = await api.get(`/tickets/${ticket.id}`);
    onTicketUpdated(data);
  }

  async function saveUpdates(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const payload = {};
    for (const key of ["category", "priority", "assigned_team", "status", "resolution_summary"]) {
      const next = form[key] || null;
      if (next !== (ticket[key] || null)) payload[key] = next;
    }
    if (form.assigned_to !== (ticket.assigned_to || "")) payload.assigned_to = form.assigned_to || null;
    if (reason.trim()) payload.reason = reason.trim();
    try {
      if (Object.keys(payload).length === 0) {
        setNotice("No changes to save.");
        return;
      }
      const { data } = await api.put(`/tickets/${ticket.id}`, payload);
      onTicketUpdated(data);
      setNotice("Ticket updated and change history recorded.");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function changeEmployeeStatus(status) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.put(`/tickets/${ticket.id}`, {
        status,
        ...(status === "Reopened" ? { reason: reason.trim() } : {}),
      });
      await refreshTicket();
      setReason("");
      setNotice(status === "Closed" ? "Resolution confirmed. Thank you." : "Reopen request sent to IT.");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function sendComment(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.post(`/tickets/${ticket.id}/comments`, { body: comment, visibility });
      setComment("");
      await refreshTicket();
      setNotice(visibility === "internal" ? "Internal note added." : "Reply added to the ticket.");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  const teamOptions = [...new Set([...teams, ticket.assigned_team])];
  const history = ticket.history || [];

  return (
    <section className="panel overflow-hidden">
      <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-brand-blue">{ticket.ticket_code}</p>
          <h2 className="mt-1 text-xl font-bold text-ink">{ticket.title}</h2>
          <p className="mt-1 text-xs text-slate-500">Submitted {dateTime(ticket.created_at)} by {ticket.employee_name}</p>
        </div>
        {onClose && <button className="btn-secondary !px-3 !py-1.5" onClick={onClose} aria-label="Close ticket details">Close</button>}
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        {error && <p role="alert" className="alert-error">{error}</p>}
        {notice && <BrandedNotice kind="success" title="Ticket update">{notice}</BrandedNotice>}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-slate-600">Manager approval:</span>
          <ApprovalBadge value={ticket.approval_status} />
          {ticket.approved_at && <span className="text-xs text-slate-500">Approved {dateTime(ticket.approved_at)}</span>}
        </div>
        {ticket.approval_status === "Rejected" && (
          <BrandedNotice kind="error" title="Manager decision · ticket rejected">
            {ticket.rejection_reason || "The manager rejected this request."}
          </BrandedNotice>
        )}
        {isStaff && ticket.approval_status === "Pending" && (
          <BrandedNotice kind="warning" title="Awaiting manager approval">
            You can review this request, but assignment and support actions are disabled until a manager approves it.
          </BrandedNotice>
        )}
        <div className="flex flex-wrap gap-2">
          <SlaBadge label="Response SLA" value={ticket.response_sla_state} />
          <SlaBadge label="Resolution SLA" value={ticket.resolution_sla_state} />
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <div>
            <h3 className="text-sm font-bold text-ink">Issue description</h3>
            <p className="mt-2 whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">{ticket.description}</p>
            {ticket.affected_service && <p className="mt-2 text-xs text-slate-500">Affected service/device: {ticket.affected_service}</p>}
            {ticket.resolution_summary && (
              <div className="mt-4 rounded-xl border border-success/20 bg-success/5 p-4">
                <h3 className="text-sm font-bold text-success">Resolution summary</h3>
                <p className="mt-1 text-sm leading-6 text-success">{ticket.resolution_summary}</p>
              </div>
            )}
          </div>
          <aside className="rounded-2xl border border-brand-blue/15 bg-brand-light p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-ink">AI triage suggestion</h3>
              <span className="rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-brand-blue">{ticket.ai_status}</span>
            </div>
            {ticket.ai_summary ? (
              <>
                <p className="mt-3 text-sm leading-6 text-slate-700">{ticket.ai_summary}</p>
                <dl className="mt-4 space-y-2 text-xs">
                  <div className="flex justify-between gap-3"><dt className="text-slate-500">Suggested category</dt><dd className="font-semibold text-slate-700">{ticket.suggested_category || "Pending"}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-slate-500">Suggested priority</dt><dd className="font-semibold text-slate-700">{ticket.suggested_priority || "Pending"}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-slate-500">Confidence</dt><dd className="font-semibold text-slate-700">{ticket.ai_confidence == null ? "—" : `${Math.round(ticket.ai_confidence * 100)}%`}</dd></div>
                  <div className="pt-1 text-slate-600"><dt className="mb-1 font-semibold">Rationale</dt><dd>{ticket.ai_rationale}</dd></div>
                </dl>
                {!!ticket.ai_risk_flags?.length && (
                  <p className="mt-3 rounded-lg bg-error/10 px-3 py-2 text-xs font-semibold text-error">
                    Human review flag: {ticket.ai_risk_flags.join(", ").replaceAll("_", " ")}
                  </p>
                )}
                {ticket.ai_clarification_question && <p className="mt-3 text-xs text-slate-600">Suggested clarification: {ticket.ai_clarification_question}</p>}
              </>
            ) : (
              <p className="mt-3 text-sm leading-6 text-slate-600">
                {ticket.ai_status === "Unavailable"
                  ? "AI triage was unavailable. This ticket is awaiting manager approval for manual review."
                  : "Analysis is pending. The ticket is saved and awaiting manager approval."}
              </p>
            )}
            <p className="mt-3 text-[11px] text-slate-500">AI output is a recommendation; authorised staff make the final decision.</p>
          </aside>
        </div>

        {canProcess ? (
          <form onSubmit={saveUpdates} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="mb-4">
              <h3 className="text-sm font-bold text-ink">Support actions</h3>
              <p className="mt-1 text-xs text-slate-500">Category, priority, and assignment changes need a reason for the audit history.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="field-label" htmlFor="detail-category">Category</label>
                <select id="detail-category" name="category" className="field" value={form.category || ""} onChange={change}>
                  <option value="">Unclassified</option>
                  {categories.map((value) => <option key={value}>{value}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="detail-priority">Priority</label>
                <select id="detail-priority" name="priority" className="field" value={form.priority || "Medium"} onChange={change}>
                  {priorities.map((value) => <option key={value}>{value}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="detail-status">Status</label>
                <select id="detail-status" name="status" className="field" value={form.status || ticket.status} onChange={change}>
                  <option value={ticket.status}>{ticket.status}</option>
                  {(nextStatuses[ticket.status] || []).map((value) => <option key={value}>{value}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="detail-team">Assigned team</label>
                <select id="detail-team" name="assigned_team" className="field" value={form.assigned_team || ""} onChange={change}>
                  {teamOptions.map((value) => <option key={value}>{value}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="detail-assignee">Assigned agent email</label>
                <input id="detail-assignee" name="assigned_to" type="email" className="field" value={form.assigned_to || ""} onChange={change} placeholder="agent@example.com" />
              </div>
              {form.status === "Resolved" && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="field-label" htmlFor="detail-resolution">Resolution summary <span className="text-error">*</span></label>
                  <textarea id="detail-resolution" name="resolution_summary" className="field min-h-20" minLength={10} maxLength={2000} value={form.resolution_summary || ""} onChange={change} placeholder="Describe what was done and the outcome." />
                </div>
              )}
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="field-label" htmlFor="detail-reason">Reason for changes</label>
                <input id="detail-reason" className="field" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} placeholder="Required for category, priority, or assignment changes" />
              </div>
            </div>
            <button type="submit" className="btn-primary mt-4" disabled={busy}>{busy ? "Saving…" : "Save support changes"}</button>
          </form>
        ) : user.role === "employee" && (ticket.status === "Resolved" || ticket.status === "Closed") ? (
          <div className="rounded-2xl border border-success/20 bg-success/5 p-4">
            <h3 className="text-sm font-bold text-ink">Was this issue resolved?</h3>
            <div className="mt-3 max-w-xl">
              <label className="field-label" htmlFor="reopen-reason">Reason if requesting a reopen</label>
              <input id="reopen-reason" className="field" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} placeholder="Tell IT why the issue is still happening" />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn-primary" disabled={busy || ticket.status === "Closed"} onClick={() => changeEmployeeStatus("Closed")}>Confirm resolution</button>
              <button className="btn-secondary" disabled={busy} onClick={() => changeEmployeeStatus("Reopened")}>Request reopening</button>
            </div>
            {ticket.status === "Closed" && <p className="mt-2 text-xs text-slate-500">This ticket is closed. Requesting a reopen records your reason for IT.</p>}
          </div>
        ) : null}

        {canComment && (
          <form onSubmit={sendComment} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">{isStaff ? "Add a reply or internal note" : "Add a clarification"}</h3>
              {isStaff && (
                <select className="field !w-auto !py-1.5 text-xs" value={visibility} onChange={(event) => setVisibility(event.target.value)} aria-label="Reply visibility">
                  <option value="public">Visible to employee</option>
                  <option value="internal">Internal note</option>
                </select>
              )}
            </div>
            <textarea className="field mt-3 min-h-20" value={comment} onChange={(event) => setComment(event.target.value)} minLength={1} maxLength={4000} placeholder={visibility === "internal" ? "Only authorised IT staff can see this note." : "Add information or ask a question about this ticket."} required />
            <button className="btn-secondary mt-3" type="submit" disabled={busy || !comment.trim()}>{busy ? "Sending…" : visibility === "internal" ? "Add internal note" : "Post reply"}</button>
          </form>
        )}

        <div>
          <h3 className="text-sm font-bold text-ink">Activity</h3>
          {history.length ? (
            <ol className="mt-3 space-y-3">
              {history.map((event) => (
                <li key={event.id} className="flex gap-3">
                  <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${event.visibility === "internal" ? "bg-amber-500" : "bg-brand-sky"}`} />
                  <div className="min-w-0 flex-1 rounded-xl bg-slate-50 px-3.5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <p className="text-xs font-semibold text-slate-700">{event.actor_name} · {event.action.replaceAll("_", " ")}</p>
                      <time className="text-[11px] text-slate-400">{dateTime(event.created_at)}</time>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-5 text-slate-600">{event.details}</p>
                    {event.visibility === "internal" && <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-amber-700">Internal only</p>}
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="mt-3 text-sm text-slate-500">No activity recorded yet.</p>}
        </div>
      </div>
    </section>
  );
}
