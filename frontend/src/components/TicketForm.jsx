import { useState } from "react";
import BrandedNotice from "./BrandedNotice";
import { api, errorMessage } from "../services/api";

const initialForm = {
  title: "",
  description: "",
  category_hint: "",
  affected_service: "",
  impact: "Single user",
  urgency: "Medium",
  contact_method: "Email",
};

export default function TicketForm({ onCreated }) {
  const [form, setForm] = useState(initialForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState(null);

  function change(event) {
    setForm((previous) => ({ ...previous, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const payload = { ...form, category_hint: form.category_hint || null };
      const { data } = await api.post("/tickets", payload);
      setConfirmation(data);
      setForm(initialForm);
      onCreated?.(data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel p-5 sm:p-7">
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-blue">New request</p>
        <h2 className="mt-2 text-xl font-bold text-ink">Tell us what’s going on</h2>
        <p className="mt-1 text-sm text-slate-500">Your request is shared with Mouri Tech managers for approval and the IT support team.</p>
      </div>

      {confirmation && (
        <BrandedNotice kind="success" title={`Request submitted · ${confirmation.ticket_code}`}>
          Your ticket is awaiting manager approval. You can follow the decision and progress in My tickets.
        </BrandedNotice>
      )}
      {error && <p role="alert" className="alert-error mb-5">{error}</p>}

      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="field-label" htmlFor="title">Subject <span className="text-error">*</span></label>
          <input
            id="title"
            name="title"
            className="field"
            minLength={5}
            maxLength={150}
            value={form.title}
            onChange={change}
            placeholder="e.g. Cannot connect to office Wi-Fi"
            required
          />
        </div>
        <div>
          <label className="field-label" htmlFor="description">Describe the issue <span className="text-error">*</span></label>
          <textarea
            id="description"
            name="description"
            className="field min-h-32 resize-y"
            minLength={10}
            maxLength={5000}
            value={form.description}
            onChange={change}
            placeholder="What were you trying to do? What happened, and when did you first notice it?"
            required
          />
          <p className="mt-1 text-right text-xs text-slate-400">{form.description.length}/5000</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="field-label" htmlFor="category_hint">Category (if known)</label>
            <select id="category_hint" name="category_hint" className="field" value={form.category_hint} onChange={change}>
              <option value="">Not sure</option>
              <option>Hardware</option>
              <option>Software / Application</option>
              <option>Network</option>
              <option>Access / Account</option>
              <option>Email / Collaboration</option>
              <option>Security</option>
              <option>Other / Unknown</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="affected_service">Affected service or device</label>
            <input id="affected_service" name="affected_service" className="field" maxLength={160} value={form.affected_service} onChange={change} placeholder="e.g. Company laptop, VPN" />
          </div>
          <div>
            <label className="field-label" htmlFor="impact">Who is affected?</label>
            <select id="impact" name="impact" className="field" value={form.impact} onChange={change}>
              <option>Single user</option>
              <option>Multiple users</option>
              <option>Team</option>
              <option>Department</option>
              <option>Business-wide</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="urgency">How urgent is it?</label>
            <select id="urgency" name="urgency" className="field" value={form.urgency} onChange={change}>
              <option>Critical</option>
              <option>High</option>
              <option>Medium</option>
              <option>Low</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="field-label" htmlFor="contact_method">Preferred contact</label>
            <select id="contact_method" name="contact_method" className="field" value={form.contact_method} onChange={change}>
              <option>Email</option>
              <option>Phone</option>
              <option>Chat</option>
            </select>
          </div>
        </div>
        <button className="btn-primary w-full sm:w-auto" type="submit" disabled={busy}>
          {busy ? "Submitting…" : "Submit support request"}
        </button>
      </form>
    </section>
  );
}
