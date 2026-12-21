import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  formatRefundAmount,
  formatRefundDate,
  readCustomerRefunds,
  refundStatusLabels,
  submitRefundRequest,
} from "../lib/orderRefunds";

export default function OrderRefundPanel({ orderId, orderReference }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [reason, setReason] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadRefunds() {
      try {
        const { data } = await readCustomerRefunds(orderId);
        if (active) setSummary(data);
      } catch {
        if (active) setSummary(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadRefunds();
    window.addEventListener("focus", loadRefunds);
    return () => {
      active = false;
      window.removeEventListener("focus", loadRefunds);
    };
  }, [orderId, version]);

  async function submit(event) {
    event.preventDefault();
    if (!reason.trim() || submitting) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const { error } = await submitRefundRequest(orderId, reason.trim());
      if (error) throw error;
      setFormOpen(false);
      setReason("");
      setNotice({ message: "Your refund request was received." });
    } catch (error) {
      setNotice({
        error: true,
        message: error.code === "22023" ? error.message : "We couldn’t confirm your request. Refresh your order to check its status.",
      });
    } finally {
      setSubmitting(false);
      setVersion((value) => value + 1);
    }
  }

  return (
    <section className="order-details__panel space-y-3" aria-labelledby="order-refunds-title">
      <h2 className="acebedo-heading-xs" id="order-refunds-title">Returns and refunds</h2>
      <p className="acebedo-text-secondary">
        Have <strong>{orderReference}</strong> ready if you contact the clinic.
      </p>
      {loading && <p className="acebedo-text-secondary" role="status">Checking refund options…</p>}
      {summary?.requests?.length > 0 && (
        <ul className="space-y-2">
          {summary.requests.map((refund) => (
            <li key={refund.id} className="border-t border-[var(--acebedo-border)] pt-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <strong>{refundStatusLabels[refund.status]}</strong>
                <span className="acebedo-text-secondary">{formatRefundDate(refund.created_at)}</span>
              </div>
              <p className="acebedo-text-secondary whitespace-pre-wrap break-words">{refund.reason}</p>
              {refund.amount_minor && <p>{formatRefundAmount(refund.amount_minor)} via PayPal</p>}
              {refund.decision_note && <p className="acebedo-text-secondary whitespace-pre-wrap break-words">Clinic response — {refund.decision_note}</p>}
            </li>
          ))}
        </ul>
      )}

      {summary?.can_request && (formOpen ? (
        <form className="space-y-2" onSubmit={submit}>
          <label className="block text-sm font-medium" htmlFor="order-refund-reason">What happened?</label>
          <textarea
            id="order-refund-reason"
            className="block w-full rounded border border-[var(--acebedo-border-strong)] p-2 text-sm"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={4}
            maxLength={1000}
            disabled={submitting}
            required
          />
          <p className="acebedo-text-secondary">Describe the issue and which items are affected.</p>
          <div className="flex flex-wrap gap-2">
            <button className="order-details__primary-button" type="submit" disabled={!reason.trim() || submitting}>
              {submitting ? "Sending…" : "Send refund request"}
            </button>
            <button className="rounded border px-3 py-2 text-sm" type="button" onClick={() => setFormOpen(false)} disabled={submitting}>
              Close form
            </button>
          </div>
        </form>
      ) : (
        <button className="order-details__primary-button" type="button" onClick={() => setFormOpen(true)}>
          Request a refund
        </button>
      ))}
      {notice && <p className="acebedo-text-secondary" role={notice.error ? "alert" : "status"}>{notice.message}</p>}
      <Link className="acebedo-text-secondary inline-block underline underline-offset-4" to="/refund-policy">
        Read the refund policy
      </Link>
    </section>
  );
}
