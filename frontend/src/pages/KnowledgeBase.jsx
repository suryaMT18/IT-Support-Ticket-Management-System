import { useMemo, useState } from "react";
import BrandPageHeader from "../components/BrandPageHeader";

const articles = [
  { title: "Wi-Fi connectivity", category: "Network", text: "Restart the laptop and confirm Wi-Fi is enabled. Try a known working network, verify the network name, and note any error message before submitting a ticket." },
  { title: "Password and account access", category: "Access", text: "Confirm the account name and sign-in screen. Check whether Caps Lock is enabled and try the approved account recovery process before contacting IT." },
  { title: "Printer problems", category: "Hardware", text: "Check power and cable or wireless connectivity, confirm the correct printer is selected, and verify that the print queue is not paused." },
  { title: "Software installation", category: "Software", text: "Record the application name and version required. Restart the device and include the operating system and any installation error shown." },
  { title: "Hardware troubleshooting", category: "Hardware", text: "Check visible cables, power, and peripheral connections. If the device has a battery, try the approved shutdown and restart procedure." },
  { title: "Network troubleshooting", category: "Network", text: "Identify whether only the affected device or multiple devices are impacted. Record whether wired or wireless access is affected and any error message." },
];

export default function KnowledgeBase() {
  const [search, setSearch] = useState("");
  const [openTitle, setOpenTitle] = useState("");
  const filtered = useMemo(() => articles.filter((article) =>
    `${article.title} ${article.category} ${article.text}`.toLowerCase().includes(search.trim().toLowerCase())
  ), [search]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader eyebrow="Employee self-service" title="Knowledge base" description="Search practical troubleshooting guidance before raising a support request." />
      <section className="panel p-4">
        <label className="field-label" htmlFor="knowledge-search">Search articles</label>
        <input id="knowledge-search" className="field" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search Wi-Fi, printer, password, software…" />
      </section>
      <div className="grid gap-3 md:grid-cols-2">
        {filtered.map((article) => (
          <article key={article.title} className="panel p-5">
            <button type="button" className="w-full text-left" onClick={() => setOpenTitle(openTitle === article.title ? "" : article.title)} aria-expanded={openTitle === article.title}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-brand-blue">{article.category}</p>
                  <h2 className="mt-1 font-bold text-ink">{article.title}</h2>
                </div>
                <span className="text-slate-400" aria-hidden="true">{openTitle === article.title ? "−" : "+"}</span>
              </div>
            </button>
            {openTitle === article.title && <p className="mt-3 border-t border-slate-100 pt-3 text-sm leading-6 text-slate-600">{article.text}</p>}
          </article>
        ))}
      </div>
      {!filtered.length && <p className="panel px-6 py-12 text-center text-sm text-slate-500">No knowledge articles match your search.</p>}
    </div>
  );
}
