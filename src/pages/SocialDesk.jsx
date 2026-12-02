import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, Eye, Gift, Loader2, Send, Share2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";

const KINDS = [["", "All"], ["result", "Results"], ["fixtures", "Fixtures"], ["fixture", "Matchday"], ["motm", "Player of the match"], ["top_scorers", "Top scorers"], ["table", "Tables"], ["award", "Awards"]];

/** /admin/social-desk: every card made on SKOR, for SKOR's own social accounts. */
export default function SocialDesk() {
  usePageMeta({ title: "Social desk | SKOR Africa", description: "Cards made across SKOR.", robots: "noindex, nofollow" });
  const [kind, setKind] = useState("");
  const [view, setView] = useState("cards");
  const { data: cards = [], isLoading, error } = useQuery({ queryKey: ["social-desk", kind], queryFn: async () => { const { data, error } = await supabase.rpc("skor_social_desk", { p_limit: 120, p_kind: kind || null }); if (error) throw error; return data || []; } });
  const copy = (c) => navigator.clipboard.writeText(`${(c.caption || c.title).replace(/#SKORAfrica/g, "").trim()}\nvia @SkorAfrica\nhttps://skor.africa/card/${c.id}`).then(() => toast.success("Caption copied"));
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6">
      <div><p className="text-xs font-black uppercase tracking-[.25em] text-primary">Social desk</p><h1 className="font-heading text-4xl">Cards across SKOR</h1><p className="mt-1 text-sm text-muted-foreground">Every card organisers make, newest first. Repost the best on SKOR's own channels.</p></div>
      <div className="flex gap-2">{[["cards", "Cards"], ["rewards", "Organiser rewards"]].map(([k, l]) => <button key={k} type="button" onClick={() => setView(k)} className={`rounded-xl border px-4 py-2 text-sm font-bold ${view === k ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>{l}</button>)}</div>
      {view === "rewards" ? <RewardsAdmin /> : <>
      <div className="flex gap-2 overflow-x-auto pb-1">{KINDS.map(([k, l]) => <button key={k || "all"} type="button" onClick={() => setKind(k)} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-bold ${kind === k ? "border-primary bg-primary text-black" : "border-border text-muted-foreground"}`}>{l}</button>)}</div>
      {isLoading ? <div className="grid place-items-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        : error ? <p className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">{error.message}</p>
        : !cards.length ? <p className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">No cards yet.</p>
        : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{cards.map((c) => (
          <article key={c.id} className="overflow-hidden rounded-2xl border border-border bg-card">
            <Link to={`/card/${c.id}`}><img src={c.image_url} alt={c.title} className="aspect-[4/5] w-full object-cover" loading="lazy" /></Link>
            <div className="space-y-2 p-3">
              <p className="line-clamp-1 text-sm font-bold">{c.title}</p>
              <p className="line-clamp-1 text-xs text-muted-foreground">{c.tournament} · {new Date(c.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</p>
              <p className="flex gap-3 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" />{c.views}</span><span className="inline-flex items-center gap-1"><Share2 className="h-3 w-3" />{c.shares}</span><span className="inline-flex items-center gap-1"><Download className="h-3 w-3" />{c.downloads}</span><span className="inline-flex items-center gap-1"><Send className="h-3 w-3" />{c.sent_count}</span></p>
              <div className="grid grid-cols-2 gap-1.5"><a href={c.image_url} download target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-border text-xs font-bold"><Download className="h-3.5 w-3.5" />Image</a><button type="button" onClick={() => copy(c)} className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-border text-xs font-bold"><Copy className="h-3.5 w-3.5" />Caption</button></div>
            </div>
          </article>
        ))}</div>}
      </>}
    </div>
  );
}

function RewardsAdmin() {
  const qc = useQueryClient();
  const { data: rows = [], isLoading, error } = useQuery({ queryKey: ["card-rewards-admin"], queryFn: async () => { const { data, error } = await supabase.rpc("skor_card_rewards_admin"); if (error) throw error; return data || []; } });
  const grant = async (r) => {
    const months = Math.max(1, Number(r.months_due) || 1);
    const { error } = await supabase.rpc("skor_card_reward_grant", { p_user: r.user_id, p_months: months, p_reason: `Card referrals: ${r.competitions} new competitions` });
    if (error) return toast.error(error.message);
    toast.success(`Recorded ${months} month${months === 1 ? "" : "s"} for ${r.name}. Apply them to the plan in billing.`);
    qc.invalidateQueries({ queryKey: ["card-rewards-admin"] });
  };
  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  if (error) return <p className="text-sm text-muted-foreground">{error.message}</p>;
  if (!rows.length) return <p className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">No sign-ups from cards yet.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-border">
      <table className="w-full min-w-[640px] text-sm">
        <thead><tr className="text-left text-[11px] uppercase tracking-widest text-muted-foreground"><th className="p-3">Organiser</th><th className="p-3 text-right">Sign-ups</th><th className="p-3 text-right">New competitions</th><th className="p-3 text-right">Granted</th><th className="p-3 text-right">Due</th><th className="p-3" /></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.user_id} className="border-t border-border/50"><td className="p-3"><b>{r.name}</b><span className="block text-xs text-muted-foreground">{r.email}</span></td><td className="p-3 text-right">{r.signups}</td><td className="p-3 text-right">{r.competitions}</td><td className="p-3 text-right">{r.months_granted}</td><td className="p-3 text-right font-black text-primary">{Math.max(0, r.months_due)}</td>
          <td className="p-3 text-right">{r.months_due > 0 && <button type="button" onClick={() => grant(r)} className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-black text-black"><Gift className="h-3.5 w-3.5" />Record {r.months_due} month{r.months_due === 1 ? "" : "s"}</button>}</td></tr>)}</tbody>
      </table>
      <p className="p-3 text-xs text-muted-foreground">Recording a reward keeps the ledger; apply the free months to the organiser's plan in billing.</p>
    </div>
  );
}
