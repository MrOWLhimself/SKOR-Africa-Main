import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { MORE_SPORTS, PLATFORM_FEATURES, SPORT_ENGINES } from "@/data/sportEngines";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";

export function useSportsSummary() {
  return useQuery({ queryKey: ["sports-summary"], staleTime: 300000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_sports_summary"); return error ? [] : data || []; } });
}
export const countFor = (summary, engine, key) => (summary || []).filter((r) => engine.dbSports.includes(r.sport)).reduce((n, r) => n + (Number(r[key]) || 0), 0);

/** /sports: every sport engine on SKOR Africa. */
export default function SportsHub() {
  const { data: summary = [] } = useSportsSummary();
  usePageMeta({
    title: "Sports on SKOR Africa | Football, Basketball, Volleyball, Tennis, Athletics and more",
    description: "SKOR Africa runs competitions in football, basketball, 3x3, volleyball, beach volleyball, tennis, table tennis, badminton, squash, athletics and scrabble, with live consoles, official box scores, player statistics and rankings.",
    structuredData: { "@context": "https://schema.org", "@type": "CollectionPage", name: "Sports on SKOR Africa", url: "https://skor.africa/sports",
      hasPart: SPORT_ENGINES.map((s) => ({ "@type": "WebPage", name: `${s.name} on SKOR Africa`, url: `https://skor.africa/sports/${s.slug}` })) },
  });
  const totals = ["competitions", "matches", "players"].map((k) => [k, summary.reduce((n, r) => n + (Number(r[k]) || 0), 0)]);
  return (
    <main className="min-h-screen bg-[#080d0a] text-white">
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[120%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(191,254,0,.16),transparent)]" />
        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:py-24">
          <p className="text-[11px] font-black uppercase tracking-[.3em] text-[#BFFE00]">Sport engines</p>
          <h1 className="mt-3 max-w-4xl font-heading text-5xl uppercase leading-[.95] sm:text-7xl">One platform. Every sport Africa plays.</h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-white/65">Each sport on SKOR has its own engine: the real rules, a live scoring console, official reports, player statistics and rankings. Organisers run the competition; players get a record that follows them.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/create/competition" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#BFFE00] px-5 font-black text-black">Start a competition <ArrowRight className="h-4 w-4" /></Link>
            <Link to="/demo" className="inline-flex min-h-12 items-center rounded-xl border border-[#BFFE00]/40 px-5 font-bold text-[#BFFE00]">See it in action</Link>
            <Link to="/match-centre" className="inline-flex min-h-12 items-center rounded-xl border border-white/20 px-5 font-bold">Live now</Link>
          </div>
          <div className="mt-10 grid max-w-xl grid-cols-3 gap-3">
            {totals.map(([k, v]) => <div key={k} className="rounded-2xl border border-white/10 bg-white/[.03] p-4"><p className="font-heading text-3xl text-[#BFFE00]">{v.toLocaleString()}</p><p className="text-xs uppercase tracking-widest text-white/50">{k}</p></div>)}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 pt-10"><CommercialSponsorSlot placementKey="sports_hub_inline" /></div>
      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="font-heading text-3xl uppercase">Choose a sport</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SPORT_ENGINES.map((s) => {
            const comps = countFor(summary, s, "competitions"), matches = countFor(summary, s, "matches");
            return (
              <Link key={s.slug} to={`/sports/${s.slug}`} className="group flex flex-col rounded-3xl border border-white/10 bg-white/[.03] p-5 transition hover:border-[#BFFE00]/50 hover:bg-white/[.05]">
                <div className="flex items-center justify-between"><span className="text-4xl" aria-hidden>{s.icon}</span><span className="rounded-full bg-[#BFFE00]/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-[#BFFE00]">{s.family}</span></div>
                <h3 className="mt-4 font-heading text-2xl uppercase">{s.name}</h3>
                <p className="mt-1 flex-1 text-sm leading-6 text-white/60">{s.tagline}</p>
                <div className="mt-4 flex items-center justify-between text-xs text-white/45"><span>{comps ? `${comps} competitions · ${matches} matches` : "Ready to use"}</span><ArrowRight className="h-4 w-4 text-[#BFFE00] transition group-hover:translate-x-1" /></div>
              </Link>
            );
          })}
        </div>
        <p className="mt-6 text-sm text-white/50">Also used for results and medal tables at multi-sport Games: {MORE_SPORTS.join(", ")}.</p>
      </section>

      <section className="border-t border-white/10 bg-white/[.02]">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="font-heading text-3xl uppercase">What every sport gets</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{PLATFORM_FEATURES.map(([t, d]) => <div key={t} className="rounded-2xl border border-white/10 p-5"><h3 className="font-black text-[#BFFE00]">{t}</h3><p className="mt-2 text-sm leading-6 text-white/60">{d}</p></div>)}</div>
        </div>
      </section>
    </main>
  );
}
