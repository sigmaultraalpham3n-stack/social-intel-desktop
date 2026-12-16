import { useEffect, useState } from "react";
import type { MyStatus, VipOffer, VipPayment } from "@sid/validation";
import { Card, Empty } from "../components/ui";
import { Icon } from "../components/Icons";
import { timeAgo } from "../lib/format";
import { useRole } from "../lib/role";
import { clean } from "./ViewersCard";

const price = (cents: number) => `$${(cents / 100).toFixed(2)}`;
export const VIP_PERKS = ["Every theme unlocked", "Change your display name any time", "The gold VIP banner and badge"];

/**
 * Settings > VIP, for everyone. Shows the Get VIP button only once the owner has set up a payment page; until then it
 * says VIP is coming. After paying, it says the payment arrived and an owner will switch VIP on.
 */
export function VipCard() {
  const [offer, setOffer] = useState<VipOffer | null | undefined>(undefined);
  const [me, setMe] = useState<MyStatus | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    void window.desktop.vip.offer().then(setOffer).catch(() => setOffer(null));
    void window.desktop.myStatus().then(setMe).catch(() => undefined);
  }, []);
  if (offer === undefined) return null;
  const cents = offer?.priceCents ?? 299;
  const status = me?.isVip ? "vip" : me?.vipPending ? "pending" : "none";
  return (
    <Card span={5} i={2} title="VIP" icon="lifetime" className="vip-card"
      sub={me?.byRole ? "VIP and Beta Tester come free with your role, along with every banner and theme." : status === "vip" ? "You're VIP. Thank you for supporting Trendscope!" : `${price(cents)} a month. Cancel any time.`}>
      <ul className="vip-perks">{VIP_PERKS.map((p) => <li key={p}><span className="vip-check">✓</span>{p}</li>)}</ul>
      {status === "pending" && (
        <div className="vip-waiting"><span className="vip-plus">+</span><span className="small">Payment received. The owner switches VIP on by hand, usually within a day.</span></div>
      )}
      {status === "vip" && me?.vipCancelledAt && <div className="faint small">Your subscription was cancelled {timeAgo(me.vipCancelledAt)}.</div>}
      <div className="rec-action-row" style={{ marginTop: 10 }}>
        {status === "none" && offer?.paymentLink && (
          <button className="btn primary vip-buy" onClick={() => void window.desktop.vip.checkout().then((r) => setNote(r.opened ? "The payment page opened in your browser. Come back here when you're done." : "Payments aren't available right now."))}>
            Get VIP · {price(cents)}/month
          </button>
        )}
        {status === "none" && !offer?.paymentLink && <span className="faint small">VIP isn't for sale yet. Check back soon.</span>}
        {status !== "none" && !me?.byRole && offer?.manageLink && <button className="btn" onClick={() => void window.desktop.vip.manage()}>Manage or cancel subscription</button>}
      </div>
      {note && <div className="small" style={{ color: "var(--good)", marginTop: 6 }}>{note}</div>}
      {offer?.paymentLink && status === "none" && (
        <p className="faint tiny" style={{ margin: "10px 0 0" }}>
          {price(cents)} is charged every month until you cancel. Payments are handled by Stripe; Trendscope never sees your card. VIP is switched on by the owner after your payment arrives.
        </p>
      )}
    </Card>
  );
}

const KIND_LABEL: Record<VipPayment["kind"], string> = { paid: "Paid", renewed: "Renewed", cancelled: "Cancelled", refunded: "Refunded" };

/** Records > Payments: every payment event, and (owner only) the payment page setup. */
export function PaymentsAdmin() {
  const role = useRole();
  const [rows, setRows] = useState<VipPayment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  useEffect(() => { void window.desktop.admin.vipPayments().then(setRows).catch((e: Error) => { setRows([]); setError(clean(e)); }); }, []);
  const paid = (rows ?? []).filter((r) => r.kind === "paid" || r.kind === "renewed");
  const month = paid.filter((r) => now - new Date(r.at).getTime() < 30 * 86400000);
  const sum = (xs: VipPayment[]) => xs.reduce((s, r) => s + (r.amountCents ?? 0), 0);
  return (
    <div>
      {role === "owner" && <PaymentSetup />}
      {error && <div className="small" style={{ color: "var(--warn)", margin: "8px 0" }}>{error}</div>}
      <div className="rec-stats" style={{ marginTop: 14 }}>
        <div className="rec-stat"><b>{price(sum(month))}</b><span className="faint tiny">Paid in the last 30 days (before fees)</span></div>
        <div className="rec-stat"><b>{month.length}</b><span className="faint tiny">Payments in the last 30 days</span></div>
        <div className="rec-stat"><b>{price(sum(paid))}</b><span className="faint tiny">All time (before fees)</span></div>
        <div className="rec-stat"><b>{(rows ?? []).filter((r) => r.kind === "cancelled").length}</b><span className="faint tiny">Cancellations</span></div>
        <div className="rec-stat"><b>{(rows ?? []).filter((r) => !r.matched).length}</b><span className="faint tiny">Didn't match anyone</span></div>
      </div>
      {rows === null ? <div className="faint small">Loading…</div> : rows.length === 0 ? <Empty height={80}>No payments yet.</Empty> : (
        <ul className="rec-log wide">
          {rows.map((r) => (
            <li key={r.id}>
              <span><b>{r.username ?? r.email ?? "Unknown"}</b> · {KIND_LABEL[r.kind]}{r.amountCents !== null ? ` ${price(r.amountCents)}` : ""}{r.email && r.username ? ` · ${r.email}` : ""}{!r.matched ? " · not matched to a login" : ""}</span>
              <span className="faint tiny">{new Date(r.at).toLocaleString()} · {r.provider}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PaymentSetup() {
  const [offer, setOffer] = useState<VipOffer | null>(null);
  const [pay, setPay] = useState("");
  const [manage, setManage] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void window.desktop.vip.offer().then((o) => { setOffer(o); setPay(o?.paymentLink ?? ""); setManage(o?.manageLink ?? ""); }).catch(() => undefined); }, []);
  const save = () => {
    setBusy(true); setError(null); setMsg(null);
    void window.desktop.admin.setVipLinks(pay.trim(), manage.trim())
      .then((o) => { setOffer(o); setMsg(o?.paymentLink ? "Saved. Everyone now sees Get VIP in Settings." : "Saved. The Get VIP button is hidden."); })
      .catch((e: Error) => setError(clean(e))).finally(() => setBusy(false));
  };
  return (
    <div className="msg-compose">
      <div className="small"><b>Payment page</b> {offer?.paymentLink ? <span className="badge vip-badge">Live</span> : <span className="badge">Not set up: no Buy button</span>}</div>
      <div className="faint small">Paste your Stripe Payment Link for the $2.99 monthly VIP subscription. The app adds each person's login to it, so payments match even if they type another email. Leave empty to hide the button.</div>
      <input value={pay} onChange={(e) => setPay(e.target.value)} placeholder="https://buy.stripe.com/..." aria-label="Payment link" />
      <input value={manage} onChange={(e) => setManage(e.target.value)} placeholder="Customer portal link (optional), https://billing.stripe.com/p/login/..." aria-label="Manage subscription link" />
      <div className="rec-action-row" style={{ justifyContent: "flex-end" }}>
        {error && <span className="small" style={{ color: "var(--warn)", marginRight: "auto" }}>{error}</span>}
        {msg && <span className="small" style={{ color: "var(--good)", marginRight: "auto" }}>{msg}</span>}
        <button className="btn primary" disabled={busy} onClick={save}><Icon name="settings" size={14} />Save links</button>
      </div>
    </div>
  );
}
