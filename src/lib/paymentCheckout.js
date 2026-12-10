import { supabase } from "./supabaseClient";

export function isPaymentCheckoutUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    return url.hostname === "checkout.paymongo.com"
      || (["www.paypal.com", "www.sandbox.paypal.com"].includes(url.hostname)
        && ["/checkoutnow", "/checkoutnow/"].includes(url.pathname));
  } catch { return false; }
}

export async function invokeOrderCheckout(body) {
  try {
    let result = await supabase.functions.invoke("create-paypal-checkout", { body });
    // Historical PayMongo orders keep their original provider. No fallback for new orders.
    if (body.orderId && result.data?.legacyPaymongo === true && !result.error) {
      if (body.providerOnly) return { data: { provider: "paymongo" }, error: null };
      result = await supabase.functions.invoke("create-paymongo-checkout", { body });
      if (result.data) result.data = { ...result.data, provider: "paymongo" };
    }
    return result;
  } catch (error) {
    return { data: null, error };
  }
}

export async function readOrderPayments(args) {
  const result = await supabase.rpc("get_order_payment_records_with_paypal", args);
  return result.error?.code === "PGRST202" ? supabase.rpc("get_order_payment_records", args) : result;
}
