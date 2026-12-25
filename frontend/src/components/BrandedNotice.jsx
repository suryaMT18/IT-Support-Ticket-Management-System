const styles = {
  success: "border-success/20 bg-success/5 text-success",
  info: "border-brand-blue/15 bg-brand-light text-ink",
  warning: "border-warning/25 bg-warning/10 text-[#765614]",
  error: "border-error/20 bg-error/5 text-error",
};

const indicatorStyles = {
  success: "bg-success",
  info: "bg-brand-blue",
  warning: "bg-warning",
  error: "bg-error",
};

export default function BrandedNotice({ kind = "info", title, children }) {
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded-2xl border p-4 ${styles[kind] || styles.info}`}>
      <div className="flex items-start gap-3">
        <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${indicatorStyles[kind] || indicatorStyles.info}`} aria-hidden="true" />
        <div className="min-w-0 text-sm">
          {title && <p className="font-semibold">{title}</p>}
          <p className={title ? "mt-1" : ""}>{children}</p>
        </div>
      </div>
    </div>
  );
}
