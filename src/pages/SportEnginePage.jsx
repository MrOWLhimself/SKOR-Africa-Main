import React from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { SPORT_ENGINES } from "@/data/sportEngines";
import { DEMO_SPORTS } from "@/data/demoFeeds";
import { publicCompetitionPath, publicPlayerPath } from "@/lib/publicEntityRoutes";

function List({ title, items }) {
  if (!items?.length) return null;
  return (
    <div className="rounded-3xl border border-white/10 bg-white/[.03] p-5">
      <h3 className="text-[11px] font-black uppercase tracking-[.2em] text-[#BFFE00]">{title}</h3>
      <ul className="mt-3 space-y-2">{items.map((x) => <li key={x} className="flex gap-2 text-sm leading-6 text-white/75"><Check className="mt-1 h-4 w-4 shrink-0 text-[#BFFE00]" />{x}</li>)}</ul>
    </div>
  );
}

const LEADER_COLS = {
  basketball: [["ppg", "PPG"], ["rpg", "RPG"], ["apg", "APG"], ["games", "G"]], "basketball-3x3": [["ppg", "PPG"], ["games", "G"]],
  volleyball: [["points", "Pts"], ["kills", "Kills"], ["blocks", "Blk"], ["aces", "Aces"]], "beach-volleyball": [["points", "Pts"], ["aces", "Aces"]],
  tennis: [["wins", "Wins"], ["matches", "Played"]], "table-tennis": [["wins", "Wins"], ["matches", "Played"]], badminton: [["wins", "Wins"], ["matches", "Played"]], squash: [["wins", "Wins"], ["matches", "Played"]],
};

/** /sports/:slug: one sport engine. */
export default function SportEnginePage() {
  const { slug } = useParams();
  const s = SPORT_ENGINES.find((x) => x.slug === slug);
  const { data: ov } = useQuery({ queryKey: ["sport-overview", slug], enabled: !!s, staleTime: 120000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_sport_overview", { p_sports: s.dbSports }); return error ? null : data; } });
  const leaderSport = s?.dbSports?.[0];
  const { data: leaders = [] } = useQuery({ queryKey: ["sport-leaders", slug], enabled: !!s && slug !== "football" && slug !== "scrabble", staleTime: 300000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_sport_leaders", { p_sport: leaderSport, p_limit: 10 }); return error ? [] : data || []; } });
  usePageMeta(s ? {
    title: `${s.name} on SKOR Africa | Live scores, stats and competition management`,
    description: `${s.tagline} ${s.summary[0]}`.slice(0, 300),
    canonical: `/sports/${s.slug}`,
    structuredData: { "@context": "https://schema.org", "@graph": [
      { "@type": "WebPage", name: `${s.name} on SKOR Africa`, url: `https://skor.africa/sports/${s.slug}`, about: { "@type": "Thing", name: s.name }, description: s.tagline },
      { "@type": "FAQPage", mainEntity: s.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Sports", item: "https://skor.africa/sports" }, { "@type": "ListItem", position: 2, name: s.name, item: `https://skor.africa/sports/${s.slug}` }] },
    ] },
  } : {});
  if (!s) return <Navigate to="/sports" replace />;
  const cols = LEADER_COLS[s.slug];
  const others = SPORT_ENGINES.filter((x) => x.slug !== s.slug && x.family === s.family).slice(0, 4);
  return (
    <main className="min-h-screen bg-[#080d0a] text-white">
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[120%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(191,254,0,.16),transparent)]" />
        <div className="relative mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <nav className="text-xs text-white/50"><Link to="/sports" className="hover:text-white">Sports</Link> / <span className="text-white/80">{s.name}</span></nav>
          <div className="mt-4 flex items-center gap-3"><span className="text-5xl" aria-hidden>{s.icon}</span><span className="rounded-full bg-[#BFFE00]/15 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#BFFE00]">{s.family} · {s.status}</span></div>
          <h1 className="mt-4 max-w-4xl font-heading text-5xl uppercase leading-[.95] sm:text-7xl">{s.name} on SKOR Africa</h1>
          <p className="mt-4 max-w-3xl text-xl leading-8 text-white/75">{s.tagline}</p>
          <div className="mt-6 max-w-3xl space-y-4 text-base leading-8 text-white/60">{s.summary.map((p) => <p key={p}>{p}</p>)}</div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/create/competition" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#BFFE00] px-5 font-black text-black">Run a {s.name.toLowerCase()} competition <ArrowRight className="h-4 w-4" /></Link>
            {DEMO_SPORTS.some((d) => d.engine === s.slug) && <Link to={`/demo/${DEMO_SPORTS.find((d) => d.engine === s.slug).slug}`} className="inline-flex min-h-12 items-center rounded-xl border border-[#BFFE00]/40 px-5 font-bold text-[#BFFE00]">See a sample box score</Link>}
            <Link to="/match-centre" className="inline-flex min-h-12 items-center rounded-xl border border-white/20 px-5 font-bold">Live and results</Link>
            <Link to={`/records?sport=${encodeURIComponent(s.dbSports[0])}`} className="inline-flex min-h-12 items-center rounded-xl border border-white/20 px-5 font-bold">Records</Link>
          </div>
          {ov && (ov.competitions > 0 || ov.matches > 0) && (
            <div className="mt-10 grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
              {[["competitions", "Competitions"], ["matches", "Matches"], ["completed", "Results"], ["players", "Players"]].map(([k, l]) => <div key={k} className="rounded-2xl border border-white/10 bg-white/[.03] p-4"><p className="font-heading text-3xl text-[#BFFE00]">{Number(ov[k] || 0).toLocaleString()}</p><p className="text-xs uppercase tracking-widest text-white/50">{l}</p></div>)}
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-4 py-12 md:grid-cols-2">
        <List title="Live console" items={s.console} />
        <List title="Statistics recorded" items={s.stats} />
        <List title="Official reports" items={s.reports} />
        <List title="Formats" items={s.formats} />
      </section>

      {(cols && leaders.length > 0) || (s.slug === "athletics" && leaders.length > 0) ? (
        <section className="mx-auto max-w-6xl px-4 pb-12">
          <h2 className="font-heading text-3xl uppercase">{s.slug === "athletics" ? "Best marks on SKOR" : "Leaders"}</h2>
          <div className="mt-4 overflow-x-auto rounded-3xl border border-white/10">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-widest text-white/40"><th className="p-3">#</th>{s.slug === "athletics" ? <><th className="p-3">Event</th><th className="p-3">Athlete</th><th className="p-3">Team</th><th className="p-3">Mark</th></> : <><th className="p-3">Player</th><th className="p-3">Team</th>{cols.map(([, l]) => <th key={l} className="p-3 text-right">{l}</th>)}</>}</tr></thead>
              <tbody>
                {leaders.map((r, i) => {
                  const to = r.profile_id ? publicPlayerPath(r) : null;
                  const nm = to ? <Link to={to} className="font-bold hover:text-[#BFFE00]">{r.name}</Link> : <span className="font-bold">{r.name}</span>;
                  return s.slug === "athletics"
                    ? <tr key={i} className="border-t border-white/5"><td className="p-3 text-white/40">{i + 1}</td><td className="p-3">{r.discipline} {r.gender ? <span className="text-white/40">({r.gender})</span> : null}</td><td className="p-3">{nm}</td><td className="p-3 text-white/60">{r.team}</td><td className="p-3 font-heading text-lg text-[#BFFE00]">{r.mark}</td></tr>
                    : <tr key={i} className="border-t border-white/5"><td className="p-3 text-white/40">{i + 1}</td><td className="p-3">{nm}</td><td className="p-3 text-white/60">{r.team || ""}</td>{cols.map(([k]) => <td key={k} className="p-3 text-right tabular-nums">{r[k] ?? 0}</td>)}</tr>;
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {ov && (ov.recent_competitions?.length > 0 || ov.results?.length > 0) && (
        <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-12 md:grid-cols-2">
          {ov.recent_competitions?.length > 0 && (
            <div className="rounded-3xl border border-white/10 p-5"><h2 className="font-heading text-2xl uppercase">Competitions</h2>
              <ul className="mt-3 divide-y divide-white/5">{ov.recent_competitions.map((c) => <li key={c.id}><Link to={publicCompetitionPath({ slug: c.competition_slug, competition_id: c.competition_id, id: c.id }) || "/competitions"} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-[#BFFE00]"><span className="truncate font-bold">{c.name}</span><span className="shrink-0 text-xs text-white/40">{c.status}</span></Link></li>)}</ul></div>
          )}
          {ov.results?.length > 0 && (
            <div className="rounded-3xl border border-white/10 p-5"><h2 className="font-heading text-2xl uppercase">Latest results</h2>
              <ul className="mt-3 divide-y divide-white/5">{ov.results.map((m) => <li key={m.id}><Link to={`/matches/${encodeURIComponent(m.id)}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-[#BFFE00]"><span className="min-w-0 truncate">{m.home_team_name} <b className="text-[#BFFE00]">{m.home_score}–{m.away_score}</b> {m.away_team_name}</span><span className="shrink-0 text-xs text-white/40">{m.match_date || ""}</span></Link></li>)}</ul></div>
          )}
        </section>
      )}

      <section className="border-t border-white/10 bg-white/[.02]">
        <div className="mx-auto max-w-4xl px-4 py-12">
          <h2 className="font-heading text-3xl uppercase">{s.name}: questions</h2>
          <div className="mt-5 space-y-3">{s.faq.map(([q, a]) => <details key={q} className="rounded-2xl border border-white/10 p-4" open><summary className="cursor-pointer font-bold">{q}</summary><p className="mt-2 text-sm leading-7 text-white/65">{a}</p></details>)}</div>
          {others.length > 0 && <div className="mt-10"><p className="text-xs font-black uppercase tracking-widest text-white/40">More {s.family.toLowerCase()}s</p><div className="mt-3 flex flex-wrap gap-2">{others.map((o) => <Link key={o.slug} to={`/sports/${o.slug}`} className="rounded-xl border border-white/15 px-3 py-2 text-sm font-bold hover:border-[#BFFE00]/50">{o.icon} {o.name}</Link>)}<Link to="/sports" className="rounded-xl border border-white/15 px-3 py-2 text-sm font-bold">All sports →</Link></div></div>}
        </div>
      </section>
    </main>
  );
}
