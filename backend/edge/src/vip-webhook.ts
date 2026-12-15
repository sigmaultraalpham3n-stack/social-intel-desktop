import { env, json, logger, serve, serviceClient } from "./runtime";
import { parseStripeEvent, verifyStripeSignature } from "./stripe";

/**
 * VIP payments ($2.99 a month). The payment provider (Stripe) calls this with every payment event. Nothing here
 * switches VIP on: the database records the payment, gives the person the "+" and alerts every owner and co-owner,
 * who then press Grant VIP (migration 000053).
 *
 * Needs the Edge Function secret STRIPE_WEBHOOK_SECRET (the "Signing secret" of the webhook endpoint in Stripe).
 * Without it every call is refused, so nothing can be faked before payments are set up.
 * No card details ever reach this function or the database: Stripe keeps them.
 */
serve(async (req) => {
  const log = logger("edge:vip-webhook");
  if (req.method !== "POST") return json(405, { error: "method not allowed" });
  const secret = env("STRIPE_WEBHOOK_SECRET");
  if (!secret) return json(503, { error: "payments are not set up" });
  const body = await req.text();
  if (body.length > 256_000) return json(413, { error: "too large" });
  if (!(await verifyStripeSignature(req.headers.get("stripe-signature"), body, secret))) {
    log.warn("bad signature");
    return json(400, { error: "bad signature" });
  }
  let evt: unknown;
  try {
    evt = JSON.parse(body);
  } catch {
    return json(400, { error: "bad json" });
  }
  const e = parseStripeEvent(evt);
  if (!e) return json(200, { ignored: true });
  const { data, error } = await serviceClient().rpc("svc_record_vip_event", {
    p_event_id: e.eventId, p_kind: e.kind, p_user: e.userId, p_email: e.email, p_amount_cents: e.amountCents, p_currency: e.currency,
    p_customer: e.customer, p_subscription: e.subscription, p_provider: "stripe",
  });
  if (error) {
    // A 500 makes Stripe retry later (for up to 3 days), so a short outage loses nothing.
    log.warn("record failed", { kind: e.kind, reason: error.message });
    return json(500, { error: "could not record" });
  }
  log.info("vip event", { kind: e.kind, result: String(data) });
  return json(200, { result: data });
});
