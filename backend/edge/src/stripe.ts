/**
 * Stripe webhook helpers (no Stripe SDK: just the documented signature scheme and the few event fields we use).
 * Signature: header `Stripe-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>" with the endpoint secret>`.
 * https://docs.stripe.com/webhooks#verify-manually
 */

const enc = new TextEncoder();

function hex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function stripeSignature(secret: string, timestamp: number, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${timestamp}.${body}`)));
}

/** True when the header carries a valid v1 signature made within `toleranceS` seconds of `nowS`. */
export async function verifyStripeSignature(header: string | null, body: string, secret: string, nowS = Math.floor(Date.now() / 1000), toleranceS = 300): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("=", 2) as [string, string | undefined]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k, v]) => k === "v1" && v).map(([, v]) => v!);
  if (!Number.isFinite(t) || !sigs.length || Math.abs(nowS - t) > toleranceS) return false;
  const expected = await stripeSignature(secret, t, body);
  return sigs.some((s) => safeEqual(s, expected));
}

export type VipEventKind = "paid" | "renewed" | "cancelled" | "refunded";
export interface VipEvent {
  eventId: string;
  kind: VipEventKind;
  userId: string | null;
  email: string | null;
  amountCents: number | null;
  currency: string | null;
  customer: string | null;
  subscription: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const s = (v: unknown) => (typeof v === "string" && v ? v : null);
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
/** Stripe fields can be an id string or an expanded object with an id. */
const id = (v: unknown) => s(v) ?? (v && typeof v === "object" ? s((v as Record<string, unknown>)["id"]) : null);

/**
 * The VIP-relevant meaning of a Stripe event, or null for events we ignore.
 * - checkout.session.completed (paid): first payment through the Payment Link; client_reference_id = our user id.
 * - invoice.paid with billing_reason subscription_cycle: monthly renewal (the first invoice is covered by checkout).
 * - customer.subscription.deleted: VIP subscription ended (cancelled or failed payments).
 * - charge.refunded: money given back.
 */
export function parseStripeEvent(evt: unknown): VipEvent | null {
  if (!evt || typeof evt !== "object") return null;
  const e = evt as Record<string, unknown>;
  const eventId = s(e["id"]);
  const type = s(e["type"]);
  const obj = ((e["data"] as Record<string, unknown> | undefined)?.["object"] ?? null) as Record<string, unknown> | null;
  if (!eventId || !type || !obj) return null;
  const details = (obj["customer_details"] ?? {}) as Record<string, unknown>;
  const ref = s(obj["client_reference_id"]);
  const base = { eventId, userId: ref && UUID.test(ref) ? ref.toLowerCase() : null, customer: id(obj["customer"]), currency: s(obj["currency"]) };
  switch (type) {
    case "checkout.session.completed":
      if (obj["payment_status"] !== "paid" && obj["payment_status"] !== "no_payment_required") return null;
      return { ...base, kind: "paid", email: s(details["email"]) ?? s(obj["customer_email"]), amountCents: n(obj["amount_total"]), subscription: id(obj["subscription"]) };
    case "invoice.paid":
      if (obj["billing_reason"] !== "subscription_cycle") return null;
      return { ...base, kind: "renewed", email: s(obj["customer_email"]), amountCents: n(obj["amount_paid"]), subscription: id(obj["subscription"]) };
    case "customer.subscription.deleted":
      return { ...base, kind: "cancelled", email: null, amountCents: null, subscription: s(obj["id"]) };
    case "charge.refunded":
      return { ...base, kind: "refunded", email: s((obj["billing_details"] as Record<string, unknown> | undefined)?.["email"]), amountCents: n(obj["amount_refunded"]), subscription: null };
    default:
      return null;
  }
}
