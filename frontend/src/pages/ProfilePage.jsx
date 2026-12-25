import BrandPageHeader from "../components/BrandPageHeader";
import { useAuth } from "../context/AuthContext";

const roleLabels = {
  employee: "Employee",
  it_agent: "IT Support",
  manager: "Manager",
};

export default function ProfilePage() {
  const { user } = useAuth();
  const role = roleLabels[user.role] || user.role.replaceAll("_", " ");
  const initial = user.name.trim().charAt(0).toUpperCase();

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader
        eyebrow="Account"
        title="Profile"
        description="Your signed-in RioDesk account details."
      />
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 bg-slate-50/70 px-5 py-5 sm:px-7">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brand-light text-xl font-bold text-brand-blue" aria-hidden="true">
            {initial}
          </span>
          <div className="min-w-0">
            <h2 className="break-words text-lg font-bold text-ink">{user.name}</h2>
            <p className="mt-0.5 break-words text-sm text-slate-500">{user.email}</p>
          </div>
          <span className="rounded-full bg-brand-light px-3 py-1 text-xs font-semibold capitalize text-brand-blue sm:ml-auto">{role}</span>
        </div>
        <dl className="divide-y divide-slate-100 px-5 sm:px-7">
          <ProfileField label="Name" value={user.name} />
          <ProfileField label="Email" value={user.email} />
          <ProfileField label="Role" value={role} />
        </dl>
      </section>
    </div>
  );
}

function ProfileField({ label, value }) {
  return (
    <div className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-sm font-medium text-slate-500">{label}</dt>
      <dd className="break-words text-sm font-semibold text-ink">{value}</dd>
    </div>
  );
}
