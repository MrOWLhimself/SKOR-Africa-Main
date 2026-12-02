import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Frame, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { createPrintOrder, payPrintOrder, printCatalog } from "@/lib/certificates";

const naira = (minor) => `₦${(Number(minor || 0) / 100).toLocaleString("en-NG")}`;
const input = "mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
const STATES = ["Abia","Adamawa","Akwa Ibom","Anambra","Bauchi","Bayelsa","Benue","Borno","Cross River","Delta","Ebonyi","Edo","Ekiti","Enugu","FCT","Gombe","Imo","Jigawa","Kaduna","Kano","Katsina","Kebbi","Kogi","Kwara","Lagos","Nasarawa","Niger","Ogun","Ondo","Osun","Oyo","Plateau","Rivers","Sokoto","Taraba","Yobe","Zamfara"];

/** Order a framed hard copy of a certificate. The price is set by SKOR's server, never by this form. */
export default function PrintOrderSheet({ cert, onClose }) {
  const { user } = useAuth();
  const { data: cat, isLoading } = useQuery({ queryKey: ["cert-print-catalog"], queryFn: printCatalog, staleTime: 600000 });
  const [f, setF] = useState({ product_code: "a4_gold", quantity: 1, delivery_method: "delivery", recipient_name: cert.player_name || "", phone: "", address: "", city: "", state: "", gift_message: "" });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const product = (cat?.products || []).find((p) => p.code === f.product_code);
  const sw = cat?.delivery?.south_west_states || [];
  const fee = f.delivery_method === "pickup" ? 0 : !f.state ? null : sw.includes(f.state) ? cat?.delivery?.south_west_minor : cat?.delivery?.other_states_minor;
  const total = useMemo(() => (product ? product.price_minor * (Number(f.quantity) || 1) + (fee || 0) : 0), [product, f.quantity, fee]);
  const submit = async (e) => {
    e.preventDefault();
    if (!user) { window.location.href = `/login?returnUrl=${encodeURIComponent(window.location.pathname)}`; return; }
    setBusy(true);
    try { const o = await createPrintOrder({ ...f, code: cert.code }); await payPrintOrder(o.id); }
    catch (err) { toast.error(err.message); setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Order a framed copy">
      <form onSubmit={submit} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-border bg-card p-5 sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div><p className="text-xs font-black uppercase tracking-[.2em] text-primary">Framed copy</p><h2 className="font-heading text-2xl">{cert.player_name}</h2><p className="text-xs text-muted-foreground">{cert.competition}</p></div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full border border-border"><X className="h-4 w-4" /></button>
        </div>
        {isLoading ? <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin text-primary" /> : (<>
          <div className="mt-4 grid gap-2">{(cat?.products || []).map((p) => (
            <label key={p.code} className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 ${f.product_code === p.code ? "border-primary bg-primary/5" : "border-border"}`}>
              <input type="radio" name="product" checked={f.product_code === p.code} onChange={() => set("product_code", p.code)} className="accent-primary" />
              <Frame className="h-5 w-5 shrink-0 text-primary" />
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold">{p.name}</span><span className="block text-xs text-muted-foreground">{p.description}</span></span>
              <span className="text-sm font-black">{naira(p.price_minor)}</span>
            </label>))}</div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {[["delivery", "Deliver to me"], ["pickup", "Pick up at the venue"]].map(([k, l]) => (
              <button key={k} type="button" onClick={() => set("delivery_method", k)} className={`min-h-11 rounded-xl border text-sm font-bold ${f.delivery_method === k ? "border-primary bg-primary/10" : "border-border"}`}>{l}</button>))}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-bold">Receiver's name<input required value={f.recipient_name} onChange={(e) => set("recipient_name", e.target.value)} className={input} /></label>
            <label className="text-sm font-bold">Phone<input required inputMode="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="080…" className={input} /></label>
            {f.delivery_method === "delivery" && <>
              <label className="text-sm font-bold sm:col-span-2">Delivery address<input required value={f.address} onChange={(e) => set("address", e.target.value)} className={input} /></label>
              <label className="text-sm font-bold">Town / city<input value={f.city} onChange={(e) => set("city", e.target.value)} className={input} /></label>
              <label className="text-sm font-bold">State<select required value={f.state} onChange={(e) => set("state", e.target.value)} className={input}><option value="">Choose</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></label>
            </>}
            <label className="text-sm font-bold">Copies<input type="number" min="1" max="20" value={f.quantity} onChange={(e) => set("quantity", e.target.value)} className={input} /></label>
            <label className="text-sm font-bold sm:col-span-2">Gift message <span className="font-normal text-muted-foreground">(optional, printed on a card)</span><textarea maxLength={300} rows={2} value={f.gift_message} onChange={(e) => set("gift_message", e.target.value)} className={`${input} py-2`} /></label>
          </div>
          <div className="mt-4 rounded-2xl bg-secondary p-3 text-sm">
            <div className="flex justify-between"><span>{product?.name} × {f.quantity}</span><b>{naira((product?.price_minor || 0) * (Number(f.quantity) || 1))}</b></div>
            <div className="flex justify-between text-muted-foreground"><span>{f.delivery_method === "pickup" ? "Pickup" : "Delivery"}</span><span>{fee == null ? "Choose state" : fee ? naira(fee) : "Free"}</span></div>
            <div className="mt-1 flex justify-between border-t border-border pt-1 text-base"><span className="font-bold">Total</span><b>{naira(total)}</b></div>
            <p className="mt-1 text-xs text-muted-foreground">Ready in {cat?.delivery?.days || "5–10 working days"}.</p>
          </div>
          <button type="submit" disabled={busy || !product || (f.delivery_method === "delivery" && !f.state)} className="mt-4 min-h-12 w-full rounded-xl bg-primary text-sm font-black text-primary-foreground disabled:opacity-50">{busy ? "Opening payment…" : `Pay ${naira(total)} with Paystack`}</button>
        </>)}
      </form>
    </div>
  );
}
