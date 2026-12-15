import { describe, expect, it } from "vitest";
import { parseStripeEvent, stripeSignature, verifyStripeSignature } from "./stripe";

// TEST DATA ONLY: a made-up secret and events shaped like Stripe's documented examples.
const SECRET = "whsec_test_not_a_real_secret";
const USER = "00000000-0000-4000-8000-0000000000a3";

describe("stripe webhook", () => {
  it("accepts only a fresh, correct signature", async () => {
    const body = JSON.stringify({ id: "evt_1" });
    const t = 1_800_000_000;
    const sig = await stripeSignature(SECRET, t, body);
    expect(await verifyStripeSignature(`t=${t},v1=${sig}`, body, SECRET, t + 10)).toBe(true);
    expect(await verifyStripeSignature(`t=${t},v0=abc,v1=${sig}`, body, SECRET, t)).toBe(true);
    expect(await verifyStripeSignature(`t=${t},v1=${sig}`, body + " ", SECRET, t)).toBe(false);
    expect(await verifyStripeSignature(`t=${t},v1=${sig}`, body, "whsec_other", t)).toBe(false);
    expect(await verifyStripeSignature(`t=${t},v1=${sig}`, body, SECRET, t + 301)).toBe(false);
    expect(await verifyStripeSignature(null, body, SECRET, t)).toBe(false);
    expect(await verifyStripeSignature(`t=${t}`, body, SECRET, t)).toBe(false);
  });

  it("reads the VIP meaning of the events we use and ignores the rest", () => {
    expect(parseStripeEvent({ id: "evt_a", type: "checkout.session.completed", data: { object: {
      client_reference_id: USER, payment_status: "paid", amount_total: 299, currency: "usd", customer: "cus_1", subscription: "sub_1",
      customer_details: { email: "member@test.invalid" } } } }))
      .toEqual({ eventId: "evt_a", kind: "paid", userId: USER, email: "member@test.invalid", amountCents: 299, currency: "usd", customer: "cus_1", subscription: "sub_1" });
    expect(parseStripeEvent({ id: "evt_b", type: "checkout.session.completed", data: { object: { client_reference_id: "not-a-uuid", payment_status: "unpaid" } } })).toBeNull();
    expect(parseStripeEvent({ id: "evt_c", type: "checkout.session.completed", data: { object: { client_reference_id: "not-a-uuid", payment_status: "paid" } } })?.userId).toBeNull();
    expect(parseStripeEvent({ id: "evt_d", type: "invoice.paid", data: { object: { billing_reason: "subscription_create" } } })).toBeNull();
    expect(parseStripeEvent({ id: "evt_e", type: "invoice.paid", data: { object: { billing_reason: "subscription_cycle", customer: "cus_1", amount_paid: 299, currency: "usd", subscription: "sub_1" } } })?.kind).toBe("renewed");
    expect(parseStripeEvent({ id: "evt_f", type: "customer.subscription.deleted", data: { object: { id: "sub_1", customer: { id: "cus_1" } } } }))
      .toMatchObject({ kind: "cancelled", customer: "cus_1", subscription: "sub_1" });
    expect(parseStripeEvent({ id: "evt_g", type: "charge.refunded", data: { object: { customer: "cus_1", amount_refunded: 299 } } })?.kind).toBe("refunded");
    expect(parseStripeEvent({ id: "evt_h", type: "customer.created", data: { object: {} } })).toBeNull();
    expect(parseStripeEvent("nope")).toBeNull();
  });
});
