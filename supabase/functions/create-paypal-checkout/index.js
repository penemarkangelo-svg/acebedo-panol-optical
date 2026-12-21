import { clients, corsHeaders, json, payable, paymentContext, paypalApi, paypalCheckoutEnvironment, paypalConfig, reconcilePayment, validApprovalUrl } from "../_shared/paypal.js";

function returnUrl(origin, orderId, result) {
  const url = new URL(`/order-status/${orderId}`, origin);
  url.searchParams.set("payment", result);
  url.searchParams.set("provider", "paypal");
  return url.toString();
}

function appOrigin(config) {
  const url = new URL(Deno.env.get("PAYPAL_APP_BASE_URL"));
  const localSandbox = config.environment === "sandbox" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(localSandbox && url.protocol === "http:"))
    || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new Error("PayPal return URL is not configured correctly.");
  }
  return url.origin;
}

function findPayment(admin, orderId) {
  return admin.from("payments").select("*").eq("order_id", orderId)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
}

async function serve(request) {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Use POST for checkout." }, 405);
  const authorization = request.headers.get("Authorization") || "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json({ error: "Sign in before starting checkout." }, 401);
  const { userClient, admin } = clients(authorization);
  const { data: auth, error: authError } = await userClient.auth.getUser(token);
  if (authError || !auth.user) return json({ error: "Your session has expired. Sign in again." }, 401);
  const payload = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return json({ error: "Invalid checkout details." }, 400);
  let orderId = Number(payload.orderId);
  let payment;
  if (payload.orderId !== undefined) {
    if (!Number.isSafeInteger(orderId) || orderId <= 0 || orderId > 2147483647) return json({ error: "Invalid order." }, 400);
    const { data: order, error } = await userClient.from("orders").select("id").eq("id", orderId).eq("user_id", auth.user.id).maybeSingle();
    if (error) throw new Error("Could not check this order.");
    if (!order) return json({ error: "Order not found." }, 404);
    const result = await findPayment(admin, orderId);
    if (result.error) throw new Error("Could not check this payment.");
    payment = result.data;
    // Only a trusted, ownership-checked lookup may route old orders to PayMongo.
    if (payment?.provider === "paymongo") return json({ legacyPaymongo: true });
    if (payment && payment.provider !== "paypal") return json({ orderNotPayable: true });
    if (payload.providerOnly === true) return json({ provider: payment?.provider ?? null });
    if (payment?.status === "paid") return json({ orderId, alreadyPaid: true, provider: "paypal" });
  }

  const environment = payment ? (payment.metadata?.paypal_environment ?? "") : paypalCheckoutEnvironment();
  let config = paypalConfig(environment);
  let origin = appOrigin(config);
  const { error: readyError } = await admin.rpc("paypal_checkout_ready");
  if (readyError) return json({ error: "PayPal database setup is pending. No new order was created." }, 503);
  // Authenticate against PayPal before reserving stock or creating a new order.
  let api = await paypalApi(config);
  let replayedOrder = false;
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    const cartId = Number(payload.cartId);
    const key = payload.idempotencyKey;
    const name = typeof payload.contactName === "string" ? payload.contactName.trim().slice(0, 160) : "";
    const email = typeof payload.contactEmail === "string" ? payload.contactEmail.trim().toLowerCase().slice(0, 254) : "";
    const phone = typeof payload.contactNumber === "string" ? payload.contactNumber.trim().slice(0, 40) : "";
    const delivery = typeof payload.deliveryAddress === "string" ? payload.deliveryAddress.trim().slice(0, 500) : null;
    const appointment = payload.clinicAppointmentId ?? null;
    const prescriptionPath = typeof payload.prescriptionPath === "string" ? payload.prescriptionPath : null;
    if (!Number.isSafeInteger(cartId) || cartId <= 0 || cartId > 2147483647
      || typeof key !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)
      || !name || !phone || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !["pickup", "delivery"].includes(payload.fulfillmentMethod)
      || (payload.fulfillmentMethod === "delivery" && !delivery)
      || (appointment !== null && (!Number.isSafeInteger(appointment) || appointment < 1 || appointment > 2147483647))) {
      return json({ error: "Complete the required contact and delivery details." }, 400);
    }
    const args = { p_cart_id: cartId, p_checkout_idempotency_key: key, p_customer_name: name,
      p_contact_email: email, p_contact_number: phone, p_fulfillment_method: payload.fulfillmentMethod,
      p_delivery_address: delivery, p_delivery_notes: null };
    const result = appointment !== null || prescriptionPath
      ? await userClient.rpc("create_checkout_order_with_prescription", { ...args, p_appointment_id: appointment,
        p_prescription_path: prescriptionPath,
        p_prescription_filename: typeof payload.prescriptionFilename === "string" ? payload.prescriptionFilename.slice(0, 255) : null })
      : await userClient.rpc("create_checkout_order", args);
    if (result.error) {
      console.error("PayPal order reservation failed", result.error.code);
      return json({ error: result.error.code === "22023" ? result.error.message : "Could not reserve your cart items." }, 400);
    }
    orderId = Number(result.data?.order_id);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) throw new Error("The checkout order could not be confirmed.");
    replayedOrder = result.data?.idempotent_replay === true;
  }

  try {
    if (replayedOrder) {
      const result = await findPayment(admin, orderId);
      if (result.error) throw new Error("Could not check this payment.");
      payment = result.data;
      if (payment && payment.provider !== "paypal") return json({ orderId, orderNotPayable: true });
      if (payment?.status === "paid") return json({ orderId, alreadyPaid: true, provider: "paypal" });
      if (payment && payment.metadata?.paypal_environment !== config.environment) {
        config = paypalConfig(payment.metadata?.paypal_environment ?? "");
        origin = appOrigin(config);
        api = await paypalApi(config);
      }
    }
    if (!payment) {
      const { data, error } = await admin.rpc("create_pending_paypal_payment", { p_order_id: orderId, p_environment: config.environment });
      if (error || !data?.payment_id) throw new Error("Could not prepare PayPal payment for this saved order.");
      const lookup = await admin.from("payments").select("*").eq("id", data.payment_id).single();
      if (lookup.error) throw new Error("Could not load the saved payment.");
      payment = lookup.data;
    }
    if (payment.metadata?.paypal_environment !== config.environment) throw new Error("This payment belongs to a different PayPal environment.");
    if (payment.status === "paid") return json({ orderId, alreadyPaid: true, provider: "paypal" });
    let context = await paymentContext(admin, payment);
    if (payment.paypal_order_id) {
      const verified = await reconcilePayment(admin, api, config, payment, { captureApproved: payload.captureApproved === true });
      if (verified.state === "paid") return json({ orderId, alreadyPaid: true, provider: "paypal", closedPaymentStatus: "paid" });
      if (verified.state === "failed") return json({ orderId, orderNotPayable: true, provider: "paypal", closedPaymentStatus: "failed" });
      if (verified.state === "processing") return json({ orderId, provider: "paypal", paymentConfirmationPending: true, closedPaymentStatus: "confirming" });
      context = await paymentContext(admin, payment);
      if (verified.state === "closed") return json({ orderId, provider: "paypal", orderNotPayable: true, closedPaymentStatus: "unpaid" });
    }
    if (!payable(context) || payment.status !== "pending") {
      return json({ orderId, provider: "paypal", orderNotPayable: true, closedPaymentStatus: "unpaid",
        paymentWindowExpired: Date.parse(context.reservation.expires_at) <= Date.now() || context.reservation.release_reason === "reservation_timeout" });
    }
    if (payload.checkClosedOrder) return json({ orderId, provider: "paypal", orderNotPayable: true });
    if (!payment.paypal_order_id) {
      const remote = await api("/v2/checkout/orders", { method: "POST", requestId: `apo-order-${payment.id}`, body: {
        intent: "CAPTURE",
        purchase_units: [{ reference_id: "default", custom_id: String(payment.id), invoice_id: `APO-${orderId}-PAY-${payment.id}`,
          description: `Acebedo Panol Optical order APO-${orderId}`,
          amount: { currency_code: "PHP", value: Number(payment.amount).toFixed(2) }, payee: { merchant_id: config.merchantId } }],
        payment_source: { paypal: { experience_context: {
          brand_name: config.environment === "sandbox" ? "Acebedo Panol Optical (Sandbox)" : "Acebedo Panol Optical",
          user_action: "PAY_NOW",
          shipping_preference: "NO_SHIPPING", return_url: returnUrl(origin, orderId, "return"), cancel_url: returnUrl(origin, orderId, "cancelled") } } },
      } });
      const checkoutUrl = remote?.links?.find((link) => ["payer-action", "approve"].includes(link.rel))?.href;
      if (!/^[A-Z0-9]{1,36}$/.test(remote?.id || "") || !validApprovalUrl(checkoutUrl, config)) {
        throw new Error("PayPal did not return a valid payment link.");
      }
      const { error } = await admin.rpc("attach_paypal_order", { p_payment_id: payment.id, p_paypal_order_id: remote.id,
        p_checkout_url: checkoutUrl, p_environment: config.environment });
      if (error) throw new Error("The PayPal link could not be attached to the order. Check its status before retrying.");
      payment = { ...payment, paypal_order_id: remote.id, metadata: { ...payment.metadata, checkout_url: checkoutUrl } };
    }
    if (!validApprovalUrl(payment.metadata?.checkout_url, config)) throw new Error("This PayPal payment link is invalid.");
    return json({ orderId, provider: "paypal", checkoutUrl: payment.metadata.checkout_url, liveMode: config.environment === "live" });
  } catch (error) {
    console.error("Saved PayPal checkout needs retry", error?.name ?? "unknown");
    return json({ orderId, provider: "paypal", canResumeOrder: true, error: error.message || "Could not start PayPal checkout." }, 502);
  }
}

Deno.serve((request) => serve(request).catch((error) => {
  console.error("PayPal checkout request failed", error?.name ?? "unknown");
  return json({ error: error.message || "Could not start PayPal checkout." }, 503);
}));
