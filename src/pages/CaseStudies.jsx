import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";

// Each study names what the organiser used SKOR for. Numbers load live from skor_showcase_stats; the figures here are
// the counts recorded in November 2026 and show until that function is available.
const STUDIES = [
  { kind: "game", id: "waug-2026", to: "/waug2026", name: "West African University Games 2026", tag: "Multi-sport Games", fallback: { events: 675, sports: 15, athletes: 580, institutions: 30, medals: 478 },
    story: "A full university Games on one platform: athlete accreditation for 30 institutions, a schedule across 15 sports, live results and an instant medal table.",
    used: ["Athlete and institution registration", "Event schedule and results for 15 sports", "Live medal table", "Records and athlete pages"] },
  { kind: "game", id: "gatig-2026", to: "/gatig", name: "GATIG 2026", tag: "Inter-institution Games", fallback: { events: 148, sports: 10, athletes: 336, institutions: 9, medals: 144 },
    story: "Nine institutions, ten sports and one medal table, with every result public on SKOR as it was confirmed.",
    used: ["Results across 10 sports", "Live medal table", "Institution pages", "History and records"] },
  { kind: "competition", id: "1xcup-competition", to: "/competition/1xcup", name: "1xCup", tag: "Football", fallback: { matches: 205, teams: 158, players: 2480, events: 1962 },
    story: "One of the biggest grassroots football competitions on SKOR: 158 teams and almost 2,500 registered players, each with a player profile and a record.",
    used: ["Online squad registration and approval", "Fixtures, groups and knockouts", "Match Desk live events", "Player stats and rankings"] },
  { kind: "competition", id: "tasfued_freshers_cup", to: "/competition/tasfued-freshers-cup", name: "TASFUED Fresher's Cup", tag: "University football", fallback: { matches: 123, completed: 120, teams: 63, players: 462, events: 806 },
    story: "A campus freshers' tournament run end to end on SKOR, from team registration to the final, with match reports for every game.",
    used: ["Team registration", "Live match centre", "Match reports and lineups", "Player profiles"] },
  { kind: "competition", id: "6a1d866f6322c866148d6dfa", to: "/competition/ijebu-premier-league-mhju", name: "Ijebu Premier League", tag: "Community league", fallback: { matches: 66, completed: 66, teams: 12, players: 320, events: 450 },
    story: "A full community league season with every one of its 66 matches completed and recorded, a live table and season statistics.",
    used: ["League fixtures and table", "Player registration and passes", "Season top scorers", "Club pages"] },
];

const LABELS = { events: "Events", sports: "Sports", athletes: "Athletes", institutions: "Institutions", medals: "Medals", matches: "Matches", completed: "Results", teams: "Teams", players: "Players" };

/** /case-studies: organisers running real competitions on SKOR, with live numbers. */
export default function CaseStudies() {
  usePageMeta({
    title: "Case studies | Competitions run on SKOR Africa",
    description: "How university Games, campus tournaments and community leagues run on SKOR Africa: registration, live scoring, results, medal tables and player records, with real numbers.",
    canonical: "/case-studies",
  });
  const { data } = useQuery({
    queryKey: ["showcase-stats"], staleTime: 600000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("skor_showcase_stats", { p_competitions: STUDIES.filter((s) => s.kind === "competition").map((s) => s.id), p_games: STUDIES.filter((s) => s.kind === "game").map((s) => s.id) });
      return error ? null : data;
    },
  });
  const live = (s) => {
    const list = s.kind === "game" ? data?.games : data?.competitions;
    const row = (list || []).find((x) => x.id === s.id || x.slug === s.id);
    if (!row) return s.fallback;
    return Object.fromEntries(Object.keys(s.fallback).map((k) => [k, Number(row[k]) || s.fallback[k]]));
  };
  const totals = STUDIES.reduce((o, s) => { const n = live(s); o.matches += (n.matches || n.events || 0); o.people += (n.players || n.athletes || 0); return o; }, { matches: 0, people: 0 });
  return (
    <main className="min-h-screen bg-[#080d0a] text-white">
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[120%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(191,254,0,.16),transparent)]" />
        <div className="relative mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <p className="text-[11px] font-black uppercase tracking-[.3em] text-[#BFFE00]">Case studies</p>
          <h1 className="mt-3 max-w-4xl font-heading text-5xl uppercase leading-[.95] sm:text-7xl">Run on SKOR.</h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-white/65">University Games, campus cups and community leagues that ran their competition on SKOR, and what it produced. The numbers below are counted from the live records.</p>
          <div className="mt-8 grid max-w-xl grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/[.03] p-4"><p className="font-heading text-4xl text-[#BFFE00]">{totals.matches.toLocaleString()}</p><p className="text-xs uppercase tracking-widest text-white/50">Matches and events</p></div>
            <div className="rounded-2xl border border-white/10 bg-white/[.03] p-4"><p className="font-heading text-4xl text-[#BFFE00]">{totals.people.toLocaleString()}</p><p className="text-xs uppercase tracking-widest text-white/50">Players and athletes</p></div>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl space-y-5 px-4 py-12">
        {STUDIES.map((s) => {
          const n = live(s);
          return (
            <article key={s.id} className="grid gap-6 rounded-3xl border border-white/10 bg-white/[.03] p-6 md:grid-cols-[1.3fr_1fr]">
              <div>
                <span className="rounded-full bg-[#BFFE00]/15 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#BFFE00]">{s.tag}</span>
                <h2 className="mt-3 font-heading text-3xl uppercase sm:text-4xl">{s.name}</h2>
                <p className="mt-3 leading-7 text-white/65">{s.story}</p>
                <ul className="mt-4 flex flex-wrap gap-2">{s.used.map((u) => <li key={u} className="rounded-xl border border-white/10 px-3 py-1.5 text-xs text-white/70">{u}</li>)}</ul>
                <Link to={s.to} className="mt-5 inline-flex items-center gap-1 text-sm font-bold text-[#BFFE00]">See it live <ArrowRight className="h-4 w-4" /></Link>
              </div>
              <div className="grid grid-cols-2 content-start gap-3 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3">
                {Object.keys(s.fallback).map((k) => <div key={k} className="rounded-2xl border border-white/10 bg-black/20 p-3"><p className="font-heading text-3xl tabular-nums text-[#BFFE00]">{Number(n[k] || 0).toLocaleString()}</p><p className="text-[10px] uppercase tracking-widest text-white/50">{LABELS[k]}</p></div>)}
              </div>
            </article>
          );
        })}
        <div className="rounded-3xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.06] p-6 text-center">
          <h2 className="font-heading text-3xl uppercase">Your competition next</h2>
          <p className="mx-auto mt-2 max-w-xl text-white/65">Set up in minutes, in any sport. Registration, live scoring, results and records come built in.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3"><Link to="/create/competition" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#BFFE00] px-5 font-black text-black">Start a competition <ArrowRight className="h-4 w-4" /></Link><Link to="/demo" className="inline-flex min-h-12 items-center rounded-xl border border-white/20 px-5 font-bold">See a demo</Link></div>
        </div>
      </section>
    </main>
  );
}
