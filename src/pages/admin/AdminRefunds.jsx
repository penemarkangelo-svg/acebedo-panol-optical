import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  declineRefundRequest,
  formatRefundAmount,
  formatRefundDate,
  handlePayPalRefund,
  listRefundRequests,
  refundStatusLabels,
} from "../../lib/orderRefunds";

const PAGE_SIZE = 20;
const controlClass = "min-h-10 rounded border border-[var(--acebedo-border-strong)] bg-white px-3 py-1.5 text-sm aria-pressed:border-[var(--acebedo-red)] aria-pressed:text-[var(--acebedo-text-brand)] disabled:opacity-50";
const actionClass = "min-h-10 rounded bg-[var(--acebedo-red)] px-3 py-2 text-sm font-medium text-white disabled:opacity-50";

function amountInCentavos(value) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return 0;
  const [pesos, centavos = ""] = value.split(".");
  return Number(pesos) * 100 + Number(centavos.padEnd(2, "0"));
}

function RefundReview({ refund, onAction }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [recoveryId, setRecoveryId] = useState("");
  const [mode, setMode] = useState("issue");
  const [busy, setBusy] = useState(false);
  const environmentLabel = refund.environment === "sandbox" ? "PayPal Sandbox" : "PayPal Live";
  const amountMinor = amountInCentavos(amount.trim());
  const amountValid = Number.isSafeInteger(amountMinor) && amountMinor > 0 && amountMinor <= refund.available_minor;

  async function act(event) {
    event.preventDefault();
    if (busy) return;

    const base = { requestId: refund.id, environment: refund.environment };
    let perform;
    if (refund.status !== "requested") {
      perform = () => handlePayPalRefund({ ...base, action: "check", paypalRefundId: recoveryId.trim().toUpperCase() });
    } else if (mode === "decline") {
      if (!note.trim()) return;
      perform = () => declineRefundRequest(refund.id, note.trim());
    } else {
      if (!amountValid || !window.confirm(`Approve and issue a ${formatRefundAmount(amountMinor)} refund through ${environmentLabel}?`)) return;
      perform = () => handlePayPalRefund({ ...base, action: "issue", amountMinor });
    }

    setBusy(true);
    try {
      const result = await perform();
      if (result.error) throw result.error;
      const status = result.data?.status ?? "declined";
      onAction({ message: refundStatusLabels[status] });
    } catch (error) {
      onAction({ error: true, message: error?.message || "The refund action could not be confirmed." });
    } finally {
      setBusy(false);
    }
  }

  if (refund.status === "requested") {
    return (
      <form className="space-y-3 border-t border-[var(--acebedo-border)] pt-3" onSubmit={act}>
        <div className="flex flex-wrap gap-2">
          <button className={controlClass} type="button" aria-pressed={mode === "issue"} disabled={busy} onClick={() => setMode("issue")}>Approve refund</button>
          <button className={controlClass} type="button" aria-pressed={mode === "decline"} disabled={busy} onClick={() => setMode("decline")}>Decline request</button>
        </div>
        {mode === "issue" ? (
          <>
            <label className="block space-y-1 text-sm">
              <span className="block">Refund amount (PHP)</span>
              <input className={controlClass} inputMode="decimal" autoComplete="off" value={amount} onChange={(event) => setAmount(event.target.value)} disabled={busy} required />
            </label>
            <p className="acebedo-text-secondary">Available in the app ledger {formatRefundAmount(refund.available_minor)}. PayPal also checks its remaining balance.</p>
            <button className={actionClass} type="submit" disabled={busy || !amountValid}>
              {busy ? "Submitting…" : `Issue refund through ${environmentLabel}`}
            </button>
          </>
        ) : (
          <>
            <label className="block space-y-1 text-sm">
              <span className="block">Reason shown to the customer</span>
              <textarea className={`${controlClass} block w-full max-w-xl`} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={3} disabled={busy} required />
            </label>
            <button className={actionClass} type="submit" disabled={busy || !note.trim()}>{busy ? "Saving…" : "Confirm decline"}</button>
          </>
        )}
      </form>
    );
  }

  if (!["processing", "pending", "needs_review"].includes(refund.status)) return null;
  return (
    <form className="space-y-3 border-t border-[var(--acebedo-border)] pt-3" onSubmit={act}>
      {!refund.paypal_refund_id && (
        <label className="block space-y-1 text-sm">
          <span className="block">PayPal refund ID</span>
          <input className={controlClass} value={recoveryId} onChange={(event) => setRecoveryId(event.target.value)} maxLength={36} disabled={busy} required />
          <span className="acebedo-text-secondary block">
            Find the refund for capture <strong>{refund.paypal_capture_id}</strong> in {environmentLabel}.
          </span>
        </label>
      )}
      <button className={actionClass} type="submit" disabled={busy || (!refund.paypal_refund_id && !recoveryId.trim())}>
        {busy ? "Checking PayPal…" : "Check PayPal status"}
      </button>
    </form>
  );
}

export default function AdminRefunds() {
  const [closed, setClosed] = useState(false);
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const [records, setRecords] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await listRefundRequests(closed, page * PAGE_SIZE);
        if (error) throw error;
        if (active) setRecords(data || []);
      } catch {
        if (active) setLoadError(true);
      }
    }
    load();
    return () => { active = false; };
  }, [closed, page, version]);

  function showQueue(nextClosed) {
    if (closed === nextClosed) return;
    setClosed(nextClosed);
    setPage(0);
    setRecords(null);
    setLoadError(false);
  }

  function refresh() {
    setRecords(null);
    setLoadError(false);
    setVersion((value) => value + 1);
  }

  function actionFinished(result) {
    setNotice(result);
    refresh();
  }

  function showPage(nextPage) {
    setRecords(null);
    setPage(nextPage);
  }

  return (
    <section className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6" aria-labelledby="admin-refunds-title">
      <header className="space-y-2">
        <h1 className="acebedo-heading-sm" id="admin-refunds-title">Refunds</h1>
        <p className="acebedo-text-secondary">Review customer requests and issue eligible PayPal refunds.</p>
      </header>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Refund list">
        <button className={controlClass} type="button" aria-pressed={!closed} onClick={() => showQueue(false)}>Open requests</button>
        <button className={controlClass} type="button" aria-pressed={closed} onClick={() => showQueue(true)}>Closed requests</button>
        <button className={controlClass} type="button" onClick={refresh}>Refresh</button>
      </div>
      {notice && <p className="acebedo-card p-3 text-sm" role={notice.error ? "alert" : "status"}>{notice.message}</p>}
      {loadError ? (
        <p role="alert">Refund records are unavailable. Use Refresh to try again.</p>
      ) : !records ? (
        <p role="status">Loading refund requests…</p>
      ) : records.length === 0 ? (
        <p>There are no {closed ? "closed" : "open"} requests on this page.</p>
      ) : records.slice(0, PAGE_SIZE).map((refund) => (
        <article className="acebedo-card space-y-3 p-4 sm:p-5" key={refund.id}>
          <header className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="acebedo-heading-xs">
                <Link className="underline underline-offset-4" to={`/admin/orders/${refund.order_id}`}>Order #{refund.order_id}</Link>
              </h2>
              <p className="acebedo-text-secondary">{formatRefundDate(refund.created_at)} · {refund.environment === "sandbox" ? "PayPal Sandbox" : "PayPal Live"}</p>
            </div>
            <strong className="text-sm">{refundStatusLabels[refund.status]}</strong>
          </header>
          <p className="acebedo-text whitespace-pre-wrap break-words">{refund.reason}</p>
          {refund.amount_minor && <p className="text-sm">Refund amount {formatRefundAmount(refund.amount_minor)}</p>}
          {refund.paypal_refund_id && <p className="acebedo-text-secondary">PayPal refund ID {refund.paypal_refund_id}</p>}
          {refund.decision_note && <p className="acebedo-text-secondary whitespace-pre-wrap break-words">Clinic response — {refund.decision_note}</p>}
          <RefundReview refund={refund} onAction={actionFinished} />
        </article>
      ))}
      {records && (page > 0 || records.length > PAGE_SIZE) && (
        <nav className="flex flex-wrap items-center gap-2" aria-label="Refund pages">
          <button className={controlClass} type="button" disabled={!page} onClick={() => showPage(page - 1)}>Previous</button>
          <span className="acebedo-text-secondary">Page {page + 1}</span>
          <button className={controlClass} type="button" disabled={records.length <= PAGE_SIZE} onClick={() => showPage(page + 1)}>Next</button>
        </nav>
      )}
    </section>
  );
}
