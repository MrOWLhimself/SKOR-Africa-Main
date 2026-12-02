import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { SPORT_ENGINES } from "@/data/sportEngines";
import { EMBED_VIEWS } from "@/pages/SportEmbed";

const field = "mt-1 w-full rounded-xl border border-white/15 bg-[#101611] px-3 py-2.5 text-sm text-white";

/** /widgets: build a live scores / results / leaders / table widget and copy the iframe code. */
export default function WidgetBuilder() {
  usePageMeta({ title: "Free sports widgets for your website | SKOR Africa", description: "Add live scores, results, fixtures, leaders and tables for football, basketball, volleyball, tennis, athletics and more to any website with one line of code.", canonical: "/widgets" });
  const [sport, setSport] = useState("basketball");
  const [view, setView] = useState("results");
  const [theme, setTheme] = useState("dark");
  const [limit, setLimit] = useState(6);
  const [tournament, setTournament] = useState("");
  const [height, setHeight] = useState(420);
  const [copied, setCopied] = useState(false);
  const engine = SPORT_ENGINES.find((s) => s.slug === sport);
  const { data: tournaments = [] } = useQuery({ queryKey: ["widget-tournaments", sport], staleTime: 300000,
    queryFn: async () => { const { data } = await supabase.from("tournaments").select("id,name,status").in("sport", engine.dbSports).order("created_at", { ascending: false }).limit(60); return data || []; } });
  const src = useMemo(() => {
    const q = new URLSearchParams({ sport, view, theme, limit: String(limit) });
    if (tournament) q.set("tournament", tournament);
    return `/embed/sport?${q.toString()}`;
  }, [sport, view, theme, limit, tournament]);
  const code = `<iframe src="https://skor.africa${src}" title="${engine.name} on SKOR Africa" width="100%" height="${height}" style="border:0;max-width:640px" loading="lazy"></iframe>`;
  const copy = async () => { try { await navigator.clipboard.writeText(code); setCopied(true); toast.success("Widget code copied"); setTimeout(() => setCopied(false), 2000); } catch { toast.error("Copy failed. Select the code and copy it."); } };
  return (
    <main className="min-h-screen bg-[#080d0a] text-white">
      <div className="mx-auto max-w-6xl px-4 py-12">
        <p className="text-[11px] font-black uppercase tracking-[.3em] text-[#BFFE00]">Widgets</p>
        <h1 className="mt-3 font-heading text-5xl uppercase leading-[.95] sm:text-6xl">Put live sport on your website.</h1>
        <p className="mt-4 max-w-2xl text-white/65">Free for schools, clubs, federations, sponsors and media. Pick a sport and what to show, then paste one line of code. It updates on its own.</p>
        <div className="mt-10 grid gap-8 lg:grid-cols-[360px_1fr]">
          <div className="space-y-4 rounded-3xl border border-white/10 bg-white/[.03] p-5">
            <label className="block text-xs text-white/55">Sport<select value={sport} onChange={(e) => { setSport(e.target.value); setTournament(""); }} className={field}>{SPORT_ENGINES.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></label>
            <div className="text-xs text-white/55">Show<div className="mt-1 grid grid-cols-2 gap-2">{EMBED_VIEWS.map(([k, l]) => <button key={k} type="button" onClick={() => setView(k)} className={`rounded-xl border px-3 py-2 text-sm font-bold ${view === k ? "border-[#BFFE00] bg-[#BFFE00] text-black" : "border-white/15 text-white"}`}>{l}</button>)}</div></div>
            {view === "table" && <label className="block text-xs text-white/55">Competition<select value={tournament} onChange={(e) => setTournament(e.target.value)} className={field}><option value="">Choose a competition</option>{tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-white/55">Theme<select value={theme} onChange={(e) => setTheme(e.target.value)} className={field}><option value="dark">Dark</option><option value="light">Light</option></select></label>
              <label className="block text-xs text-white/55">Rows<input type="number" min={1} max={20} value={limit} onChange={(e) => setLimit(Math.min(20, Math.max(1, Number(e.target.value) || 1)))} className={field} /></label>
            </div>
            <label className="block text-xs text-white/55">Height (px)<input type="number" min={200} max={1200} step={20} value={height} onChange={(e) => setHeight(Number(e.target.value) || 420)} className={field} /></label>
            <div>
              <p className="text-xs text-white/55">Code</p>
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-white/10 bg-black/40 p-3 text-[11px] text-white/80">{code}</pre>
              <button type="button" onClick={copy} className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] font-black text-black">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copied" : "Copy code"}</button>
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs uppercase tracking-widest text-white/45">Preview</p>
            <div className="rounded-3xl border border-white/10 bg-[repeating-linear-gradient(45deg,rgba(255,255,255,.02)_0_12px,transparent_12px_24px)] p-4">
              <iframe key={src} src={src} title="Widget preview" className="w-full max-w-[640px] rounded-2xl border-0" style={{ height }} />
            </div>
            <p className="mt-4 text-sm text-white/55">Need club or competition widgets with your own branding, or data in your app? See <Link to="/developers" className="font-bold text-[#BFFE00]">developers</Link>.</p>
          </div>
        </div>
      </div>
    </main>
  );
}
