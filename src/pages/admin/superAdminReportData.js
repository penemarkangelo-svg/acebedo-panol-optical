import { getProductCategory, PRODUCT_TYPES } from "../../utils/productTypes.js";

export const manilaDayKey = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Asia/Manila" });
export const PAYMENT_REPORT_LIMIT = 500;

export const ORDER_STATUS_GROUPS = [
  { label: "Awaiting payment", values: ["pending"], color: "var(--acebedo-status-waiting)" },
  { label: "In progress", values: ["processing", "confirmed", "out_for_delivery"], color: "var(--acebedo-status-progress)" },
  { label: "Ready for pickup", values: ["ready_for_pickup"], color: "#547F57" },
  { label: "Completed", values: ["completed"], color: "var(--acebedo-status-positive)" },
  { label: "Cancelled", values: ["cancelled"], color: "var(--acebedo-status-neutral)" },
  { label: "Manual review", values: ["manual_review"], color: "var(--acebedo-status-review)" },
];

const DAY_MS = 86_400_000;
const SALE_STATUSES = new Set(["confirmed", "processing", "ready_for_pickup", "out_for_delivery", "completed"]);
const UNCATEGORIZED = { value: "uncategorized", label: "Uncategorized" };
const SALES_CATEGORIES = [...PRODUCT_TYPES, UNCATEGORIZED];

function manilaMidnight(key) {
  return new Date(`${key}T00:00:00+08:00`);
}

export function getReportRange(period, month, year, now = new Date()) {
  const todayKey = manilaDayKey.format(now);
  const today = manilaMidnight(todayKey);
  const tomorrow = new Date(today.getTime() + DAY_MS);
  let start = today;
  let end = tomorrow;

  if (period === "week") {
    const daysSinceMonday = (new Date(`${todayKey}T00:00:00Z`).getUTCDay() + 6) % 7;
    start = new Date(today.getTime() - daysSinceMonday * DAY_MS);
  } else if (period === "month") {
    start = manilaMidnight(`${todayKey.slice(0, 7)}-01`);
  } else if (period === "specific-month") {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith("0000") || month > todayKey.slice(0, 7)) return null;
    start = manilaMidnight(`${month}-01`);
    // From a first-of-month date, 32 days later is always in the next month.
    const nextMonth = manilaDayKey.format(new Date(start.getTime() + 32 * DAY_MS)).slice(0, 7);
    const nextMonthStart = manilaMidnight(`${nextMonth}-01`);
    end = nextMonthStart < tomorrow ? nextMonthStart : tomorrow;
  } else if (period === "year") {
    const currentYear = Number(todayKey.slice(0, 4));
    const reportYear = Number(year);
    if (!Number.isInteger(reportYear) || reportYear < 1 || reportYear > currentYear) return null;
    start = manilaMidnight(`${String(reportYear).padStart(4, "0")}-01-01`);
    if (reportYear < currentYear) end = manilaMidnight(`${String(reportYear + 1).padStart(4, "0")}-01-01`);
  }

  return {
    start,
    end,
    startKey: manilaDayKey.format(start),
    endKey: manilaDayKey.format(end),
    lastDate: new Date(end.getTime() - DAY_MS),
    byMonth: period === "year",
  };
}

export function getVerifiedPayments(result, range) {
  if (result.error || !Array.isArray(result.data) || result.data.length >= PAYMENT_REPORT_LIMIT) return null;
  const payments = [];
  for (const row of result.data) {
    if (row.status !== "paid" || row.currency !== "PHP" || !row.paid_at) continue;
    const date = new Date(row.paid_at);
    if (!Number.isFinite(date.getTime()) || (range && (date < range.start || date >= range.end))) continue;
    const amount = Number(row.amount);
    if (row.amount == null || !Number.isFinite(amount)) return null;
    payments.push({ date, amount, orderId: row.order_id });
  }
  return payments;
}

export function getPaidOrderDates(payments, { start, end }) {
  if (!payments) return null;

  const firstPayments = new Map();
  for (const { date, orderId } of payments) {
    if (orderId == null) {
      if (date >= start && date < end) return null;
      continue;
    }
    const previous = firstPayments.get(orderId);
    if (!previous || date < previous) firstPayments.set(orderId, date);
  }
  // An order's products belong to the first confirmed payment period, even if it was charged again.
  return new Map([...firstPayments].filter(([, date]) => date >= start && date < end));
}

export function getEligibleSaleOrders(orders, paidOrderDates) {
  if (!orders || orders.length !== paidOrderDates.size || orders.some(({ id }) => !paidOrderDates.has(id))) return null;
  return orders.filter(({ order_status }) => SALE_STATUSES.has(order_status));
}

function salesCents(value) {
  const amount = Number(value);
  const cents = Math.round(amount * 100);
  return value != null && amount >= 0 && Number.isSafeInteger(cents) ? cents : null;
}

export function summarizeProductSales({ range, periods, paidOrderDates, orders, items }) {
  const categories = new Map(SALES_CATEGORIES.map(({ value, label }) => [value, {
    value, label, totalCents: 0, periodCents: periods.map(() => 0),
  }]));
  const indexes = new Map(periods.map(({ key }, index) => [key, index]));
  const products = new Map();
  const orderTotals = new Map(orders.map(({ id }) => [id, { cents: 0, lines: 0 }]));

  for (const item of items) {
    const orderTotal = orderTotals.get(item.order_id);
    const cents = salesCents(item.subtotal);
    const units = Number(item.quantity);
    if (!orderTotal || cents == null || !Number.isSafeInteger(units) || units <= 0) return null;

    const day = manilaDayKey.format(paidOrderDates.get(item.order_id));
    const index = indexes.get(range.byMonth ? day.slice(0, 7) : day);
    const category = categories.get(getProductCategory(item.product)) ?? categories.get(UNCATEGORIZED.value);
    const name = item.product?.name || item.product_name || "Unnamed product";
    const key = item.product_id == null
      ? `historical:${JSON.stringify([name, item.brand_name])}`
      : `product:${item.product_id}`;
    const product = products.get(key) ?? { key, name, category: category.label, units: 0, cents: 0 };
    product.units += units;
    product.cents += cents;
    products.set(key, product);
    category.totalCents += cents;
    category.periodCents[index] += cents;
    orderTotal.cents += cents;
    orderTotal.lines += 1;
  }

  // Missing lines or a partial read must never be displayed as a complete sales report.
  if (orders.some(({ id, subtotal }) => {
    const total = orderTotals.get(id);
    return !total.lines || total.cents !== salesCents(subtotal);
  })) return null;

  const rows = [...products.values()].sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  const series = [...categories.values()]
    .filter(({ value }) => value !== UNCATEGORIZED.value || rows.some(({ category }) => category === UNCATEGORIZED.label));

  return {
    products: rows.map(({ cents, ...item }) => ({ ...item, amount: cents / 100 })),
    categories: series.map(({ totalCents, periodCents, ...category }) => ({
      ...category, amount: totalCents / 100, values: periodCents.map((cents) => cents / 100),
    })),
    total: series.reduce((sum, { totalCents }) => sum + totalCents, 0) / 100,
    units: rows.reduce((sum, { units }) => sum + units, 0),
    periodTotals: periods.map((_, index) => series.reduce((sum, category) => sum + category.periodCents[index], 0) / 100),
  };
}

export function summarizeReport(range, { payments, orders, exams }) {
  const keyForDay = (day) => range.byMonth ? day.slice(0, 7) : day;
  const rows = new Map();
  for (let day = range.start.getTime(); day < range.end.getTime(); day += DAY_MS) {
    const date = new Date(day);
    const key = keyForDay(manilaDayKey.format(date));
    if (!rows.has(key)) rows.set(key, { key, date, payment: payments ? 0 : null, orders: orders ? 0 : null, exams: exams ? 0 : null });
  }

  let totalCents = 0;
  for (const { date, amount } of payments || []) {
    const cents = Math.round(amount * 100);
    rows.get(keyForDay(manilaDayKey.format(date))).payment += cents;
    totalCents += cents;
  }

  const statuses = orders ? ORDER_STATUS_GROUPS.map((group) => ({ ...group, count: 0 })) : null;
  const other = { label: "Other", color: "var(--acebedo-border-strong)", count: 0 };
  for (const order of orders || []) {
    rows.get(keyForDay(manilaDayKey.format(new Date(order.created_at)))).orders += 1;
    const status = statuses.find((group) => group.values.includes(order.order_status)) || other;
    status.count += 1;
  }
  if (other.count) statuses.push(other);

  for (const exam of exams || []) rows.get(keyForDay(exam.appointment_date)).exams += 1;

  return {
    rows: [...rows.values()].map((row) => ({ ...row, payment: row.payment == null ? null : row.payment / 100 })),
    payment: payments ? totalCents / 100 : null,
    orders: orders?.length ?? null,
    exams: exams?.length ?? null,
    statuses,
  };
}
