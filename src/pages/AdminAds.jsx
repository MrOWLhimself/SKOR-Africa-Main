import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import AdminCommercialAdsConsole from "@/components/admin/AdminCommercialAdsConsole";
import { NEWS_SLOTS } from "@/components/news/NewsAdSlot";

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const SETTINGS = ["adsense_publisher_id", "adsense_enabled", "ads_txt_content"];

async function saveSetting(key, value) {
  const { data: existing } = await supabase.from("site_settings").select("key").eq("key", key).maybeSingle();
  const q = existing ? supabase.from("site_settings").update({ value, updated_at: new Date().toISOString() }).eq("key", key) : supabase.from("site_settings").insert({ key, value });
  const { error } = await q;
  if (error) throw error;
}

function AdSenseSettings() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin-ads-settings"], queryFn: async () => {
    const [{ data: s }, { data: p }] = await Promise.all([
      supabase.from("site_settings").select("key,value").in("key", SETTINGS),
      supabase.from("ad_placements").select("id,placement_key,name,adsense_slot_id,is_enabled").eq("page_group", "news").order("placement_key"),
    ]);
    return { settings: Object.fromEntries((s || []).map((r) => [r.key, r.value || ""])), placements: p || [] };
  } });
  const [draft, setDraft] = useState({});
  const val = (k) => draft[k] ?? data?.settings?.[k] ?? "";
  const [slots, setSlots] = useState({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const pub = val("adsense_publisher_id").trim();
      if (pub && !/^(ca-)?pub-\d{10,20}$/.test(pub)) throw new Error("The publisher ID looks like pub-1234567890123456.");
      const lines = val("ads_txt_content").split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.some((l) => !l.startsWith("#") && l.split(",").length < 3)) throw new Error("Each ads.txt line needs at least: domain, publisher ID, DIRECT or RESELLER.");
      for (const k of SETTINGS) if (draft[k] !== undefined) await saveSetting(k, k === "ads_txt_content" ? lines.join("\n") : String(draft[k]).trim());
      for (const [id, v] of Object.entries(slots)) {
        if (v.adsense_slot_id && !/^\d{6,20}$/.test(v.adsense_slot_id)) throw new Error("AdSense slot IDs are numbers only.");
        const { error } = await supabase.from("ad_placements").update({ adsense_slot_id: v.adsense_slot_id ?? undefined, is_enabled: v.is_enabled ?? undefined }).eq("id", id);
        if (error) throw error;
      }
      setDraft({}); setSlots({}); qc.invalidateQueries({ queryKey: ["admin-ads-settings"] }); qc.invalidateQueries({ queryKey: ["ad-placement"] });
      toast.success("Ad settings saved");
    } catch (e) { toast.error(e.message || "Could not save"); } finally { setBusy(false); }
  };
  return <section className="space-y-4 rounded-2xl border p-5">
    <div><h2 className="font-heading text-2xl">AdSense</h2><p className="text-sm text-muted-foreground">One unit per slot. Auto ads stay off so the page layout stays under SKOR's control. A slot without a unit ID shows a SKOR house promo, then collapses.</p></div>
    <div className="grid gap-3 md:grid-cols-2">
      <label className="text-xs">Publisher ID<Input value={val("adsense_publisher_id")} onChange={(e) => setDraft((d) => ({ ...d, adsense_publisher_id: e.target.value }))} placeholder="pub-1234567890123456" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={val("adsense_enabled") === "true"} onChange={(e) => setDraft((d) => ({ ...d, adsense_enabled: e.target.checked ? "true" : "false" }))} />AdSense switched on</label>
    </div>
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="py-2">Slot</th><th>Reserved height (desktop / phone)</th><th>AdSense unit ID</th><th>On</th></tr></thead><tbody>
      {(data?.placements || []).map((p) => { const k = p.placement_key.replace(/^news_/, ""); const s = slots[p.id] || {}; return <tr key={p.id} className="border-t"><td className="py-2 font-semibold">{p.name}<span className="block text-xs font-normal text-muted-foreground">{p.placement_key}</span></td><td className="text-xs">{NEWS_SLOTS[k] ? `${NEWS_SLOTS[k].desktop}px / ${NEWS_SLOTS[k].mobile}px` : "–"}</td><td><Input className="h-9 max-w-[180px]" inputMode="numeric" value={s.adsense_slot_id ?? p.adsense_slot_id ?? ""} onChange={(e) => setSlots((v) => ({ ...v, [p.id]: { ...v[p.id], adsense_slot_id: e.target.value.trim() || null } }))} placeholder="1234567890" /></td><td><input type="checkbox" aria-label={`${p.name} on`} checked={s.is_enabled ?? p.is_enabled} onChange={(e) => setSlots((v) => ({ ...v, [p.id]: { ...v[p.id], is_enabled: e.target.checked } }))} /></td></tr>; })}
    </tbody></table></div>
    <label className="block text-xs">ads.txt (served at <a className="underline" href="/ads.txt" target="_blank" rel="noreferrer">skor.africa/ads.txt</a>)<textarea className="mt-1 h-32 w-full rounded-lg border bg-background p-2 font-mono text-xs" value={val("ads_txt_content")} onChange={(e) => setDraft((d) => ({ ...d, ads_txt_content: e.target.value }))} /></label>
    <Button disabled={busy} onClick={save}>{busy ? "Saving…" : "Save ad settings"}</Button>
  </section>;
}

function DeliveryReport() {
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(today());
  const { data: rows = [], isLoading, error } = useQuery({ queryKey: ["admin-ad-report", from, to], queryFn: async () => { const { data, error: e } = await supabase.rpc("news_ad_report", { p_from: from, p_to: to }); if (e) throw e; return data || []; } });
  const totals = useMemo(() => rows.reduce((t, r) => ({ imp: t.imp + Number(r.impressions || 0), clk: t.clk + Number(r.clicks || 0) }), { imp: 0, clk: 0 }), [rows]);
  const csv = () => {
    const head = ["day", "campaign", "advertiser", "placement", "device", "impressions", "clicks", "ctr"];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const body = rows.map((r) => [r.day, r.campaign, r.advertiser, r.placement, r.device, r.impressions, r.clicks, r.impressions ? (r.clicks / r.impressions * 100).toFixed(2) : "0"].map(esc).join(","));
    const blob = new Blob([[head.join(","), ...body].join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `skor-ads-${from}-to-${to}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return <section className="space-y-4 rounded-2xl border p-5">
    <div className="flex flex-wrap items-end gap-3"><div className="mr-auto"><h2 className="font-heading text-2xl">Delivery report</h2><p className="text-sm text-muted-foreground">An impression counts when at least half the ad is on screen for one second. Bots are excluded.</p></div>
      <label className="text-xs">From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label className="text-xs">To<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      <Button variant="outline" onClick={csv} disabled={!rows.length}><Download className="mr-2 h-4 w-4" />CSV</Button></div>
    <div className="grid grid-cols-3 gap-3 text-center"><div className="rounded-xl border p-3"><div className="text-2xl font-black">{totals.imp.toLocaleString("en-GB")}</div><div className="text-xs text-muted-foreground">Impressions</div></div><div className="rounded-xl border p-3"><div className="text-2xl font-black">{totals.clk.toLocaleString("en-GB")}</div><div className="text-xs text-muted-foreground">Clicks</div></div><div className="rounded-xl border p-3"><div className="text-2xl font-black">{totals.imp ? (totals.clk / totals.imp * 100).toFixed(2) : "0.00"}%</div><div className="text-xs text-muted-foreground">CTR</div></div></div>
    {isLoading ? <p className="text-sm">Loading…</p> : error ? <p className="text-sm text-destructive">{error.message}</p> : !rows.length ? <p className="text-sm text-muted-foreground">No delivery in this period.</p> :
      <div className="max-h-[480px] overflow-auto"><table className="w-full text-sm"><thead className="sticky top-0 bg-background"><tr className="text-left text-xs text-muted-foreground"><th className="py-2">Day</th><th>Campaign</th><th>Placement</th><th>Device</th><th className="text-right">Impr.</th><th className="text-right">Clicks</th><th className="text-right">CTR</th></tr></thead><tbody>
        {rows.map((r, i) => <tr key={i} className="border-t"><td className="py-1.5">{r.day}</td><td>{r.campaign}<span className="block text-xs text-muted-foreground">{r.advertiser}</span></td><td className="text-xs">{r.placement}</td><td className="text-xs">{r.device}</td><td className="text-right tabular-nums">{r.impressions}</td><td className="text-right tabular-nums">{r.clicks}</td><td className="text-right tabular-nums">{r.impressions ? (r.clicks / r.impressions * 100).toFixed(1) : "0.0"}%</td></tr>)}
      </tbody></table></div>}
  </section>;
}

export default function AdminAds() {
  usePageMeta({ title: "Ads | SKOR Admin", robots: "noindex,nofollow" });
  return <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
    <header><p className="text-xs font-black uppercase tracking-[.2em] text-primary">Admin</p><h1 className="font-heading text-4xl">Ads</h1><p className="text-sm text-muted-foreground">Every SKOR News slot tries a manual campaign first, then AdSense, then a SKOR house promo, then collapses. Betting, alcohol and adult campaigns are blocked from family-safe competitions and sections. <Link to="/news" className="underline">Open SKOR News</Link></p></header>
    <DeliveryReport />
    <AdSenseSettings />
    <section className="rounded-2xl border p-5"><h2 className="mb-3 font-heading text-2xl">Campaigns, creatives and targeting</h2><AdminCommercialAdsConsole /></section>
  </main>;
}
