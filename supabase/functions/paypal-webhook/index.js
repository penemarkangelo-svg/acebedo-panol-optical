import { clients, json, paypalApi, paypalConfig, reconcilePayment } from "../_shared/paypal.js";

async function serve(request) {
  if (request.method !== "POST") return json({ error: "Use POST for PayPal events." }, 405);
  const environment = new URL(request.url).searchParams.get("environment");
  if (environment !== null && environment !== "sandbox") {
    return json({ error: "Invalid PayPal webhook environment." }, 400);
  }
  const config = paypalConfig(environment ?? undefined);
  const event = await request.json().catch(() => null);
  if (!event?.id || !event?.event_type) return json({ error: "Invalid PayPal event." }, 400);
  const api = await paypalApi(config);
  const verification = {
    auth_algo: request.headers.get("paypal-auth-algo"), cert_url: request.headers.get("paypal-cert-url"),
    transmission_id: request.headers.get("paypal-transmission-id"), transmission_sig: request.headers.get("paypal-transmission-sig"),
    transmission_time: request.headers.get("paypal-transmission-time"), webhook_id: config.webhookId, webhook_event: event,
  };
  if (Object.values(verification).some((value) => !value)) return json({ error: "Missing PayPal signature." }, 400);
  const result = await api("/v1/notifications/verify-webhook-signature", { method: "POST", body: verification });
  if (result?.verification_status !== "SUCCESS") return json({ error: "Invalid PayPal signature." }, 400);
  if (!["CHECKOUT.ORDER.APPROVED", "PAYMENT.CAPTURE.COMPLETED", "PAYMENT.CAPTURE.PENDING", "PAYMENT.CAPTURE.DENIED"].includes(event.event_type)) {
    return json({ received: true, ignored: true });
  }
  const remoteId = event.event_type === "CHECKOUT.ORDER.APPROVED" ? event.resource?.id
    : event.resource?.supplementary_data?.related_ids?.order_id;
  if (!/^[A-Z0-9]{1,36}$/.test(remoteId || "")) return json({ error: "PayPal order reference is missing." }, 400);
  const { admin } = clients();
  const { data: payment, error } = await admin.from("payments").select("*").eq("provider", "paypal").eq("paypal_order_id", remoteId).maybeSingle();
  // Retry instead of dropping a legitimate event which raced the order attachment.
  if (error || !payment) return json({ error: "PayPal payment record is not available yet." }, 503);
  if (payment.metadata?.paypal_environment !== config.environment) {
    return json({ error: "PayPal webhook does not match the payment environment." }, 400);
  }
  const state = await reconcilePayment(admin, api, config, payment, { captureApproved: event.event_type === "CHECKOUT.ORDER.APPROVED" });
  if (event.event_type === "CHECKOUT.ORDER.APPROVED" && state.state === "approved") {
    return json({ error: "PayPal capture needs a retry." }, 503);
  }
  if (event.event_type === "PAYMENT.CAPTURE.COMPLETED" && state.state !== "paid") {
    return json({ error: "PayPal capture is not ready for reconciliation." }, 503);
  }
  return json({ received: true, state: state.state });
}

Deno.serve((request) => serve(request).catch((error) => {
  console.error("PayPal webhook processing failed", error?.name ?? "unknown");
  return json({ error: "Payment confirmation could not be recorded. Retry delivery." }, 503);
}));
