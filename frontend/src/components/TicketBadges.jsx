const priorityStyles = {
  Critical: "bg-error/10 text-error",
  High: "bg-error/10 text-error",
  Medium: "bg-warning/15 text-[#8a641a]",
  Low: "bg-slate-100 text-slate-600",
};

const statusStyles = {
  "Pending Manager Approval": "bg-warning/15 text-[#8a641a]",
  "Human Review": "bg-brand-light text-brand-blue",
  New: "bg-slate-100 text-slate-600",
  Open: "bg-brand-light text-brand-blue",
  Assigned: "bg-slate-100 text-slate-600",
  "In Progress": "bg-warning/15 text-[#8a641a]",
  "On Hold": "bg-slate-100 text-slate-600",
  Resolved: "bg-success/10 text-success",
  Reopened: "bg-warning/15 text-[#8a641a]",
  Closed: "bg-slate-100 text-slate-600",
  Cancelled: "bg-error/10 text-error",
  Rejected: "bg-error/10 text-error",
};

const approvalStyles = {
  Pending: "bg-warning/15 text-[#8a641a]",
  Approved: "bg-success/10 text-success",
  Rejected: "bg-error/10 text-error",
};

function Badge({ value, styles, compact = false }) {
  return (
    <span className={`inline-flex items-center rounded-full font-semibold ${compact ? "whitespace-normal px-2 py-1 text-[10px] leading-3 sm:text-xs" : "whitespace-nowrap px-2.5 py-1 text-xs"} ${styles[value] || "bg-slate-100 text-slate-600"}`}>
      {value || "Unclassified"}
    </span>
  );
}

export function PriorityBadge({ value, compact = false }) {
  return <Badge value={value} styles={priorityStyles} compact={compact} />;
}

export function StatusBadge({ value, compact = false }) {
  return <Badge value={value} styles={statusStyles} compact={compact} />;
}

export function ApprovalBadge({ value, compact = false }) {
  const label = value === "Pending" ? "Pending Approval" : value;
  return <Badge value={label} styles={{ ...approvalStyles, "Pending Approval": approvalStyles.Pending }} compact={compact} />;
}
