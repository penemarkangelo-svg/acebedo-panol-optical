import { useEffect, useState } from "react";
import { Banknote, CalendarCheck, Download, RefreshCw, ShoppingBag } from "lucide-react";
import toast from "react-hot-toast";
import { supabase } from "../../lib/supabaseClient";
import { Metric, OrderBreakdown } from "./SuperAdminOverview";
import SuperAdminSalesReports from "./SuperAdminSalesReports";
import {
  getEligibleSaleOrders, getPaidOrderDates, getReportRange, getVerifiedPayments,
  manilaDayKey, PAYMENT_REPORT_LIMIT, summarizeProductSales, summarizeReport,
} from "./superAdminReportData";
import { downloadReportExcel } from "./superAdminReportExport";
import "../../styles/SuperAdminReports.css";

const PERIODS = [
  ["today", "Today"],
  ["week", "This week"],
  ["month", "This month"],
  ["specific-month", "Specific month"],
  ["year", "Year"],
];

const manilaTimeZone = { timeZone: "Asia/Manila" };
const periodDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", ...manilaTimeZone });
const dailyLabel = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", ...manilaTimeZone });
const weekdayLabel = new Intl.DateTimeFormat("en-PH", { weekday: "long", ...manilaTimeZone });
const monthlyLabel = new Intl.DateTimeFormat("en-PH", { month: "long", ...manilaTimeZone });
const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const number = new Intl.NumberFormat("en-PH");
const BATCH_SIZE = 250;
const ORDER_ID_BATCH_SIZE = 100;
const SALES_ROWS_PER_PAGE = 7;

async function loadRows(makeQuery, signal) {
  const rows = [];
  let lastId;

  while (!signal.aborted) {
    let query = makeQuery().order("id").limit(BATCH_SIZE);
    if (lastId != null) query = query.gt("id", lastId);
    const { data, error } = await query.abortSignal(signal);
    if (error || !data) return null;
    rows.push(...data);
    if (data.length < BATCH_SIZE) return rows;
    lastId = data.at(-1).id;
  }
  return null;
}

async function loadSaleRows(table, fields, orderColumn, orderIds, signal) {
  const batches = [];
  for (let index = 0; index < orderIds.length; index += ORDER_ID_BATCH_SIZE) {
    const ids = orderIds.slice(index, index + ORDER_ID_BATCH_SIZE);
    batches.push(loadRows(() => supabase.from(table).select(fields).in(orderColumn, ids), signal));
  }
  const rows = await Promise.all(batches);
  return rows.some((batch) => batch == null) ? null : rows.flat();
}

async function loadProductSales(payments, range, periods, signal) {
  const paidOrderDates = getPaidOrderDates(payments, range);
  if (!paidOrderDates) return null;

  const paidOrders = await loadSaleRows("orders", "id, order_status, subtotal", "id", [...paidOrderDates.keys()], signal);
  const orders = getEligibleSaleOrders(paidOrders, paidOrderDates);
  if (!orders) return null;

  const items = await loadSaleRows(
    "order_items", "id, order_id, product_id, product_name, brand_name, quantity, subtotal, product:product_id(id, name, type)",
    "order_id", orders.map(({ id }) => id), signal,
  );
  return items && summarizeProductSales({ range, periods, paidOrderDates, orders, items });
}

function formatValue(formatter, value) {
  return value == null ? "—" : formatter.format(value);
}

function OverallSalesTable({ data, byMonth }) {
  const [page, setPage] = useState(0);
  const start = page * SALES_ROWS_PER_PAGE;
  const end = Math.min(start + SALES_ROWS_PER_PAGE, data.rows.length);

  return (
    <>
      <div className="apo-super-table-wrap" role="region" aria-labelledby="apo-report-breakdown" tabIndex={0}>
        <table className="apo-super-table apo-report-table apo-report-overall">
          <thead><tr><th scope="col">{byMonth ? "Month" : "Date"}</th><th scope="col">Product sales</th><th scope="col">Verified payments</th><th scope="col">Orders placed</th><th scope="col">Completed exams</th></tr></thead>
          <tbody>{data.rows.slice(start, end).map((row, index) => {
            const sales = data.productSales?.periodTotals[start + index];
            return (
              <tr key={row.key}>
                <th scope="row">
                  <time className="apo-report-date" dateTime={row.key}>
                    {byMonth ? monthlyLabel.format(row.date) : (
                      <><span>{dailyLabel.format(row.date)}</span><span className="apo-report-weekday">{weekdayLabel.format(row.date)}</span></>
                    )}
                  </time>
                </th>
                <td data-zero={sales === 0}>{formatValue(currency, sales)}</td>
                <td data-zero={row.payment === 0}>{formatValue(currency, row.payment)}</td>
                <td data-zero={row.orders === 0}>{formatValue(number, row.orders)}</td>
                <td data-zero={row.exams === 0}>{formatValue(number, row.exams)}</td>
              </tr>
            );
          })}</tbody>
          <tfoot><tr>
            <th scope="row">Period total</th>
            <td>{formatValue(currency, data.productSales?.total)}</td>
            <td>{formatValue(currency, data.payment)}</td>
            <td>{formatValue(number, data.orders)}</td>
            <td>{formatValue(number, data.exams)}</td>
          </tr></tfoot>
        </table>
      </div>
      {data.rows.length > SALES_ROWS_PER_PAGE && (
        <div className="apo-report-pagination">
          <span role="status">{byMonth ? "Months" : "Dates"} {start + 1}–{end} of {data.rows.length}</span>
          <div className="apo-super-controls" role="group" aria-label="Overall sales pages">
            <button type="button" onClick={() => setPage(page - 1)} disabled={page === 0}>Previous</button>
            <button type="button" onClick={() => setPage(page + 1)} disabled={end === data.rows.length}>Next</button>
          </div>
        </div>
      )}
    </>
  );
}

export default function SuperAdminReports() {
  const todayKey = manilaDayKey.format(new Date());
  const [period, setPeriod] = useState("today");
  const [month, setMonth] = useState(todayKey.slice(0, 7));
  const [year, setYear] = useState(todayKey.slice(0, 4));
  const [applied, setApplied] = useState(() => ({ period: "today", range: getReportRange("today") }));
  const [result, setResult] = useState(null);
  const [invalidRange, setInvalidRange] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { range } = applied;
  const loading = result?.range !== range;
  const data = loading ? null : result.data;
  const canExport = data && [data.payment, data.orders, data.exams].some((value) => value != null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function loadReport() {
      const [paymentResult, orders, exams] = await Promise.allSettled([
        supabase.rpc("get_order_payment_records").abortSignal(signal),
        loadRows(() => supabase.from("orders").select("id, created_at, order_status")
          .gte("created_at", range.start.toISOString()).lt("created_at", range.end.toISOString()), signal),
        loadRows(() => supabase.from("appointments").select("id, appointment_date").eq("status", "completed")
          .gte("appointment_date", range.startKey).lt("appointment_date", range.endKey), signal),
      ]);
      if (signal.aborted) return;
      const paymentRecords = paymentResult.status === "fulfilled" ? paymentResult.value : null;
      const paymentHistoryCapped = paymentRecords?.data?.length >= PAYMENT_REPORT_LIMIT;
      const report = summarizeReport(range, {
        payments: paymentRecords ? getVerifiedPayments(paymentRecords, range) : null,
        orders: orders.status === "fulfilled" ? orders.value : null,
        exams: exams.status === "fulfilled" ? exams.value : null,
      });
      const payments = paymentRecords ? getVerifiedPayments(paymentRecords) : null;
      const productSales = await loadProductSales(payments, range, report.rows, signal).catch(() => null);
      if (!signal.aborted) setResult({ range, data: { ...report, productSales, paymentHistoryCapped } });
    }

    loadReport().catch(() => {
      if (!signal.aborted) setResult({ range, data: null });
    });
    return () => controller.abort();
  }, [range]);

  function applyPeriod(selection) {
    const { period, month, year } = selection;
    const nextRange = getReportRange(period, month, year);
    setInvalidRange(!nextRange);
    if (nextRange) setApplied({ period, month, year, range: nextRange });
  }

  async function exportExcel() {
    if (!canExport || exporting) return;
    setExporting(true);
    try {
      const saved = await downloadReportExcel(data, range);
      if (saved) toast.success("Excel report saved.");
    } catch {
      toast.error("The Excel file could not be saved. Try again.");
    } finally {
      setExporting(false);
    }
  }

  const startLabel = periodDate.format(range.start);
  const endLabel = periodDate.format(range.lastDate);
  const rangeLabel = startLabel === endLabel ? startLabel : `${startLabel} – ${endLabel}`;
  const someUnavailable = !loading && (!data || [data.payment, data.orders, data.exams, data.productSales].some((value) => value == null));

  return (
    <div className="apo-super-overview apo-super-reports">
      <header className="apo-super-header">
        <div><h1>Reports</h1><p>Review sales, verified payments, orders, and completed eye exams.</p></div>
        <div className="apo-super-controls">
          <button type="button" aria-label="Refresh report" title="Refresh report" disabled={loading} onClick={() => applyPeriod(applied)}><RefreshCw size={17} aria-hidden="true" /></button>
          <button type="button" className="apo-report-export" disabled={!canExport || exporting} onClick={exportExcel}>
            <Download size={16} aria-hidden="true" /> {exporting ? "Preparing Excel…" : "Export Excel"}
          </button>
        </div>
      </header>

      <section className="apo-super-panel apo-report-filter" aria-label="Report filters">
        <form className="apo-super-controls apo-report-controls" onSubmit={(event) => {
          event.preventDefault();
          applyPeriod({ period, month, year });
        }}>
          <label>Period <select value={period} onChange={(event) => { setPeriod(event.target.value); setInvalidRange(false); }}>
            {PERIODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          {period === "specific-month" && <label>Month <input type="month" value={month} max={todayKey.slice(0, 7)} required onChange={(event) => setMonth(event.target.value)} /></label>}
          {period === "year" && <label>Year <input type="number" value={year} min="1" max={todayKey.slice(0, 4)} required onChange={(event) => setYear(event.target.value)} /></label>}
          <button type="submit" className="apo-report-apply">Apply</button>
        </form>
        <p className="apo-super-period" aria-live="polite">{rangeLabel} · Philippine time</p>
        {invalidRange && <p className="apo-report-notice" role="alert">Choose a valid month or year up to today.</p>}
      </section>

      <section className="apo-super-metrics apo-report-metrics" aria-label="Report totals" aria-busy={loading}>
        <Metric label="Verified payments" value={formatValue(currency, data?.payment)} description="Payments confirmed in this period" icon={Banknote} featured />
        <Metric label="Orders placed" value={formatValue(number, data?.orders)} description="Orders created in this period" icon={ShoppingBag} />
        <Metric label="Completed eye exams" value={formatValue(number, data?.exams)} description="Completed visits by appointment date" icon={CalendarCheck} />
      </section>
      {someUnavailable && <p className="apo-report-notice" role="status">{data?.paymentHistoryCapped
        ? "The payment history reached its reporting limit. Verified payment and product sales totals are unavailable."
        : "Some totals are unavailable. Refresh the report to try again."}</p>}

      <section className="apo-super-panel" aria-labelledby="apo-report-breakdown">
        <header>
          <h2 id="apo-report-breakdown">Overall sales</h2>
          <p>{range.byMonth ? "Monthly" : "Daily"} totals. Product sales cover paid orders confirmed for fulfillment and exclude shipping.</p>
        </header>
        {loading ? <p className="apo-super-empty" role="status">Loading report.</p>
          : !data ? <p className="apo-super-empty">Report details are unavailable.</p>
            : <OverallSalesTable data={data} byMonth={range.byMonth} />}
      </section>
      <SuperAdminSalesReports sales={data?.productSales} periods={data?.rows} byMonth={range.byMonth} loading={loading} />
      <OrderBreakdown statuses={data?.statuses} total={data?.orders} loading={loading} />
    </div>
  );
}
