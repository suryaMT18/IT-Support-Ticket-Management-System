export default function DistributionChart({ title, entries, onSelect }) {
  const values = Object.entries(entries || {}).filter(([, count]) => count > 0);
  const max = Math.max(1, ...values.map(([, count]) => count));

  return (
    <section className="panel p-5">
      <h2 className="text-sm font-bold text-ink">{title}</h2>
      {values.length ? (
        <div className="mt-4 space-y-3">
          {values.map(([label, count]) => (
            <button
              type="button"
              key={label}
              onClick={() => onSelect?.(label)}
              className={`w-full text-left ${onSelect ? "rounded-lg transition hover:bg-slate-50 focus-visible:outline-brand-blue" : "cursor-default"}`}
              aria-label={`${title}: ${label}, ${count} tickets`}
            >
              <span className="mb-1 flex items-center justify-between gap-3 text-xs">
                <span className="truncate text-slate-600">{label}</span>
                <span className="font-semibold text-ink">{count}</span>
              </span>
              <span className="block h-2 overflow-hidden rounded-full bg-slate-100">
              <span className="block h-full rounded-full bg-brand-blue" style={{ width: `${Math.max(6, (count / max) * 100)}%` }} />
              </span>
            </button>
          ))}
        </div>
      ) : <p className="mt-4 text-sm text-slate-500">No matching tickets in this range.</p>}
    </section>
  );
}
