import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Award, Frame, Gift, Loader2, Lock } from "lucide-react";
import { KIND_LABEL, myChecklist, myPrintOrders, myStaffCertificates } from "@/lib/certificates";

const naira = (m) => `₦${(Number(m || 0) / 100).toLocaleString("en-NG")}`;
const ORDER_STATUS = { pending_payment: "Awaiting payment", paid: "Paid, going to the printer", printing: "Printing and framing", ready_for_pickup: "Ready for pickup", shipped: "On its way", delivered: "Delivered", cancelled: "Cancelled", refunded: "Refunded" };

/** Everything a person has earned on SKOR: player, coach and referee certificates, plus framed-copy orders. */
export default function MyCertificates() {
  const loc = useLocation();
  const ordersView = loc.pathname.endsWith("/orders");
  const { data: profiles = [], isLoading: l1 } = useQuery({ queryKey: ["my-cert-checklist"], queryFn: myChecklist });
  const { data: staff = [], isLoading: l2 } = useQuery({ queryKey: ["my-staff-certs"], queryFn: myStaffCertificates });
  const { data: orders = [] } = useQuery({ queryKey: ["my-print-orders"], queryFn: myPrintOrders });
  const certs = [...profiles.flatMap((p) => (p.certificates || []).map((c) => ({ ...c, who: "player" }))), ...staff.map((c) => ({ ...c, who: c.recipient }))];
  const held = certs.filter((c) => c.status === "awaiting_profile");
  const ready = certs.filter((c) => c.status === "issued");
  const readiness = profiles[0]?.readiness;
  if (l1 || l2) return <main className="grid min-h-[60vh] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></main>;
  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 overflow-x-hidden px-4 py-6 pb-28">
      <header><p className="text-xs font-black uppercase tracking-[.2em] text-primary">Yours</p><h1 className="font-heading text-3xl">{ordersView ? "Framed copies" : "My certificates"}</h1></header>
      <div className="flex gap-2">
        <Link to="/certificates" className={`min-h-10 rounded-xl px-4 py-2 text-sm font-bold ${!ordersView ? "bg-primary text-primary-foreground" : "border border-border"}`}>Certificates</Link>
        <Link to="/certificates/orders" className={`min-h-10 rounded-xl px-4 py-2 text-sm font-bold ${ordersView ? "bg-primary text-primary-foreground" : "border border-border"}`}>Framed copies{orders.length ? ` (${orders.length})` : ""}</Link>
      </div>
      {loc.search.includes("paid=1") && <p className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm">Payment received. We'll message you as your framed copy moves along.</p>}
      {!ordersView ? (<>
        {held.length > 0 && <section className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4">
          <h2 className="flex items-center gap-2 font-bold"><Lock className="h-4 w-4 text-amber-400" />{held.length} certificate{held.length > 1 ? "s" : ""} waiting for you</h2>
          <p className="mt-1 text-sm text-muted-foreground">Finish your profile to unlock {held.length > 1 ? "them" : "it"}{readiness?.missing?.length ? `: ${readiness.missing.map((m) => m.label.toLowerCase()).join(", ")}` : ""}.</p>
          <Link to="/profile/complete" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">Complete my profile</Link>
        </section>}
        {ready.length === 0 && held.length === 0 && <p className="rounded-2xl border border-border p-6 text-sm text-muted-foreground">No certificates yet. When an organiser issues certificates for a competition you played, coached or refereed in, they'll arrive here.</p>}
        <div className="grid min-w-0 grid-cols-1 gap-2">{[...ready, ...held].map((c) => (
          <Link key={c.id} to={`/certificates/${c.id}`} className="flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-card p-3 hover:border-primary">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-secondary">{c.status === "awaiting_profile" ? <Lock className="h-5 w-5 text-amber-400" /> : !c.opened ? <Gift className="h-5 w-5 text-primary" /> : <Award className="h-5 w-5 text-primary" />}</span>
            <span className="min-w-0 flex-1"><span className="block truncate font-bold">{String(c.honour || KIND_LABEL[c.kind]).split(" — ")[0]}</span><span className="block truncate text-xs text-muted-foreground">{c.competition}{c.season ? ` · ${c.season}` : ""}{c.who !== "player" ? ` · as ${c.who}` : ""}</span></span>
            <span className="shrink-0 text-xs font-bold text-primary">{c.status === "awaiting_profile" ? "Locked" : !c.opened ? "Open your gift" : "View"}</span>
          </Link>))}</div>
      </>) : (
        <div className="grid gap-2">{orders.length === 0 ? <p className="rounded-2xl border border-border p-6 text-sm text-muted-foreground">No framed copies yet. Open any certificate and tap "Order a framed copy".</p> : orders.map((o) => (
          <div key={o.id} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3">
            <Frame className="h-5 w-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{o.product} × {o.quantity}</span><span className="block truncate text-xs text-muted-foreground">{o.player} · {o.competition} · {o.order_no}</span>{o.tracking_note && <span className="block text-xs">{o.tracking_note}</span>}</span>
            <span className="text-right text-xs"><b className="block">{naira(o.total_minor)}</b>{ORDER_STATUS[o.status] || o.status}</span>
          </div>))}</div>
      )}
    </main>
  );
}
