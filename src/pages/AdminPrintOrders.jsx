import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Frame, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { adminPrintOrders, adminUpdatePrintOrder } from "@/lib/certificates";

const naira = (m) => `₦${(Number(m || 0) / 100).toLocaleString("en-NG")}`;
const NEXT = { paid: ["printing"], printing: ["ready_for_pickup", "shipped"], ready_for_pickup: ["delivered"], shipped: ["delivered"] };
const LABEL = { paid: "Paid", printing: "Printing", ready_for_pickup: "Ready for pickup", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled", refunded: "Refunded", pending_payment: "Awaiting payment" };

/** Admin: framed certificate orders to print, frame and deliver. */
export default function AdminPrintOrders() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const { data: rows = [], isLoading, error } = useQuery({ queryKey: ["admin-print-orders", status], queryFn: () => adminPrintOrders(status || null) });
  const move = async (o, s) => {
    const note = s === "shipped" ? window.prompt("Courier and tracking details (sent to the buyer):") || "" : s === "ready_for_pickup" ? window.prompt("Where to collect it (sent to the buyer):") || "" : "";
    try { await adminUpdatePrintOrder(o.id, s, note); toast.success(`${o.order_no}: ${LABEL[s]}`); qc.invalidateQueries({ queryKey: ["admin-print-orders"] }); } catch (e) { toast.error(e.message); }
  };
  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 py-6 pb-28">
      <header><p className="text-xs font-black uppercase tracking-[.2em] text-primary">Admin</p><h1 className="font-heading text-3xl">Framed certificate orders</h1></header>
      <div className="flex flex-wrap gap-2">{[["", "To do"], ["printing", "Printing"], ["shipped", "Shipped"], ["delivered", "Delivered"], ["pending_payment", "Unpaid"]].map(([k, l]) => (
        <button key={k} type="button" onClick={() => setStatus(k)} className={`min-h-10 rounded-xl px-4 text-sm font-bold ${status === k ? "bg-primary text-primary-foreground" : "border border-border"}`}>{l}</button>))}</div>
      {isLoading ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : error ? <p className="text-sm text-red-400">{error.message}</p> : rows.length === 0 ? <p className="rounded-2xl border border-border p-6 text-sm text-muted-foreground">Nothing here.</p> : (
        <div className="space-y-2">{rows.map((o) => (
          <section key={o.id} className="rounded-2xl border border-border bg-card p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="flex items-center gap-2 font-bold"><Frame className="h-4 w-4 text-primary" />{o.order_no} · {o.product} × {o.quantity}</p>
                <p className="text-xs text-muted-foreground">{o.certificate?.player_name} · {o.certificate?.competition} · <a href={`/certificate/${o.certificate?.code}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary">certificate <ExternalLink className="h-3 w-3" /></a></p></div>
              <div className="text-right"><b>{naira(o.total_minor)}</b><p className="text-xs">{LABEL[o.status] || o.status}</p></div>
            </div>
            <p className="mt-2 text-xs">{o.delivery_method === "pickup" ? "Pickup at the venue" : `${o.address || ""}${o.city ? `, ${o.city}` : ""}, ${o.state || ""}`} · {o.recipient_name} · {o.phone}</p>
            {o.gift_message && <p className="mt-1 text-xs italic">Gift card: "{o.gift_message}"</p>}
            <div className="mt-3 flex flex-wrap gap-2">{(NEXT[o.status] || []).map((s) => <button key={s} type="button" onClick={() => move(o, s)} className="min-h-10 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground">Mark {LABEL[s].toLowerCase()}</button>)}
              {["paid", "printing"].includes(o.status) && <button type="button" onClick={() => move(o, "refunded")} className="min-h-10 rounded-xl border border-border px-3 text-xs font-bold">Refunded</button>}</div>
          </section>))}</div>)}
    </main>
  );
}
