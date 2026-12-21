import { supabase } from "./supabaseClient";

export const refundStatusLabels = {
  requested: "Awaiting review",
  declined: "Request declined",
  processing: "Checking with PayPal",
  pending: "Pending with PayPal",
  needs_review: "PayPal verification needed",
  completed: "Refund completed",
  failed: "Refund failed",
};

const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const date = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });

export function formatRefundAmount(minorUnits) {
  return peso.format(Number(minorUnits) / 100);
}

export function formatRefundDate(value) {
  return date.format(new Date(value));
}

export function readCustomerRefunds(orderId) {
  return supabase.rpc("get_customer_order_refunds", { p_order_id: orderId });
}

export function submitRefundRequest(orderId, reason) {
  return supabase.rpc("request_order_refund", { p_order_id: orderId, p_reason: reason });
}

export function listRefundRequests(closed, offset) {
  return supabase.rpc("list_admin_order_refunds", { p_closed: closed, p_offset: offset });
}

export function declineRefundRequest(requestId, note) {
  return supabase.rpc("decline_order_refund", { p_request_id: requestId, p_note: note });
}

export async function handlePayPalRefund(body) {
  const result = await supabase.functions.invoke("refund-paypal-order", { body });
  if (!result.error) return result;
  const context = result.error.context;
  const details = typeof context?.clone === "function" ? await context.clone().json().catch(() => null) : null;
  return { error: new Error(details?.error || "The PayPal refund service is unavailable.") };
}
