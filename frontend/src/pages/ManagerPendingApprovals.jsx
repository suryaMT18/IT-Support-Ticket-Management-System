import { useCallback, useEffect, useState } from "react";
import ApprovalQueue from "../components/ApprovalQueue";
import BrandPageHeader from "../components/BrandPageHeader";
import BrandedNotice from "../components/BrandedNotice";
import { api, errorMessage } from "../services/api";

export default function ManagerPendingApprovals() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/tickets", { params: { approval_status: "Pending" } });
      setTickets(data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTickets(); }, [loadTickets]);

  async function decideApproval(ticketId, decision, reason) {
    setBusyId(ticketId);
    setError("");
    setNotice("");
    try {
      await api.post(`/tickets/${ticketId}/approval`, { decision, reason });
      setNotice(decision === "approve"
        ? "Ticket approved and opened for IT support."
        : "Ticket rejected. The employee can see your reason in My tickets.");
      await loadTickets();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <BrandPageHeader
        eyebrow="Manager workspace"
        title="Pending approvals"
        description="Review new requests and AI suggestions before deciding whether IT support can proceed."
      >
        <button className="btn-secondary" type="button" onClick={loadTickets} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </BrandPageHeader>
      {error && <p role="alert" className="alert-error">{error}</p>}
      {notice && <BrandedNotice kind="success" title="Manager decision">{notice}</BrandedNotice>}
      {loading ? (
        <section className="panel px-6 py-12 text-center text-sm text-slate-500">Loading pending approvals…</section>
      ) : error ? null : (
        <ApprovalQueue tickets={tickets} busyId={busyId} onDecision={decideApproval} />
      )}
    </div>
  );
}
