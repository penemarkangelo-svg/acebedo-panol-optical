import { createClient } from "npm:@supabase/supabase-js@2.101.1";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

export function clients(authorization = "") {
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !secret) throw new Error("Checkout server configuration is incomplete.");
  const auth = { persistSession: false, autoRefreshToken: false };
  return {
    userClient: createClient(url, anon, { auth, global: { headers: { Authorization: authorization } } }),
    admin: createClient(url, secret, { auth }),
  };
}

export function paypalCheckoutEnvironment() {
  return Deno.env.get("PAYPAL_SANDBOX_CHECKOUT") === "true"
    ? "sandbox"
    : Deno.env.get("PAYPAL_ENVIRONMENT");
}

export function paypalConfig(environment = Deno.env.get("PAYPAL_ENVIRONMENT")) {
  const defaultEnvironment = Deno.env.get("PAYPAL_ENVIRONMENT");
  if (!["live", "sandbox"].includes(defaultEnvironment)
    || (environment !== defaultEnvironment && environment !== "sandbox")) {
    throw new Error("PayPal checkout is not configured on the server yet.");
  }
  // The default deployment keeps its existing credentials. The demo uses its own Sandbox app.
  const prefix = environment === defaultEnvironment ? "PAYPAL" : "PAYPAL_SANDBOX";
  const clientId = Deno.env.get(`${prefix}_CLIENT_ID`);
  const secret = Deno.env.get(`${prefix}_CLIENT_SECRET`);
  const merchantId = Deno.env.get(`${prefix}_MERCHANT_ID`);
  const webhookId = Deno.env.get(`${prefix}_WEBHOOK_ID`);
  if (!clientId || !secret || !merchantId || !webhookId) {
    throw new Error("PayPal checkout is not configured on the server yet.");
  }
  return { environment, clientId, secret, merchantId, webhookId,
    apiBase: environment === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com",
    approvalHost: environment === "live" ? "www.paypal.com" : "www.sandbox.paypal.com" };
}

export async function paypalApi(config) {
  const auth = await fetch(`${config.apiBase}/v1/oauth2/token`, {
    method: "POST", signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Basic ${btoa(`${config.clientId}:${config.secret}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  const token = await auth.json().catch(() => null);
  if (!auth.ok || !token?.access_token) throw new Error("PayPal authentication failed. Please try again later.");
  return async (path, { method = "GET", body, requestId } = {}) => {
    const response = await fetch(`${config.apiBase}${path}`, {
      method, signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${token.access_token}`, "Content-Type": "application/json",
        Prefer: "return=representation", ...(requestId ? { "PayPal-Request-Id": requestId } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      console.error("PayPal API request failed", response.status, result?.name ?? "unknown");
      throw new Error("PayPal could not complete this request. Check the order status before trying again.");
    }
    return result;
  };
}

export function validApprovalUrl(value, config) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === config.approvalHost && !url.port
      && !url.username && !url.password && ["/checkoutnow", "/checkoutnow/"].includes(url.pathname);
  } catch { return false; }
}

export async function paymentContext(admin, payment) {
  const [order, reservation] = await Promise.all([
    admin.from("orders").select("id, total, order_status, step_statuses").eq("id", payment.order_id).single(),
    admin.from("inventory_reservations").select("status, expires_at, release_reason")
      .eq("order_id", payment.order_id).eq("payment_id", payment.id).single(),
  ]);
  if (order.error || reservation.error) throw new Error("The order payment could not be checked.");
  return { order: order.data, reservation: reservation.data };
}

export function payable({ order, reservation }) {
  return order.order_status === "pending" && reservation.status === "reserved"
    && Date.parse(reservation.expires_at) > Date.now();
}

function minorAmount(value) {
  if (!/^\d+\.\d{2}$/.test(String(value))) throw new Error("PayPal returned an invalid payment amount.");
  const minor = Number(String(value).replace(".", ""));
  if (!Number.isSafeInteger(minor) || minor <= 0) throw new Error("PayPal returned an invalid payment amount.");
  return minor;
}

export function verifyOrder(remote, payment, config) {
  const unit = remote?.purchase_units?.[0];
  if (payment.provider !== "paypal" || payment.payment_method !== "paypal"
    || payment.metadata?.paypal_environment !== config.environment
    || remote?.id !== payment.paypal_order_id || remote.intent !== "CAPTURE"
    || remote.purchase_units?.length !== 1 || unit?.custom_id !== String(payment.id)
    || unit?.invoice_id !== `APO-${payment.order_id}-PAY-${payment.id}`
    || unit?.payee?.merchant_id !== config.merchantId || unit?.amount?.currency_code !== "PHP"
    || minorAmount(unit?.amount?.value) !== Math.round(Number(payment.amount) * 100)) {
    throw new Error("PayPal payment details do not match this order.");
  }
  return unit;
}

export async function reconcilePayment(admin, api, config, payment, { captureApproved = false } = {}) {
  if (!payment.paypal_order_id) return { state: "created" };
  const path = `/v2/checkout/orders/${encodeURIComponent(payment.paypal_order_id)}`;
  let remote = await api(path);
  let unit = verifyOrder(remote, payment, config);
  if (remote.status === "APPROVED" && captureApproved) {
    const context = await paymentContext(admin, payment);
    if (!payable(context)) return { state: "closed" };
    // A stable key recovers a timeout or concurrent approval webhook without charging twice.
    try {
      await api(`${path}/capture`, { method: "POST", body: {}, requestId: `apo-capture-${payment.id}` });
    } catch {
      // A concurrent capture may have succeeded. Verify its actual state before retrying.
    }
    remote = await api(path);
    unit = verifyOrder(remote, payment, config);
  }
  const captures = unit.payments?.captures || [];
  if (captures.length > 1) throw new Error("PayPal returned multiple captures; payment needs review.");
  if (captures.length === 0) {
    if (remote.status === "COMPLETED") throw new Error("PayPal capture details are not available yet. Check this order again shortly.");
    return { state: remote.status === "VOIDED" ? "closed" : remote.status === "APPROVED" ? "approved" : "created" };
  }
  const capture = await api(`/v2/payments/captures/${encodeURIComponent(captures[0].id)}`);
  if (capture.id !== captures[0].id || capture.supplementary_data?.related_ids?.order_id !== payment.paypal_order_id
    || capture.amount?.currency_code !== "PHP" || capture.final_capture !== true
    || minorAmount(capture.amount?.value) !== Math.round(Number(payment.amount) * 100)) {
    throw new Error("PayPal capture does not match the saved payment.");
  }
  if (capture.status !== "COMPLETED") {
    if (!["DECLINED", "DENIED", "FAILED"].includes(capture.status)) return { state: "processing" };
  }
  const outcome = capture.status === "COMPLETED" ? "paid" : "failed";
  // Use one canonical event for API-return and webhook delivery of the same capture.
  const canonical = `${config.environment}:${payment.paypal_order_id}:${capture.id}:${outcome}:${capture.amount.value}:PHP`;
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical))),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
  const { error } = await admin.rpc("process_paypal_capture_event", {
    p_provider_event_id: `capture:${capture.id}:${outcome}`, p_paypal_order_id: payment.paypal_order_id,
    p_capture_id: capture.id, p_amount_minor: minorAmount(capture.amount.value), p_currency: "PHP",
    p_payload_sha256: hash, p_outcome: outcome, p_environment: config.environment,
  });
  if (error) {
    console.error("PayPal capture finalization failed", error.code);
    throw new Error("PayPal payment is being verified. Please check this order again shortly.");
  }
  return { state: outcome };
}
