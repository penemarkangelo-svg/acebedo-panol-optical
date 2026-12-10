import StatusIcon from "../../components/StatusIcon";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, RefreshCw, X } from "lucide-react";
import {
  ArrowRightIcon,
  BagIcon,
  BoxIcon,
  CalendarIcon,
  CardIcon,
  DangerIcon,
  GraphUpIcon,
  MagnifierIcon,
  PulseIcon,
} from "@solar-icons/react/linear";
import { supabase } from "../../lib/supabaseClient";
import { getInventoryRows } from "../../utils/productInventory";
import { getAdminSalesRange, getAdminSalesSummary } from "./adminSalesData";
import "../../styles/AdminDashboard.css";

const money = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  maximumFractionDigits: 0,
});

function manilaDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${value.year}-${value.month}-${value.day}`;
}

function formatTime(value) {
  if (!value) return "Time not set";
  const [hours, minutes] = value.split(":");
  return new Intl.DateTimeFormat("en-PH", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Manila",
  }).format(new Date(`2020-01-01T${hours}:${minutes}:00+08:00`));
}

function formatRelativeTime(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-PH", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Manila",
  }).format(new Date(value));
}

const initialData = { pendingPayments: [], orders: [], orderCount: 0, appointments: [], appointmentCount: 0, products: [], productCount: 0 };

export default function AdminDashboard() {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(true);
  const [failures, setFailures] = useState({});
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [salesPeriod, setSalesPeriod] = useState("last7");
  const [salesRange, setSalesRange] = useState(() => getAdminSalesRange("last7"));
  const [salesStart, setSalesStart] = useState(salesRange.startKey);
  const [salesEnd, setSalesEnd] = useState(salesRange.lastKey);
  const [salesRangeError, setSalesRangeError] = useState("");
  const [salesResult, setSalesResult] = useState(null);
  const [salesFilterOpen, setSalesFilterOpen] = useState(false);
  const salesFilterRef = useRef(null);
  const salesFilterButtonRef = useRef(null);
  const salesFilterSelectRef = useRef(null);
  const today = manilaDate();
  const dateLabel = new Intl.DateTimeFormat("en-PH", {
    dateStyle: "full",
    timeZone: "Asia/Manila",
  }).format(new Date());

  useEffect(() => {
    if (!salesFilterOpen) return undefined;
    salesFilterSelectRef.current?.focus();
    function dismissOutside(event) {
      if (!salesFilterRef.current?.contains(event.target)) setSalesFilterOpen(false);
    }
    function dismissOnEscape(event) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setSalesFilterOpen(false);
      salesFilterButtonRef.current?.focus();
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [salesFilterOpen]);

  function closeSalesFilter() {
    setSalesFilterOpen(false);
    salesFilterButtonRef.current?.focus();
  }

  useEffect(() => {
    const controller = new AbortController();
    async function loadSales() {
      let summary = null;
      try {
        const result = await supabase.rpc("get_order_payment_records").abortSignal(controller.signal);
        summary = getAdminSalesSummary(result, salesRange);
      } catch {
        // Keep unavailable data distinct from a successful range with zero sales.
      }
      if (!controller.signal.aborted) setSalesResult({ range: salesRange, refreshKey, summary });
    }
    loadSales();
    return () => controller.abort();
  }, [salesRange, refreshKey]);

  useEffect(() => {
    let current = true;
    async function loadDashboard() {
      setLoading(true);
      const [pendingPaymentsResult, ordersResult, appointmentsResult, productsResult] = await Promise.all([
        supabase.from("payments").select("id, amount, status").eq("status", "pending"),
        supabase.from("orders").select("id, customer_name, order_status, total, created_at, updated_at", { count: "exact" }).order("created_at", { ascending: false }).limit(5),
        supabase.from("appointments").select("id, customer_name, appointment_time, status", { count: "exact" }).eq("appointment_date", today).order("appointment_time", { ascending: true }).limit(12),
        supabase.from("products").select("id, name, type, stock, reserved_stock, low_stock_threshold, product_colors(id, color_name, stock, reserved_stock, low_stock_threshold)").order("name", { ascending: true }),
      ]);

      if (!current) return;
      const outOfStockItems = getInventoryRows(productsResult.data || []).filter((row) => row.status === "out");
      const results = [
        ["pendingPayments", pendingPaymentsResult],
        ["orders", ordersResult],
        ["appointments", appointmentsResult],
        ["products", productsResult],
      ];
      setFailures(Object.fromEntries(results.map(([name, result]) => [name, Boolean(result.error)])));
      setData({
        pendingPayments: pendingPaymentsResult.data || [],
        orders: ordersResult.data || [],
        orderCount: ordersResult.count || 0,
        appointments: appointmentsResult.data || [],
        appointmentCount: appointmentsResult.count || 0,
        products: outOfStockItems,
        productCount: outOfStockItems.length,
      });
      setLoading(false);
    }
    loadDashboard();
    return () => { current = false; };
  }, [today, refreshKey]);

  const salesLoading = salesResult?.range !== salesRange || salesResult?.refreshKey !== refreshKey;
  const salesSummary = salesLoading ? null : salesResult.summary;
  const dailySales = useMemo(() => salesSummary?.points || getAdminSalesSummary({ data: [] }, salesRange).points, [salesSummary, salesRange]);
  const maxSales = Math.max(...dailySales.map((day) => day.amount), 1);
  const salesUnavailable = salesLoading || !salesSummary;
  const salesChartMessage = salesLoading ? "Loading sales overview."
    : !salesSummary ? "Sales data is unavailable or incomplete for this period."
      : salesSummary.count === 0 ? "No verified payments recorded in this period." : "";

  function changeSalesPeriod(value) {
    setSalesPeriod(value);
    setSalesRangeError("");
    if (value !== "custom") {
      const range = getAdminSalesRange(value);
      setSalesRange(range);
      setSalesStart(range.startKey);
      setSalesEnd(range.lastKey);
      closeSalesFilter();
    }
  }

  function applySalesDates(event) {
    event.preventDefault();
    if (salesPeriod !== "custom") return;
    const range = getAdminSalesRange("custom", salesStart, salesEnd);
    setSalesRangeError(range ? "" : "Choose valid dates with the start on or before the end, up to today.");
    if (range) {
      setSalesRange(range);
      closeSalesFilter();
    }
  }
  const pendingAppointments = data.appointments.filter((appointment) => appointment.status === "pending");
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const matchesSearch = (...values) => !normalizedSearch || values.some((value) => String(value ?? "").toLowerCase().includes(normalizedSearch));
  const visibleOrders = data.orders.filter((order) => matchesSearch(order.id, order.customer_name, order.order_status));
  const visibleProducts = data.products.filter((row) => matchesSearch(row.product.name, row.color?.color_name));
  const visibleAppointments = data.appointments.filter((appointment) => matchesSearch(appointment.customer_name, appointment.status, appointment.appointment_time));
  const latestActivity = visibleOrders.slice(0, 4);
  const displayedSearchMatches = visibleOrders.length + Math.min(visibleProducts.length, 5) + Math.min(visibleAppointments.length, 5);
  const hasPendingActions = (!failures.pendingPayments && data.pendingPayments.length > 0)
    || (!failures.appointments && pendingAppointments.length > 0)
    || (!failures.products && data.productCount > 0);
  const hasActionFailures = failures.pendingPayments || failures.appointments || failures.products;
  const retryDashboard = () => {
    setLoading(true);
    if (salesPeriod !== "custom") setSalesRange(getAdminSalesRange(salesPeriod));
    setRefreshKey((key) => key + 1);
  };

  return (
    <div className="apo-dashboard">
      <header className="apo-dashboard-header">
        <div className="apo-dashboard-title-row">
          <div><p className="apo-dashboard-eyebrow">Administration</p><h1>Dashboard</h1><p className="apo-dashboard-date">{dateLabel}</p></div>
          <div className="apo-dashboard-header-actions">
            <form className="apo-dashboard-search" role="search" onSubmit={(event) => event.preventDefault()}>
              <MagnifierIcon size={17} aria-hidden="true" />
              <input type="search" aria-label="Filter the recent orders, out-of-stock products, and today's appointments shown on this dashboard" placeholder="Filter dashboard lists…" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} />
              {searchQuery && <button type="button" className="apo-dashboard-search-clear" aria-label="Clear dashboard search" onClick={() => setSearchQuery("")}>Clear</button>}
            </form>
            {normalizedSearch && <span className="apo-dashboard-search-status" role="status">{loading ? "Updating dashboard lists..." : failures.orders || failures.products || failures.appointments ? "Some lists are unavailable; matches may be incomplete." : `${displayedSearchMatches} matching ${displayedSearchMatches === 1 ? "item" : "items"} shown`}</span>}
            <Link className="apo-dashboard-primary-action" to="/admin/orders"><BagIcon size={15} />View orders</Link>
          </div>
        </div>
      </header>

      <section className="apo-dashboard-metrics" aria-label="Business overview">
        <article className="apo-metric-card apo-metric-card--brand"><div className="apo-metric-label"><span>Payments collected</span><CardIcon size={16} /></div><strong>{salesUnavailable ? "—" : money.format(salesSummary.total)}</strong><small>{!salesLoading && !salesSummary ? "Payment data unavailable" : `Verified payments · ${salesRange.label}`}</small></article>
        <article className="apo-metric-card"><div className="apo-metric-label"><span>Orders received</span><BagIcon size={16} /></div><strong>{loading || failures.orders ? "—" : data.orderCount}</strong><small>{failures.orders ? "Order data unavailable" : "All recorded orders"}</small></article>
        <article className="apo-metric-card"><div className="apo-metric-label"><span>Today’s appointments</span><CalendarIcon size={16} /></div><strong>{loading || failures.appointments ? "—" : data.appointmentCount}</strong><small>{failures.appointments ? "Appointment data unavailable" : `${pendingAppointments.length} awaiting confirmation`}</small></article>
        <article className="apo-metric-card apo-metric-card--alert"><div className="apo-metric-label"><span>Out of stock</span><BoxIcon size={16} /></div><strong>{loading || failures.products ? "-" : data.productCount}</strong><small>{failures.products ? "Stock data unavailable" : "Inventory items with no available units"}</small></article>
      </section>

      <div className="apo-dashboard-columns">
        <div className="apo-dashboard-primary-column">
          <section className="apo-dashboard-panel apo-sales-panel">
            <div className="apo-panel-heading"><div><h2>Sales overview</h2><p>Verified payments · {salesRange.label} (PHT)</p></div>
              <div className="apo-sales-heading-actions">
                <div className="apo-sales-filter-anchor" ref={salesFilterRef}>
                  <button ref={salesFilterButtonRef} type="button" className="apo-sales-filter-toggle" aria-expanded={salesFilterOpen} aria-haspopup="dialog" aria-controls="apo-sales-date-filter" onClick={() => setSalesFilterOpen((open) => !open)}><CalendarDays size={16} aria-hidden="true" />Dates</button>
                  {salesFilterOpen && <div id="apo-sales-date-filter" className="apo-sales-filter-popover" role="dialog" aria-label="Sales date filter">
                    <div className="apo-sales-filter-heading"><h3>Sales period</h3><button type="button" onClick={closeSalesFilter} aria-label="Close sales date filter"><X size={16} aria-hidden="true" /></button></div>
                    <form className="apo-sales-filters" onSubmit={applySalesDates}>
                      <label><span>Period</span><select ref={salesFilterSelectRef} value={salesPeriod} onChange={(event) => changeSalesPeriod(event.target.value)}><option value="last7">Last 7 days</option><option value="last30">Last 30 days</option><option value="month">This month</option><option value="custom">Custom dates</option></select></label>
                      {salesPeriod === "custom" && <>
                        <label><span>From</span><input type="date" value={salesStart} max={salesEnd || today} required onChange={(event) => { setSalesStart(event.target.value); setSalesRangeError(""); }} /></label>
                        <label><span>To</span><input type="date" value={salesEnd} min={salesStart || undefined} max={today} required onChange={(event) => { setSalesEnd(event.target.value); setSalesRangeError(""); }} /></label>
                        <button type="submit">Apply dates</button>
                      </>}
                    </form>
                    {salesRangeError && <p className="apo-sales-range-error" role="alert">{salesRangeError}</p>}
                  </div>}
                </div>
                <button type="button" className="apo-sales-refresh" onClick={retryDashboard} disabled={salesLoading} aria-label={salesLoading ? "Refreshing sales data" : "Refresh sales data"} title={salesLoading ? "Refreshing." : "Refresh sales data"}><RefreshCw size={16} aria-hidden="true" /></button>
              </div>
            </div>
            <div className="apo-sales-summary"><strong>{salesUnavailable ? "—" : salesSummary.count}</strong><span><GraphUpIcon size={14} /> Verified transactions{salesRange.byMonth ? " · Shown by month" : ""}</span></div>
            <div className="apo-sales-chart-wrap" role="region" aria-label="Sales chart" tabIndex={0}>
              <div className={`apo-sales-chart${salesChartMessage ? " is-empty" : ""}`} style={{ "--apo-sales-columns": dailySales.length, minWidth: `${Math.max(7, dailySales.length) * (salesRange.byMonth ? 72 : 54)}px` }} role={salesChartMessage ? "group" : "img"} aria-label={`Verified payments for ${salesRange.label}, ${salesRange.byMonth ? "by month" : "by day"}`} aria-busy={salesLoading}>
                {dailySales.map((day) => <div className="apo-chart-day" key={day.key} title={day.key} aria-hidden={salesUnavailable || undefined}>
                  <span className="apo-chart-value">{!salesUnavailable && day.amount ? money.format(day.amount) : ""}</span>
                  <div className="apo-chart-track"><div className={`apo-chart-bar${day.key === today ? " is-today" : ""}`} style={{ height: `${!salesUnavailable && day.amount ? (day.amount / maxSales) * 100 : 0}%` }} /></div>
                  <span className="apo-chart-label">{day.key === today ? "Today" : day.label}</span>
                </div>)}
              </div>
              {salesChartMessage && <p className="apo-sales-chart-message" role="status">{salesChartMessage}</p>}
            </div>
          </section>

          <section className="apo-dashboard-panel apo-table-panel">
            <div className="apo-panel-heading"><div><h2>Recent orders</h2><p>Most recently received</p></div><Link to="/admin/orders" className="apo-panel-link">All orders <ArrowRightIcon size={14} /></Link></div>
            <div className="apo-dashboard-table-wrap" role="region" aria-label="Recent orders table" tabIndex="0"><table className="apo-dashboard-table"><thead><tr><th>Order</th><th>Customer</th><th>Amount</th><th>Status</th><th>Received</th></tr></thead><tbody>
              {visibleOrders.map((order) => <tr key={order.id}><td>#{order.id}</td><td>{order.customer_name || "Customer"}</td><td>{money.format(Number(order.total || 0))}</td><td><span className={`apo-status-pill apo-status-pill--${(order.order_status || "unknown").toLowerCase().replaceAll("_", "-")}`}><StatusIcon status={order.order_status} />{(order.order_status || "Unknown").replaceAll("_", " ")}</span></td><td>{formatRelativeTime(order.created_at)}</td></tr>)}
              {!loading && failures.orders && <tr><td colSpan="5" className="apo-dashboard-table-empty">Order information is unavailable right now.</td></tr>}
              {!loading && !failures.orders && visibleOrders.length === 0 && <tr><td colSpan="5" className="apo-dashboard-table-empty">{normalizedSearch ? "No matching orders in the recent list." : "No orders to display."}</td></tr>}
              {loading && <tr><td colSpan="5" className="apo-dashboard-table-empty">Loading recent orders…</td></tr>}
            </tbody></table></div>
          </section>

          <section className="apo-dashboard-panel apo-table-panel apo-stock-panel">
            <div className="apo-panel-heading"><div><h2>Stock needs attention</h2><p>Products and color variants with no available units</p></div><span className="apo-panel-count">{loading || failures.products ? "-" : data.productCount} items</span></div>
            <div className="apo-dashboard-table-wrap" role="region" aria-label="Out-of-stock inventory table" tabIndex="0"><table className="apo-dashboard-table apo-dashboard-table--stock"><thead><tr><th>Product / color</th><th>Available</th><th>Status</th></tr></thead><tbody>
              {visibleProducts.slice(0, 5).map((row) => <tr key={row.id}><td>{row.product.name}{row.color ? ` · ${row.color.color_name}` : ""}</td><td>{row.available}</td><td><span className="apo-stock-flag"><DangerIcon size={13} />Out of stock</span></td></tr>)}
              {!loading && failures.products && <tr><td colSpan="3" className="apo-dashboard-table-empty">Stock information is unavailable right now.</td></tr>}
              {!loading && !failures.products && visibleProducts.length === 0 && <tr><td colSpan="3" className="apo-dashboard-table-empty">{normalizedSearch ? "No matching products in the stock list." : "No out-of-stock products found."}</td></tr>}
              {loading && <tr><td colSpan="3" className="apo-dashboard-table-empty">Loading stock…</td></tr>}
            </tbody></table></div>
          </section>
        </div>

        <aside className="apo-dashboard-side-column" aria-label="Today and activity">
          <section className="apo-side-section">
            <div className="apo-side-heading">
              <h2>Action required</h2>
              <span>{new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" }).format(new Date())}</span>
            </div>
            {loading ? <p className="apo-side-empty" role="status">Checking tasks…</p> : <>
              {!failures.pendingPayments && data.pendingPayments.length > 0 && <Link to="/admin/orders" className="apo-action-row"><span className="apo-action-icon"><CardIcon size={16} /></span><span><strong>Review {data.pendingPayments.length} pending {data.pendingPayments.length === 1 ? "payment" : "payments"}</strong><small>Check the linked orders</small></span><ArrowRightIcon size={15} /></Link>}
              {!failures.appointments && pendingAppointments.length > 0 && <Link to="/admin/appointments" className="apo-action-row"><span className="apo-action-icon"><CalendarIcon size={16} /></span><span><strong>Review {pendingAppointments.length} pending {pendingAppointments.length === 1 ? "appointment" : "appointments"}</strong><small>Pending appointments today</small></span><ArrowRightIcon size={15} /></Link>}
              {!failures.products && data.productCount > 0 && <Link to="/admin/inventory" className="apo-action-row"><span className="apo-action-icon"><DangerIcon size={16} /></span><span><strong>Review {data.productCount} out-of-stock {data.productCount === 1 ? "item" : "items"}</strong><small>Check inventory availability</small></span><ArrowRightIcon size={15} /></Link>}
              {!hasPendingActions && !hasActionFailures && <p className="apo-side-empty">No tasks need attention right now.</p>}
              {hasActionFailures && <div className="apo-action-unavailable" role="status"><p>{[failures.pendingPayments && "Payment status", failures.appointments && "Appointment status", failures.products && "Stock status"].filter(Boolean).join(" · ")} unavailable. Some tasks may not be shown.</p><button type="button" className="apo-dashboard-retry" onClick={retryDashboard}>Retry</button></div>}
            </>}
          </section>

          <section className="apo-side-section"><div className="apo-side-heading"><h2>Today’s appointments</h2><span>{loading || failures.appointments ? "—" : `${data.appointmentCount} scheduled`}</span></div>
            {visibleAppointments.slice(0, 5).map((appointment) => <div className="apo-appointment-row" key={appointment.id}><time>{formatTime(appointment.appointment_time)}</time><span><strong>{appointment.customer_name || "Customer"}</strong><small>Eye care appointment</small></span><span className={`apo-status-pill apo-status-pill--${(appointment.status || "unknown").toLowerCase()}`}>{appointment.status || "Unknown"}</span></div>)}
            {!loading && failures.appointments && <p className="apo-side-empty">Appointment information is unavailable right now.</p>}
            {!loading && !failures.appointments && visibleAppointments.length === 0 && <p className="apo-side-empty">{normalizedSearch && data.appointments.length > 0 ? "No matching appointments today." : "No appointments scheduled for today."}</p>}
            {loading && <p className="apo-side-empty">Loading appointments…</p>}
          </section>

          <section className="apo-side-section apo-activity-section"><div className="apo-side-heading"><h2>Recent order activity</h2></div>
            {latestActivity.map((order) => <div className="apo-activity-row" key={order.id}><span className="apo-activity-icon"><PulseIcon size={14} /></span><span><strong>Order #{order.id} received</strong><small>{order.customer_name || "Customer"} · {(order.order_status || "pending").replaceAll("_", " ")}</small></span><time>{formatRelativeTime(order.created_at)}</time></div>)}
            {!loading && failures.orders && <p className="apo-side-empty">Recent order activity is unavailable right now.</p>}
            {!loading && !failures.orders && latestActivity.length === 0 && <p className="apo-side-empty">No recent order activity.</p>}
            {loading && <p className="apo-side-empty">Loading activity…</p>}
          </section>
        </aside>
      </div>
      <footer className="apo-dashboard-footer"><span>Information shown is based on current records and permissions.</span><span>Currency: PHP · Store time: PHT (UTC+8)</span></footer>
    </div>
  );
}
