import StatusIcon from "../../components/StatusIcon";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { supabase } from "../../lib/supabaseClient";
import { readOrderPayments } from "../../lib/paymentCheckout";
import { getAppointmentReference } from "../../appointments/appointmentUtils";
import { formatPaymentAmount as formatMoney, formatPaymentDate as formatDate, getPaymentMethod, getPaymentStatus, paymentStatuses } from "./paymentDetails";
import "../../styles/AdminPayments.css";

const PAYMENT_STATUSES = [
  ["all", "All statuses"],
  ...Object.entries(paymentStatuses),
];
const PAYMENTS_PER_PAGE = 5;

function paymentReference(id) {
  return `PAY-${id}`;
}

function orderReference(id) {
  return `#APO-${id}`;
}

function consultationReference(payment) {
  return getAppointmentReference({ id: payment.appointment_id, appointment_date: payment.appointment_date });
}

function getStatusDisplay(payment) {
  const status = getPaymentStatus(payment);
  return Object.hasOwn(paymentStatuses, status)
    ? { tone: status, label: paymentStatuses[status] }
    : { tone: "unknown", label: "Unknown" };
}

function PaymentDetails({ payment, onClose }) {
  const order = payment.order;
  const status = getStatusDisplay(payment);
  const isManualReview = order?.order_status === "manual_review";

  return (
    <div className="apo-payment-overlay" role="presentation">
      <button className="apo-payment-backdrop" type="button" aria-label="Close payment details" onClick={onClose} />
      <aside className="apo-payment-drawer" role="dialog" aria-modal="true" aria-labelledby="apo-payment-drawer-title">
        <header className="apo-payment-drawer-header">
          <div><p className="apo-payment-eyebrow">Payment record</p><h2 id="apo-payment-drawer-title">{paymentReference(payment.id)}</h2><p>Created {formatDate(payment.created_at)}</p></div>
          <button className="apo-payment-close" type="button" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="apo-payment-drawer-content">
          {isManualReview && <div className="apo-payment-hold-note"><AlertCircle size={17} /><p><strong>Related order is on manual review.</strong> Payment confirmation does not make this order ready for fulfillment. Follow the payment and inventory reconciliation workflow before staff prepare or release it.</p></div>}

          <section className="apo-payment-detail-section">
            <div className="apo-payment-section-heading"><ShieldCheck size={16} /><h3>Payment status</h3></div>
            <div className={`apo-payment-detail-status is-${status.tone}`}><StatusIcon status={status.tone === "cancelled" ? "closed" : status.tone} size={18} /><div><strong>{status.label}</strong><small>{payment.paid_at ? `Paid at ${formatDate(payment.paid_at)}` : payment.status === "paid" ? "Payment time unavailable" : "No payment confirmed"}</small></div></div>
          </section>

          <section className="apo-payment-detail-section">
            <div className="apo-payment-section-heading"><FileText size={16} /><h3>Payment details</h3></div>
            <dl className="apo-payment-detail-grid">
              <div><dt>{payment.status === "paid" ? "Amount paid" : "Payment amount"}</dt><dd className="apo-payment-amount">{formatMoney(payment.amount)}</dd></div>
              <div><dt>Method</dt><dd>{getPaymentMethod(payment.payment_method)}</dd></div>
              <div><dt>Provider</dt><dd>{{ paymongo: "PayMongo", paypal: "PayPal" }[payment.provider] || payment.provider || "-"}</dd></div>
              <div><dt>Currency</dt><dd>{payment.currency || "PHP"}</dd></div>
              <div className="apo-payment-reference-field"><dt>Provider payment reference</dt><dd>{payment.paypal_capture_id || payment.paymongo_payment_id || "Not assigned"}</dd></div>
              {payment.paypal_order_id && <div className="apo-payment-reference-field"><dt>PayPal Order ID</dt><dd>{payment.paypal_order_id}</dd></div>}
              {payment.paymongo_checkout_session_id && <div className="apo-payment-reference-field"><dt>Checkout Session ID</dt><dd>{payment.paymongo_checkout_session_id}</dd></div>}
              {payment.reservation_expires_at && <div><dt>Payment deadline (PH time)</dt><dd>{formatDate(payment.reservation_expires_at)}</dd></div>}
              <div><dt>Last updated</dt><dd>{formatDate(payment.updated_at)}</dd></div>
            </dl>
          </section>

          <section className="apo-payment-detail-section">
            <div className="apo-payment-section-heading"><UserRound size={16} /><h3>Related order</h3></div>
            <dl className="apo-payment-detail-grid">
              <div><dt>Order</dt><dd>{order ? orderReference(order.id) : orderReference(payment.order_id)}</dd></div>
              <div><dt>Customer</dt><dd>{order?.customer_name || "Order details unavailable"}</dd></div>
              <div><dt>Order status</dt><dd className="apo-payment-capitalize">{order?.order_status?.replaceAll("_", " ") || "Unavailable"}</dd></div>
              <div><dt>Fulfillment</dt><dd>{order?.fulfillment_method ? order.fulfillment_method.replaceAll("_", " ") : "Unavailable"}</dd></div>
            </dl>
          </section>

          <div className="apo-payment-readonly-note"><ShieldCheck size={15} /><p>Payment status is read-only here. It changes only through the trusted payment confirmation workflow; staff cannot mark a payment as paid manually.</p></div>
        </div>
        <footer className="apo-payment-drawer-footer">
          {order && <Link to={`/admin/orders/${order.id}`} onClick={onClose}>View order <ArrowRight size={14} /></Link>}
          <button type="button" onClick={onClose}>Close</button>
        </footer>
      </aside>
    </div>
  );
}

export default function AdminPayments() {
  const [searchParams] = useSearchParams();
  const isConsultation = searchParams.get("type") === "consultation";
  return <PaymentDirectory key={isConsultation ? "consultation" : "orders"} isConsultation={isConsultation} />;
}

async function fetchPayments(isConsultation) {
  const { data, error } = await (isConsultation
    ? supabase.rpc("get_consultation_payment_records") : readOrderPayments());
  if (error) {
    console.error("Could not load the payment ledger:", error);
    return { payments: [], error, ordersUnavailable: false };
  }
  const payments = data || [];
  if (isConsultation || payments.length === 0) {
    return { payments, error: null, ordersUnavailable: false };
  }

  const orderIds = [...new Set(payments.map((payment) => payment.order_id))];
  const { data: orders, error: orderError } = await supabase
    .from("orders")
    .select("id, customer_name, email, fulfillment_method, order_status, created_at")
    .in("id", orderIds);
  if (orderError) console.error("Could not load related payment orders:", orderError);
  const orderById = new Map((orders || []).map((order) => [order.id, order]));
  return {
    payments: payments.map((payment) => ({ ...payment, order: orderById.get(payment.order_id) || null })),
    error: null,
    ordersUnavailable: Boolean(orderError),
  };
}

function PaymentDirectory({ isConsultation }) {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [ordersUnavailable, setOrdersUnavailable] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageJump, setPageJump] = useState("");
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    fetchPayments(isConsultation).then(({ payments, error, ordersUnavailable }) => {
      if (!active) return;
      setPayments(payments);
      setLoadError(error);
      setOrdersUnavailable(ordersUnavailable);
      setLoading(false);
    });
    return () => { active = false; };
  }, [isConsultation, revision]);

  function refreshPayments() {
    setLoading(true);
    setLoadError(null);
    setRevision((current) => current + 1);
  }

  const filteredPayments = useMemo(() => payments.filter((payment) => {
    const query = search.trim().toLowerCase();
    if (isConsultation) {
      return !query || [
        consultationReference(payment), payment.customer_name, payment.payment_method,
        payment.receipt_reference, payment.recorded_by_name,
      ].some((value) => String(value || "").toLowerCase().includes(query));
    }
    const matchesSearch = !query || [
      paymentReference(payment.id),
      payment.paymongo_payment_id,
      payment.paymongo_checkout_session_id,
      payment.paypal_order_id,
      payment.paypal_capture_id,
      orderReference(payment.order_id),
      payment.order?.customer_name,
      payment.order?.email,
      paymentStatuses[getPaymentStatus(payment)],
    ].some((value) => String(value || "").toLowerCase().includes(query));
    return matchesSearch && (statusFilter === "all" || getPaymentStatus(payment) === statusFilter);
  }), [isConsultation, payments, search, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredPayments.length / PAYMENTS_PER_PAGE));
  const page = Math.min(currentPage, pageCount);
  const start = (page - 1) * PAYMENTS_PER_PAGE;
  const visiblePayments = filteredPayments.slice(start, start + PAYMENTS_PER_PAGE);
  const firstPageButton = Math.max(1, Math.min(page - 2, pageCount - 4));
  const pageButtons = Array.from({ length: Math.min(5, pageCount) }, (_, index) => firstPageButton + index);

  function goToPage(nextPage) {
    setCurrentPage(nextPage);
    setPageJump("");
  }

  function submitPageJump(event) {
    event.preventDefault();
    const requestedPage = Number(pageJump);
    if (Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= pageCount) {
      goToPage(requestedPage);
    }
  }

  const permissionError = loadError && (loadError.code === "42501" || loadError.code === "PGRST301" || /permission|row-level security|not allowed/i.test(loadError.message || ""));

  return (
    <div className="apo-payments-page">
      <header className="apo-payments-header">
        <div><h1>Payment Management</h1><p className="apo-payments-subtitle">Review order payments and in-person consultation payments. Times are shown in Philippine time.</p></div>
        <button className="apo-payments-refresh" type="button" onClick={refreshPayments} disabled={loading} aria-label="Refresh payments">
          {loading ? <Loader2 size={15} className="is-spinning" /> : <RefreshCw size={15} />} Refresh
        </button>
      </header>

      <nav className="apo-payments-views" aria-label="Payment type">
        <Link to="/admin/payments" aria-current={isConsultation ? undefined : "page"}>Order payments</Link>
        <Link to="/admin/payments?type=consultation" aria-current={isConsultation ? "page" : undefined}>Consultation payments</Link>
      </nav>

      <section className="apo-payments-directory">
        <div className="apo-payments-directory-heading"><div><h2>{isConsultation ? "Consultation payments" : "Payment records"}</h2><span>{loadError ? "Unavailable" : `${filteredPayments.length} ${filteredPayments.length === 1 ? "record" : "records"}`}</span></div><span>{isConsultation ? "Newest first · Paid at Acebedo" : "Newest first · QR Ph through PayMongo"}</span></div>
        <div className={`apo-payments-filters${isConsultation ? " is-consultation" : ""}`}>
          <label className="apo-payments-search"><Search size={16} /><input value={search} onChange={(event) => {
            setSearch(event.target.value);
            goToPage(1);
          }} placeholder={isConsultation ? "Search appointment, customer, method, or receipt" : "Search payment, order, customer, or reference"} aria-label="Search payment records" /></label>
          {!isConsultation && <label><span>Status</span><select value={statusFilter} onChange={(event) => {
            setStatusFilter(event.target.value);
            goToPage(1);
          }}>{PAYMENT_STATUSES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
        </div>
        <div className="apo-payments-table-wrap apo-admin-fit-table-wrap"><table className="apo-payments-table apo-admin-fit-table"><thead>
          {isConsultation
            ? <tr><th>Appointment / customer</th><th>Recorded at</th><th>Method</th><th>Amount paid</th><th>Receipt</th><th>Recorded by</th><th>Action</th></tr>
            : <tr><th>Payment</th><th>Order / customer</th><th>Paid at</th><th>Method</th><th>Amount</th><th>Status</th><th>Action</th></tr>}
        </thead>
          <tbody>{loading ? <tr><td className="apo-payments-table-message" colSpan="7"><Loader2 size={17} className="is-spinning" /> Loading payment records…</td></tr>
            : loadError ? <tr><td className="apo-payments-table-message is-error" colSpan="7"><AlertCircle size={18} /><div><strong>{permissionError ? "Payment records are not available to this admin account yet." : "Payment records could not be loaded."}</strong><small>{permissionError ? "Admin read access to the protected payment ledger needs to be enabled before transactions can appear here." : "Refresh to try again. If the problem continues, check payment data access."}</small></div></td></tr>
              : filteredPayments.length === 0 ? <tr><td className="apo-payments-table-message" colSpan="7"><FileText size={18} />{payments.length ? "No payment records match these filters." : "No payment records are available yet."}</td></tr>
              : isConsultation ? visiblePayments.map((payment) => (
                <tr key={payment.appointment_id}>
                  <td><strong>{consultationReference(payment)}</strong><small>{payment.customer_name || "Customer name unavailable"}</small></td>
                  <td>{formatDate(payment.recorded_at)}</td>
                  <td>{payment.payment_method}</td>
                  <td className="apo-payments-amount">{formatMoney(payment.amount)}</td>
                  <td>{payment.receipt_reference || "—"}</td>
                  <td>{payment.recorded_by_name}</td>
                  <td><Link className="apo-payments-view" to={`/admin/appointments?appointment=${payment.appointment_id}&visitService=consultation`}>View appointment <ArrowRight size={14} /></Link></td>
                </tr>
              ))
                : visiblePayments.map((payment) => {
                  const status = getStatusDisplay(payment);
                  return <tr key={payment.id}>
                    <td><strong>{paymentReference(payment.id)}</strong><small>{({ paymongo: "PayMongo", paypal: "PayPal" }[payment.provider] || payment.provider)}</small></td>
                    <td><strong>{orderReference(payment.order_id)}</strong><small>{payment.order?.customer_name || "Customer details unavailable"}</small></td>
                    <td>{formatDate(payment.paid_at)}</td>
                    <td>{getPaymentMethod(payment.payment_method)}</td>
                    <td className="apo-payments-amount">{formatMoney(payment.amount)}</td>
                    <td><span className={`apo-payments-status is-${status.tone}`}><StatusIcon status={status.tone === "cancelled" ? "closed" : status.tone} size={13} />{status.label}</span></td>
                    <td><button className="apo-payments-view" type="button" onClick={() => setSelectedPayment(payment)}>Details <ArrowRight size={14} /></button></td>
                  </tr>;
                })}
          </tbody></table></div>
        <footer className="apo-payments-directory-footer">
          <span>{loading ? "Loading payment records." : loadError ? "Payment record count is unavailable" : `Showing ${visiblePayments.length ? start + 1 : 0}–${start + visiblePayments.length} of ${filteredPayments.length} payment records${payments.length === 500 ? " (latest 500 loaded)" : ""}`}</span>
          {!loading && !loadError && pageCount > 1 && (
            <nav className="apo-payments-pagination" aria-label="Payment pages">
              <button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => goToPage(page - 1)}>‹</button>
              {pageButtons.map((number) => (
                <button key={number} type="button" aria-label={`Page ${number}`}
                  aria-current={number === page ? "page" : undefined} onClick={() => goToPage(number)}>
                  {number}
                </button>
              ))}
              <button type="button" aria-label="Next page" disabled={page === pageCount} onClick={() => goToPage(page + 1)}>›</button>
              <form className="apo-payments-page-jump" onSubmit={submitPageJump}>
                <label>Go to
                  <input type="number" min="1" max={pageCount} step="1" required value={pageJump}
                    onChange={(event) => setPageJump(event.target.value)} placeholder={`e.g. ${Math.min(4, pageCount)}`} aria-label="Go to payment page" />
                </label>
              </form>
            </nav>
          )}
          {ordersUnavailable && <span>Related order information is unavailable</span>}
        </footer>
      </section>

      {!isConsultation && <p className="apo-payments-note"><ShieldCheck size={14} /> Payment confirmation must come from the trusted PayMongo payment workflow. This screen is for reviewing recorded transactions.</p>}
      {selectedPayment && <PaymentDetails payment={selectedPayment} onClose={() => setSelectedPayment(null)} />}
    </div>
  );
}
