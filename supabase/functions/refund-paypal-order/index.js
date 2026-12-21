import { clients, corsHeaders, json, paypalApi, paypalConfig, verifyOrder } from "../_shared/paypal.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAYPAL_ID = /^[A-Z0-9]{1,36}$/;
const REFUND_STATUS = { COMPLETED: "completed", PENDING: "pending", FAILED: "failed", CANCELLED: "failed" };

function phpMinor(amount) {
  if (amount?.currency_code !== "PHP" || !/^\d+(?:\.\d{1,2})?$/.test(amount.value)) return null;
  return Math.round(Number(amount.value) * 100);
}

function matchRefund(remote, refund, capturePath, invoice, expectedId) {
  const id = remote?.id;
  const up = remote?.links?.find((link) => link.rel === "up")?.href;
  const belongsToCapture = up && new URL(up).pathname === capturePath;
  const status = Object.hasOwn(REFUND_STATUS, remote?.status) ? REFUND_STATUS[remote.status] : null;
  if (!PAYPAL_ID.test(id || "") || (expectedId && id !== expectedId) || !belongsToCapture
    || remote.invoice_id !== invoice || phpMinor(remote.amount) !== Number(refund.amount_minor) || !status) {
    throw new Error("PayPal returned refund details that need reconciliation.");
  }
  return { id, status };
}

async function saveResult(admin, requestId, refund) {
  const { data, error } = await admin.rpc("record_paypal_refund", {
    p_request_id: requestId, p_status: refund.status, p_paypal_refund_id: refund.id,
  });
  if (error || !["pending", "completed", "failed"].includes(data)) {
    throw new Error("The refund result could not be saved.");
  }
  return data;
}

async function serve(request) {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Use POST for refund actions." }, 405);

  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json({ error: "Sign in again to review refunds." }, 401);
  const { userClient, admin } = clients(authorization);
  const { data: auth, error: authError } = await userClient.auth.getUser(token);
  if (authError || !auth.user) return json({ error: "Sign in again to review refunds." }, 401);
  const access = await userClient.rpc("is_active_admin");
  if (access.error || access.data !== true) return json({ error: "An active Admin account is required." }, 403);

  const body = await request.json().catch(() => null);
  if (typeof body?.requestId !== "string" || !UUID.test(body.requestId)
    || !["issue", "check"].includes(body.action)) {
    return json({ error: "Choose a valid refund request and action." }, 400);
  }
  const { requestId, action } = body;
  const { data: refund, error: refundError } = await admin.from("order_refund_requests").select(
    "id,order_id,payment_id,status,amount_minor,paypal_refund_id",
  ).eq("id", requestId).maybeSingle();
  if (refundError) return json({ error: "Refund records are unavailable." }, 503);
  if (!refund) return json({ error: "This refund request was not found." }, 404);
  if (action === "issue" && refund.status !== "requested") {
    return json({ error: "This request has already been reviewed. Refresh the refund list." }, 409);
  }
  if (action === "check" && !["processing", "pending", "needs_review"].includes(refund.status)) {
    return json({ error: "This refund no longer needs a provider status check." }, 409);
  }

  const { data: payment, error: paymentError } = await admin.from("payments").select(
    "id,order_id,provider,payment_method,amount,currency,status,paypal_order_id,paypal_capture_id,metadata",
  ).eq("id", refund.payment_id).maybeSingle();
  if (paymentError) return json({ error: "The linked payment could not be checked." }, 503);
  const environment = payment?.metadata?.paypal_environment;
  if (!payment || payment.order_id !== refund.order_id || payment.provider !== "paypal" || payment.status !== "paid"
    || payment.currency !== "PHP" || !PAYPAL_ID.test(payment.paypal_capture_id || "")
    || !PAYPAL_ID.test(payment.paypal_order_id || "") || !["sandbox", "live"].includes(environment)) {
    return json({ error: "The linked payment is not eligible for an in-app PayPal refund." }, 409);
  }
  if (body.environment !== environment) {
    return json({ error: "The selected PayPal environment differs from the payment. Refresh the refund list." }, 409);
  }

  const capturePath = `/v2/payments/captures/${encodeURIComponent(payment.paypal_capture_id)}`;
  const invoice = `APO-REFUND-${refund.id}`;
  const config = paypalConfig(environment);
  const api = await paypalApi(config);

  if (action === "check") {
    const expectedId = refund.paypal_refund_id || body.paypalRefundId;
    if (typeof expectedId !== "string" || !PAYPAL_ID.test(expectedId)) {
      return json({ error: "Enter the PayPal refund ID for this capture from the seller dashboard." }, 400);
    }
    try {
      const remote = await api(`/v2/payments/refunds/${encodeURIComponent(expectedId)}`);
      const verified = matchRefund(remote, refund, capturePath, invoice, expectedId);
      return json({ status: await saveResult(admin, requestId, verified) });
    } catch {
      return json({ error: "Could not verify this refund against the saved PayPal capture and amount." }, 502);
    }
  }

  const { amountMinor } = body;
  const captureAmountMinor = Math.round(Number(payment.amount) * 100);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || amountMinor > captureAmountMinor) {
    return json({ error: "Enter an amount within the captured payment balance." }, 400);
  }

  const remoteOrder = await api(`/v2/checkout/orders/${encodeURIComponent(payment.paypal_order_id)}`);
  const unit = verifyOrder(remoteOrder, payment, config);
  const capture = await api(capturePath);
  const captureMatches = unit.payments?.captures?.length === 1
    && unit.payments.captures[0].id === payment.paypal_capture_id
    && capture?.id === payment.paypal_capture_id
    && capture.supplementary_data?.related_ids?.order_id === payment.paypal_order_id
    && capture.final_capture === true
    && phpMinor(capture.amount) === captureAmountMinor;
  if (!captureMatches || !["COMPLETED", "PARTIALLY_REFUNDED"].includes(capture.status)) {
    return json({ error: "PayPal shows no refundable balance for this capture, or its details differ from the saved payment." }, 409);
  }

  const claim = await admin.rpc("claim_paypal_refund", {
    p_request_id: requestId, p_admin_id: auth.user.id, p_amount_minor: amountMinor,
  });
  if (claim.error?.code === "22023") return json({ error: claim.error.message }, 409);
  if (claim.error) return json({ error: "Could not reserve the refund for processing. Refresh the refund list." }, 503);
  if (claim.data !== true) return json({ error: "This request has already been processed by another reviewer." }, 409);

  let providerId;
  try {
    // This claim permits one POST. After an uncertain result, only read PayPal and reconcile.
    const remote = await api(`${capturePath}/refund`, {
      method: "POST", requestId: refund.id, body: {
        amount: { value: (amountMinor / 100).toFixed(2), currency_code: "PHP" },
        invoice_id: invoice,
      },
    });
    if (PAYPAL_ID.test(remote?.id || "")) providerId = remote.id;
    let verified;
    try {
      verified = matchRefund(remote, { amount_minor: amountMinor }, capturePath, invoice);
    } catch (error) {
      if (!providerId) throw error;
      const details = await api(`/v2/payments/refunds/${encodeURIComponent(providerId)}`);
      verified = matchRefund(details, { amount_minor: amountMinor }, capturePath, invoice, providerId);
    }
    return json({ status: await saveResult(admin, requestId, verified) });
  } catch {
    const { error } = await admin.rpc("record_paypal_refund", {
      p_request_id: requestId, p_status: "needs_review", p_paypal_refund_id: null,
    });
    if (error) console.error("Could not flag PayPal refund for review", error.code);
    return json({
      error: `Verify the refund in PayPal before taking another action.${providerId ? ` Refund ID ${providerId}.` : ""}`,
    }, 502);
  }
}

Deno.serve((request) => serve(request).catch(() => {
  return json({ error: "PayPal refund service could not complete this action. Refresh the refund list before trying again." }, 503);
}));
