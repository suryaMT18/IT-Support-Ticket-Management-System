export default function StatCard({ label, value, hint, accent = "blue" }) {
  const accents = {
    teal: "bg-brand-blue",
    amber: "bg-warning",
    blue: "bg-brand-blue",
    green: "bg-success",
    rose: "bg-error",
    slate: "bg-slate-400",
  };

  return (
    <article className="panel relative overflow-hidden p-5">
      <span className={`absolute inset-x-0 top-0 h-1 ${accents[accent] || accents.blue}`} aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight text-ink">{value ?? 0}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </article>
  );
}
