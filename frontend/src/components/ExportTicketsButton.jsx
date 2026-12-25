import { useState } from "react";
import { api, errorMessage } from "../services/api";

function fallbackFilename(approvedOnly) {
  const date = new Date().toISOString().slice(0, 10);
  const prefix = approvedOnly ? "RioDesk_Approved_Tickets" : "RioDesk_Tickets";
  return `${prefix}_${date}.csv`;
}

function filenameFromHeaders(headers, approvedOnly) {
  const contentDisposition = headers["content-disposition"] || "";
  const match = /filename="?([^";]+)"?/i.exec(contentDisposition);
  return match?.[1] || fallbackFilename(approvedOnly);
}

async function exportErrorMessage(error) {
  const data = error.response?.data;
  if (data instanceof Blob) {
    const bodyText = await data.text();
    if (bodyText) {
      try {
        const body = JSON.parse(bodyText);
        if (typeof body?.detail === "string") return body.detail;
        if (Array.isArray(body?.detail)) return body.detail.map((item) => item.msg).join(" ");
      } catch (parseError) {
        if (!(parseError instanceof SyntaxError)) throw parseError;
        return bodyText;
      }
    }
  }
  return errorMessage(error);
}

export default function ExportTicketsButton({ params, disabled = false, label = "Export Tickets" }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  async function exportTickets() {
    setLoading(true);
    setMessage("");
    setError(false);
    try {
      const response = await api.get("/tickets/export", { params, responseType: "blob" });
      const approvedOnly = params?.approval_status === "Approved";
      const filename = filenameFromHeaders(response.headers, approvedOnly);
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Ticket CSV downloaded.");
    } catch (requestError) {
      setMessage(await exportErrorMessage(requestError));
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button className="btn-secondary inline-flex items-center gap-2" type="button" onClick={exportTickets} disabled={disabled || loading}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
          <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v4h16v-4" />
        </svg>
        {loading ? "Exporting…" : label}
      </button>
      {message && (
        <p role={error ? "alert" : "status"} className={`max-w-64 text-right text-xs ${error ? "text-error" : "text-success"}`}>
          {message}
        </p>
      )}
    </div>
  );
}
