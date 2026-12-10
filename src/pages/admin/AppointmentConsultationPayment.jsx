import { useState } from "react";
import { Receipt } from "lucide-react";
import toast from "react-hot-toast";
import { supabase } from "../../lib/supabaseClient";
import { formatPaymentAmount, formatPaymentDate } from "./paymentDetails";

export default function AppointmentConsultationPayment({
  appointmentId, canRecord, payment, loading, loadError, onPaymentRecorded,
}) {
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [method, setMethod] = useState("");
  const [receipt, setReceipt] = useState("");
  const [saving, setSaving] = useState(false);

  async function recordPayment(event) {
    event.preventDefault();
    if (!canRecord || !method.trim() || saving) return;
    setSaving(true);
    setError("");
    const { data, error: saveError } = await supabase.rpc("record_consultation_payment", {
      p_appointment_id: appointmentId,
      p_payment_method: method.trim(),
      p_receipt_reference: receipt.trim() || null,
    });
    setSaving(false);
    if (saveError || !data?.payment) {
      setError(saveError?.code === "22023" ? saveError.message : "Consultation payment could not be recorded. Try again.");
      return;
    }
    onPaymentRecorded(data.payment);
    setShowForm(false);
    toast.success(data.created ? "Consultation payment recorded." : "A consultation payment is already recorded.");
  }

  return (
    <section className="apo-appointment-detail-section">
      <div className="apo-appointment-detail-heading"><Receipt size={16} /><h3>Consultation payment</h3></div>
      {error && <p role="alert">{error}</p>}
      {loadError && <p role="alert">Consultation payment could not be loaded. Reopen the appointment to try again.</p>}
      {loading && <p role="status">Checking consultation payment.</p>}
      {payment ? (
        <dl className="apo-appointment-detail-grid">
          <div><dt>Amount paid</dt><dd>{formatPaymentAmount(payment.amount)}</dd></div>
          <div><dt>Method</dt><dd>{payment.payment_method}</dd></div>
          <div><dt>Receipt reference</dt><dd>{payment.receipt_reference || "—"}</dd></div>
          <div><dt>Recorded by</dt><dd>{payment.recorded_by_name}</dd></div>
          <div><dt>Recorded at</dt><dd>{formatPaymentDate(payment.recorded_at)}</dd></div>
        </dl>
      ) : showForm ? (
        <form className="apo-consultation-payment-form" onSubmit={recordPayment}>
          <p>Save after receiving ₱500 at Acebedo. The consultation is free with an eyewear purchase.</p>
          <label>Payment method
            <input required maxLength={60} value={method} onChange={(event) => setMethod(event.target.value)} disabled={saving} />
          </label>
          <label>Receipt reference (optional)
            <input maxLength={100} value={receipt} onChange={(event) => setReceipt(event.target.value)} disabled={saving} />
          </label>
          <div className="apo-appointment-status-actions">
            <button type="submit" disabled={saving || !method.trim()}>{saving ? "Saving…" : "Record ₱500 payment"}</button>
            <button type="button" className="apo-consultation-payment-cancel" disabled={saving} onClick={() => {
              setShowForm(false);
              setError("");
            }}>Cancel</button>
          </div>
        </form>
      ) : canRecord && !loading && !loadError && (
        <div className="apo-appointment-status-actions">
          <button type="button" onClick={() => setShowForm(true)}>Record consultation payment</button>
        </div>
      )}
    </section>
  );
}
