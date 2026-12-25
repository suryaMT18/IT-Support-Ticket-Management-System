import { ApprovalBadge, PriorityBadge, StatusBadge } from "./TicketBadges";

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
}

export default function TicketTable({ tickets, onSelect, compact = false }) {
  if (!tickets?.length) {
    return (
      <div className="px-6 py-12 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-brand-light text-xl text-brand-blue">✓</div>
        <p className="mt-3 font-semibold text-ink">No tickets to show</p>
        <p className="mt-1 text-sm text-slate-500">Try changing your filters or submit a new request.</p>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-3 p-3 sm:p-4 xl:hidden">
        {tickets.map((ticket) => {
          const contents = (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-bold text-brand-blue">{ticket.ticket_code}</span>
                  <span className="mt-1 block break-words text-sm font-semibold text-ink">{ticket.title}</span>
                  {!compact && <span className="mt-1 block break-words text-xs text-slate-500">{ticket.employee_name} · {ticket.employee_email}</span>}
                </div>
                <div className="flex max-w-full flex-wrap justify-end gap-1.5">
                  <PriorityBadge value={ticket.priority} compact />
                  <StatusBadge value={ticket.status} compact />
                  <ApprovalBadge value={ticket.approval_status} compact />
                </div>
              </div>
              <div className={`mt-3 grid gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
                <TicketField label="Category" value={ticket.category || "Pending"} />
                {!compact && <TicketField label="Team" value={ticket.assigned_team || "Unassigned"} />}
                {!compact && <TicketField label="Assigned agent" value={ticket.assigned_to || "No agent assigned"} />}
                <TicketField label="Created" value={formatDate(ticket.created_at)} />
                {!compact && <TicketField label="Updated" value={formatDate(ticket.updated_at)} />}
                {!compact && <TicketField label="Response SLA" value={ticket.response_sla_state} />}
                {!compact && <TicketField label="Resolution SLA" value={ticket.resolution_sla_state} />}
              </div>
            </>
          );

          return onSelect ? (
            <button
              key={ticket.id}
              type="button"
              className="block w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-brand-blue/30 hover:bg-brand-light/40 focus-visible:outline-brand-blue"
              onClick={() => onSelect(ticket)}
              aria-label={`Open ticket ${ticket.ticket_code}, ${ticket.title}`}
            >
              {contents}
            </button>
          ) : (
            <article key={ticket.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              {contents}
            </article>
          );
        })}
      </div>

      <div className="hidden overflow-x-auto xl:block">
      <table className={`w-full border-collapse text-left text-sm ${compact ? "table-fixed" : "min-w-[980px]"}`}>
        {compact && (
          <colgroup>
            <col className="w-[27%]" />
            <col className="w-[18%]" />
            <col className="w-[13%]" />
            <col className="w-[16%]" />
            <col className="w-[16%]" />
            <col className="w-[10%]" />
          </colgroup>
        )}
        <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <tr>
            <th className={compact ? "px-2 py-3 sm:px-4" : "px-4 py-3"}>Ticket</th>
            {!compact && <th className="px-4 py-3">Requester</th>}
            <th className={compact ? "px-1 py-3 sm:px-3" : "px-4 py-3"}>Category</th>
            <th className={compact ? "px-1 py-3 sm:px-3" : "px-4 py-3"}>Priority</th>
            {!compact && <th className="px-4 py-3">Team / assignee</th>}
            <th className={compact ? "px-1 py-3 sm:px-3" : "px-4 py-3"}>Status</th>
            <th className={compact ? "px-1 py-3 sm:px-3" : "px-4 py-3"}>Approval</th>
            {!compact && <th className="px-4 py-3">SLA</th>}
            <th className={compact ? "px-1 py-3 sm:px-3" : "px-4 py-3"}>Created</th>
            {!compact && <th className="px-4 py-3">Updated</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {tickets.map((ticket) => (
            <tr
              key={ticket.id}
              className="cursor-pointer transition hover:bg-brand-light/60 focus-within:bg-brand-light/60"
              onClick={() => onSelect?.(ticket)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect?.(ticket);
                }
              }}
              tabIndex={onSelect ? 0 : undefined}
              aria-label={onSelect ? `Open ticket ${ticket.ticket_code}, ${ticket.title}` : undefined}
            >
              <td className={compact ? "break-words px-2 py-3.5 sm:px-4" : "max-w-[250px] px-4 py-3.5"}>
                <span className="block break-words font-semibold text-brand-blue">{ticket.ticket_code}</span>
                <span className="mt-0.5 block break-words text-slate-700">{ticket.title}</span>
              </td>
              {!compact && (
                <td className="px-4 py-3.5">
                  <span className="block font-medium text-slate-700">{ticket.employee_name}</span>
                  <span className="text-xs text-slate-500">{ticket.employee_email}</span>
                </td>
              )}
              <td className={compact ? "break-words px-1 py-3.5 text-xs text-slate-600 sm:px-3" : "px-4 py-3.5 text-slate-600"}>{ticket.category || "Pending"}</td>
              <td className={compact ? "px-1 py-3.5 sm:px-3" : "px-4 py-3.5"}><PriorityBadge value={ticket.priority} compact={compact} /></td>
              {!compact && <td className="px-4 py-3.5">
                <span className="block text-slate-700">{ticket.assigned_team || "Unassigned"}</span>
                <span className="text-xs text-slate-500">{ticket.assigned_to || "No agent assigned"}</span>
              </td>}
              <td className={compact ? "px-1 py-3.5 sm:px-3" : "px-4 py-3.5"}><StatusBadge value={ticket.status} compact={compact} /></td>
              <td className={compact ? "px-1 py-3.5 sm:px-3" : "px-4 py-3.5"}><ApprovalBadge value={ticket.approval_status} compact={compact} /></td>
              {!compact && <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-600">
                <span className="block">Response: {ticket.response_sla_state}</span>
                <span className="mt-1 block">Resolution: {ticket.resolution_sla_state}</span>
              </td>}
              <td className={compact ? "break-words px-1 py-3.5 text-[10px] text-slate-500 sm:px-3 sm:text-xs" : "whitespace-nowrap px-4 py-3.5 text-slate-500"}>{formatDate(ticket.created_at)}</td>
              {!compact && <td className="whitespace-nowrap px-4 py-3.5 text-slate-500">{formatDate(ticket.updated_at)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
}

function TicketField({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-0.5 break-words font-medium text-slate-700">{value || "—"}</p>
    </div>
  );
}
