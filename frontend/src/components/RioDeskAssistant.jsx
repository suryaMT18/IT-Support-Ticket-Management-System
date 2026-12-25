import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";

const CATEGORIES = [
  "Hardware",
  "Software / Application",
  "Network",
  "Access / Account",
  "Email / Collaboration",
  "Security",
  "Other / Unknown",
];
const IMPACTS = ["Single user", "Multiple users", "Team", "Department", "Business-wide"];
const URGENCIES = ["Critical", "High", "Medium", "Low"];

function ticketFormFromPreview(preview) {
  return {
    title: preview.title || "",
    description: preview.description || "",
    category_hint: CATEGORIES.includes(preview.category_hint || preview.category)
      ? (preview.category_hint || preview.category)
      : "",
    affected_service: preview.affected_service || "",
    impact: preview.impact || "Single user",
    urgency: preview.urgency || "Medium",
    contact_method: preview.contact_method || "Email",
  };
}

function chatErrorMessage(error, action) {
  const status = error.response?.status;
  const detail = error.response?.data?.detail;
  if (status === 401) return "Your session has expired. Sign in again to continue.";
  if (status === 403) return "Your account is not allowed to make that change.";
  if (status === 404) return "This conversation or action is no longer available. Start a new request.";
  if (status === 409) return "This action is already being processed or the ticket changed. Check the ticket before trying again.";
  if (status === 422) return typeof detail === "string" ? detail : "Please check the ticket details and try again.";
  if (status === 503) return typeof detail === "string"
    ? detail
    : "RioDesk Assistant is temporarily unavailable. Please try again shortly.";
  if (status === 500) return "RioDesk Assistant could not complete that request. Please try again.";
  if (!error.response) return "Unable to connect to RioDesk. Please check your connection and try again.";
  if (error.code === "ECONNABORTED") {
    return action === "confirm"
      ? "We could not confirm the result. Check My Tickets before trying again; the submission may have completed."
      : "RioDesk Assistant is taking longer than expected. Please try again.";
  }
  return "RioDesk Assistant could not complete that request. Please try again.";
}

function AssistantIcon({ className = "h-5 w-5" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 3.5a8.5 8.5 0 0 0-7.1 13.2L4 21l4.5-1a8.5 8.5 0 1 0 3.5-16.5Z" />
      <path d="M8.5 11h.01M12 11h.01M15.5 11h.01M9 14.5c.8.7 1.8 1 3 1s2.2-.3 3-1" />
    </svg>
  );
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function TicketCard({ ticket }) {
  const fields = [
    ["Approval", ticket.approval_status],
    ["Status", ticket.status],
    ["Category", ticket.category || "Pending"],
    ["Priority", ticket.priority],
    ["Team", ticket.assigned_team || "Unassigned"],
    ["Agent", ticket.assigned_to || "Not assigned"],
    ["Created", formatDate(ticket.created_at)],
    ["Updated", formatDate(ticket.updated_at)],
  ];
  return (
    <article className="mt-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-sm">
      <p className="font-bold text-brand-blue">{ticket.ticket_code}</p>
      <p className="mt-1 break-words font-semibold text-ink">{ticket.title || ticket.subject}</p>
      {ticket.employee_name && <p className="mt-1 break-words text-slate-500">{ticket.employee_name}</p>}
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100 pt-2">
        {fields.map(([label, value]) => value && (
          <div key={label} className="min-w-0">
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
            <dd className="mt-0.5 break-words font-medium text-slate-700">{value}</dd>
          </div>
        ))}
      </dl>
      {ticket.description && <p className="mt-3 whitespace-pre-wrap break-words border-t border-slate-100 pt-2 text-slate-600">{ticket.description}</p>}
      {ticket.ai_summary && <p className="mt-2 rounded-lg bg-brand-light p-2 text-slate-700"><span className="font-semibold">AI summary: </span>{ticket.ai_summary}</p>}
    </article>
  );
}

function StatisticsCard({ stats }) {
  return (
    <dl className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-sm">
      <Statistic label="Total tickets" value={stats.total} />
      <Statistic label="Pending" value={stats.approvals?.Pending} />
      <Statistic label="Approved" value={stats.approvals?.Approved} />
      <Statistic label="Rejected" value={stats.approvals?.Rejected} />
    </dl>
  );
}

function Statistic({ label, value }) {
  return (
    <div className="rounded-lg bg-page p-2">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-1 text-base font-bold text-ink">{value ?? 0}</dd>
    </div>
  );
}

function ActionPreview({ preview, onConfirm, onCancel, busy }) {
  const label = {
    approve_ticket: "Approve ticket",
    reject_ticket: "Reject ticket",
    update_ticket: "Ticket update",
  }[preview.type] || "Confirm action";

  return (
    <section className="mt-2 rounded-xl border border-brand-blue/20 bg-brand-light/60 p-3 text-xs">
      <p className="font-bold text-brand-blue">{label} · review before confirming</p>
      {preview.type === "update_ticket" ? (
        <>
          <p className="mt-2 font-semibold text-ink">{preview.ticket_code} · {preview.title}</p>
          <p className="mt-1 text-slate-600">Current status: {preview.current_status} · priority: {preview.current_priority}</p>
          <dl className="mt-2 space-y-2">
            {Object.entries(preview.changes || {}).map(([key, value]) => (
              <PreviewField key={key} label={key.replaceAll("_", " ")} value={value} />
            ))}
          </dl>
        </>
      ) : (
        <>
          <p className="mt-2 font-semibold text-ink">{preview.ticket_code} · {preview.title}</p>
          <p className="mt-1 text-slate-600">Current approval: {preview.expected_approval_status}</p>
          {preview.reason && <p className="mt-2 whitespace-pre-wrap text-slate-600"><span className="font-semibold">Reason: </span>{preview.reason}</p>}
        </>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn-primary !px-3 !py-2 text-xs" onClick={onConfirm} disabled={busy}>
          {busy ? "Working…" : "Confirm"}
        </button>
        <button type="button" className="btn-secondary !px-3 !py-2 text-xs" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </section>
  );
}

function TicketPreviewCard({ actionId, preview, onConfirm, onCancel, onSave, busy }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(() => ticketFormFromPreview(preview));
  const prefix = `chat-ticket-${actionId}`;

  useEffect(() => {
    setForm(ticketFormFromPreview(preview));
    setEditing(false);
  }, [preview]);

  function change(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function save(event) {
    event.preventDefault();
    onSave({
      ...form,
      title: form.title.trim(),
      description: form.description.trim(),
      category_hint: form.category_hint || null,
      affected_service: form.affected_service.trim() || null,
    });
  }

  const priorityClass = ["Critical", "High"].includes(preview.priority)
    ? "bg-error/10 text-error"
    : preview.priority === "Medium"
      ? "bg-warning/10 text-warning"
      : "bg-slate-100 text-slate-600";

  return (
    <section className="rounded-2xl border border-brand-blue/20 bg-white p-4 text-sm shadow-panel">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-brand-blue">Ticket preview</p>
          <h3 className="mt-1 break-words font-bold text-ink">{preview.title}</h3>
        </div>
        <span className="rounded-full bg-brand-light px-2.5 py-1 text-xs font-semibold text-brand-blue">
          Awaiting your confirmation
        </span>
      </div>

      {editing ? (
        <form className="mt-4 space-y-3" onSubmit={save}>
          <div>
            <label className="field-label" htmlFor={`${prefix}-title`}>Subject</label>
            <input
              id={`${prefix}-title`}
              name="title"
              className="field"
              minLength={5}
              maxLength={150}
              required
              value={form.title}
              onChange={change}
            />
          </div>
          <div>
            <label className="field-label" htmlFor={`${prefix}-description`}>Issue description</label>
            <textarea
              id={`${prefix}-description`}
              name="description"
              className="field min-h-24 resize-y"
              minLength={10}
              maxLength={5000}
              required
              value={form.description}
              onChange={change}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor={`${prefix}-category`}>Category</label>
              <select id={`${prefix}-category`} name="category_hint" className="field" value={form.category_hint} onChange={change}>
                <option value="">Use AI suggestion</option>
                {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor={`${prefix}-service`}>Affected device or service</label>
              <input
                id={`${prefix}-service`}
                name="affected_service"
                className="field"
                maxLength={160}
                value={form.affected_service}
                onChange={change}
              />
            </div>
            <div>
              <label className="field-label" htmlFor={`${prefix}-impact`}>Who is affected?</label>
              <select id={`${prefix}-impact`} name="impact" className="field" value={form.impact} onChange={change}>
                {IMPACTS.map((impact) => <option key={impact}>{impact}</option>)}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor={`${prefix}-urgency`}>Urgency</label>
              <select id={`${prefix}-urgency`} name="urgency" className="field" value={form.urgency} onChange={change}>
                {URGENCIES.map((urgency) => <option key={urgency}>{urgency}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="field-label" htmlFor={`${prefix}-contact`}>Preferred contact</label>
              <select id={`${prefix}-contact`} name="contact_method" className="field" value={form.contact_method} onChange={change}>
                <option>Email</option>
                <option>Phone</option>
                <option>Chat</option>
              </select>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            <button type="submit" className="btn-primary !px-3 !py-2 text-xs" disabled={busy}>
              {busy ? "Updating…" : "Save changes"}
            </button>
            <button type="button" className="btn-secondary !px-3 !py-2 text-xs" onClick={() => setEditing(false)} disabled={busy}>
              Back to preview
            </button>
            <button type="button" className="btn-secondary !px-3 !py-2 text-xs text-error" onClick={onCancel} disabled={busy}>
              Cancel ticket
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-page px-3 py-2.5 leading-5 text-slate-700">
            {preview.description}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-full bg-brand-light px-2.5 py-1 text-xs font-semibold text-brand-blue">
              {preview.category || "Category pending AI review"}
            </span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${priorityClass}`}>
              Priority · {preview.priority}
            </span>
          </div>
          {preview.suggested_priority && preview.suggested_priority !== preview.priority && (
            <p className="mt-2 text-xs text-slate-500">
              AI suggested {preview.suggested_priority}; the displayed priority follows the impact and urgency rules.
            </p>
          )}
          <dl className="mt-3 grid gap-3 border-t border-slate-100 pt-3 text-xs sm:grid-cols-2">
            <PreviewField label="AI summary" value={preview.ai_summary || "AI summary will be added after submission when available."} />
            <PreviewField label="Impact and urgency" value={`${preview.impact} · ${preview.urgency}`} />
            {preview.affected_service && <PreviewField label="Affected device or service" value={preview.affected_service} />}
            <PreviewField label="Approval workflow" value="Pending manager approval after submission" />
          </dl>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            <button type="button" className="btn-primary !px-3 !py-2 text-xs" onClick={onConfirm} disabled={busy}>
              {busy ? "Submitting…" : "Confirm & Submit"}
            </button>
            <button
              type="button"
              className="btn-secondary !px-3 !py-2 text-xs"
              onClick={() => setEditing(true)}
              disabled={busy}
            >
              Edit Details
            </button>
            <button type="button" className="btn-secondary !px-3 !py-2 text-xs text-error" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function PreviewField({ label, value }) {
  return (
    <div>
      <dt className="font-semibold capitalize text-slate-500">{label.replaceAll("_", " ")}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap break-words text-slate-700">{value || "—"}</dd>
    </div>
  );
}

function MessageBody({ message }) {
  const data = message.data;
  return (
    <>
      <p className="whitespace-pre-wrap break-words">{message.text}</p>
      {Array.isArray(data) && data.map((ticket) => <TicketCard key={ticket.ticket_code} ticket={ticket} />)}
      {data && !Array.isArray(data) && data.ticket_code && <TicketCard ticket={data} />}
      {data && !Array.isArray(data) && data.approvals && <StatisticsCard stats={data} />}
    </>
  );
}

export default function RioDeskAssistant() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [input, setInput] = useState("");
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);

  const welcome = user.role === "employee"
    ? "Hi! I’m RioDesk Assistant. I can help prepare a support ticket, find your tickets, or check a ticket’s status."
    : user.role === "it_agent"
      ? "Hi! I’m RioDesk Assistant. I can search tickets and prepare updates for approved tickets. You’ll review and confirm every change."
      : "Hi! I’m RioDesk Assistant. I can find tickets, show approval queues and statistics, and prepare manager decisions for your confirmation.";

  useEffect(() => {
    if (open && !minimized) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, open, minimized, loading]);

  function addAssistantMessage(response, resolvedActionId = null) {
    setConversationId(response.conversation_id);
    setMessages((current) => {
      const next = resolvedActionId
        ? current.map((message) => message.action_id === resolvedActionId
          ? { ...message, action_id: null, action_preview: null }
          : message)
        : current.slice();
      const replacementIndex = response.action_id
        ? next.findIndex((message) => message.action_id === response.action_id)
        : -1;
      const assistantMessage = {
        role: "assistant",
        text: response.message,
        data: response.data,
        action_id: response.action_id,
        action_preview: response.action_preview,
      };
      if (replacementIndex >= 0) {
        next[replacementIndex] = assistantMessage;
        return next;
      }
      return [...next, assistantMessage];
    });
  }

  async function sendMessage(text = input) {
    const message = text.trim();
    if (!message || loading || busyAction) return;
    setInput("");
    setError("");
    setMessages((current) => [...current, { role: "user", text: message }]);
    setLoading(true);
    try {
      const { data } = await api.post(
        "/chat/message",
        { conversation_id: conversationId, message },
        { timeout: 90000 },
      );
      addAssistantMessage(data);
    } catch (requestError) {
      setError(chatErrorMessage(requestError, "message"));
    } finally {
      setLoading(false);
    }
  }

  async function confirmAction(actionId, confirm) {
    if (!actionId || busyAction) return;
    setBusyAction(true);
    setError("");
    try {
      const { data } = await api.post("/chat/confirm", {
        conversation_id: conversationId,
        action_id: actionId,
        confirm,
      }, { timeout: 90000 });
      addAssistantMessage(data, actionId);
    } catch (requestError) {
      setError(chatErrorMessage(requestError, confirm ? "confirm" : "cancel"));
    } finally {
      setBusyAction(false);
    }
  }

  async function saveTicketEdits(actionId, ticket) {
    if (!actionId || busyAction) return;
    setBusyAction(true);
    setError("");
    try {
      const { data } = await api.post(
        "/chat/edit",
        { conversation_id: conversationId, action_id: actionId, ticket },
        { timeout: 90000 },
      );
      addAssistantMessage(data);
    } catch (requestError) {
      setError(chatErrorMessage(requestError, "edit"));
    } finally {
      setBusyAction(false);
    }
  }

  function closePanel() {
    setOpen(false);
    setMinimized(false);
  }

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open && !minimized && (
        <section
          aria-label="RioDesk Assistant chat"
          className="flex h-[min(78dvh,650px)] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          <header className="flex shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-light text-brand-blue">
              <AssistantIcon />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm font-bold text-ink">RioDesk Assistant</h2>
              <p className="truncate text-xs text-slate-500">Private to your signed-in {user.role === "it_agent" ? "IT Support" : user.role} account</p>
            </div>
            <button type="button" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-ink" aria-label="Minimize RioDesk Assistant" onClick={() => setMinimized(true)}>
              <span aria-hidden="true">−</span>
            </button>
            <button type="button" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-ink" aria-label="Close RioDesk Assistant" onClick={closePanel}>
              <span aria-hidden="true">×</span>
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-page/70 p-4">
            <div className="flex items-end gap-2">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-light text-brand-blue"><AssistantIcon className="h-4 w-4" /></span>
              <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3.5 py-3 text-sm leading-5 text-ink shadow-sm">
                {welcome}
              </div>
            </div>
            {messages.map((message, index) => (
              <div key={`${message.role}-${index}`} className="space-y-2">
                <div className={`flex items-end gap-2 ${message.role === "user" ? "justify-end" : ""}`}>
                  {message.role === "assistant" && <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-light text-brand-blue"><AssistantIcon className="h-4 w-4" /></span>}
                  <div className={`max-w-[88%] min-w-0 rounded-2xl px-3.5 py-3 text-sm leading-5 shadow-sm ${message.role === "user" ? "rounded-br-md bg-brand-blue text-white" : "rounded-bl-md border border-slate-200 bg-white text-ink"}`}>
                    <MessageBody message={message} />
                  </div>
                </div>
                {message.action_preview && (
                  <div className="ml-9 w-[calc(100%-2.25rem)]">
                    {message.action_preview.type === "create_ticket" ? (
                      <TicketPreviewCard
                        actionId={message.action_id}
                        preview={message.action_preview}
                        onConfirm={() => confirmAction(message.action_id, true)}
                        onCancel={() => confirmAction(message.action_id, false)}
                        onSave={(ticket) => saveTicketEdits(message.action_id, ticket)}
                        busy={busyAction}
                      />
                    ) : (
                      <ActionPreview
                        preview={message.action_preview}
                        onConfirm={() => confirmAction(message.action_id, true)}
                        onCancel={() => confirmAction(message.action_id, false)}
                        busy={busyAction}
                      />
                    )}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex items-end gap-2" role="status" aria-label="RioDesk Assistant is thinking">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-light text-brand-blue"><AssistantIcon className="h-4 w-4" /></span>
                <div className="rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">
                  <span className="animate-pulse">Thinking…</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {error && <p role="alert" className="border-t border-error/15 bg-error/5 px-4 py-2 text-xs text-error">{error}</p>}
          <form
            className="flex shrink-0 items-end gap-2 border-t border-slate-200 bg-white p-3"
            onSubmit={(event) => { event.preventDefault(); sendMessage(); }}
          >
            <label className="sr-only" htmlFor="riodesk-assistant-message">Message RioDesk Assistant</label>
            <textarea
              id="riodesk-assistant-message"
              className="field max-h-28 min-h-11 resize-none !py-2.5"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="Ask RioDesk Assistant..."
              maxLength={2000}
              rows={1}
              disabled={loading || busyAction}
            />
            <button type="submit" className="btn-primary h-11 w-11 shrink-0 !p-0" aria-label="Send message" disabled={!input.trim() || loading || busyAction}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                <path d="m21 3-7.2 18-3.7-7.1L3 10.2 21 3Z" />
                <path d="M10.1 13.9 15 9" />
              </svg>
            </button>
          </form>
        </section>
      )}

      {open && minimized && (
        <button type="button" className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-ink shadow-xl" onClick={() => setMinimized(false)}>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-light text-brand-blue"><AssistantIcon /></span>
          RioDesk Assistant
          <span className="ml-2 text-lg leading-none text-slate-400" aria-hidden="true">⌃</span>
        </button>
      )}

      {!open && (
        <button
          type="button"
          className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-blue text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-[#145843] focus-visible:outline-brand-blue sm:h-16 sm:w-16"
          aria-label="Open RioDesk Assistant"
          title="RioDesk Assistant"
          onClick={() => setOpen(true)}
        >
          <AssistantIcon className="h-6 w-6" />
        </button>
      )}
    </div>
  );
}
