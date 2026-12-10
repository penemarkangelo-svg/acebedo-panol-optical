import { getVerifiedPayments, manilaDayKey } from "./superAdminReportData";

const DAY_MS = 86_400_000;
const periodDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });
const dayLabel = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
const monthLabel = new Intl.DateTimeFormat("en-PH", { month: "short", year: "numeric", timeZone: "Asia/Manila" });

function parseDay(key) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(key || "")) return null;
  const value = new Date(`${key}T00:00:00+08:00`);
  return Number.isFinite(value.getTime()) && manilaDayKey.format(value) === key ? value : null;
}

export function getAdminSalesRange(period, startKey, lastKey, now = new Date()) {
  const todayKey = manilaDayKey.format(now);
  const today = parseDay(todayKey);
  let start;
  let last = today;
  if (period === "last7" || period === "last30") {
    start = new Date(today.getTime() - (period === "last7" ? 6 : 29) * DAY_MS);
  } else if (period === "month") {
    start = parseDay(`${todayKey.slice(0, 7)}-01`);
  } else if (period === "custom") {
    start = parseDay(startKey);
    last = parseDay(lastKey);
  }
  if (!start || !last || start > last || last > today) return null;
  const end = new Date(last.getTime() + DAY_MS);
  return {
    start, end,
    startKey: manilaDayKey.format(start),
    lastKey: manilaDayKey.format(last),
    label: start.getTime() === last.getTime() ? periodDate.format(start) : `${periodDate.format(start)} – ${periodDate.format(last)}`,
    byMonth: (end - start) / DAY_MS > 31,
  };
}

export function getAdminSalesSummary(result, range) {
  const payments = getVerifiedPayments(result, range);
  if (!payments) return null;
  const points = new Map();
  for (let time = range.start.getTime(); time < range.end.getTime(); time += DAY_MS) {
    const date = new Date(time);
    const dayKey = manilaDayKey.format(date);
    const key = range.byMonth ? dayKey.slice(0, 7) : dayKey;
    if (!points.has(key)) points.set(key, { key, label: (range.byMonth ? monthLabel : dayLabel).format(date), cents: 0 });
  }
  let totalCents = 0;
  for (const { date, amount } of payments) {
    const dayKey = manilaDayKey.format(date);
    const key = range.byMonth ? dayKey.slice(0, 7) : dayKey;
    const cents = Math.round(amount * 100);
    points.get(key).cents += cents;
    totalCents += cents;
  }
  return {
    total: totalCents / 100,
    count: payments.length,
    points: [...points.values()].map(({ cents, ...point }) => ({ ...point, amount: cents / 100 })),
  };
}
