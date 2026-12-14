import React, { useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { ArrowRight, FlaskConical, Printer } from "lucide-react";
import { usePageMeta } from "@/hooks/usePageMeta";
import { DEMO_COMPETITION, DEMO_SPORTS, demoAthletics, demoBasketball, demoTennis, demoTie, demoVolleyball } from "@/data/demoFeeds";
import { buildBox } from "@/lib/basketballBox";
import { buildSetBox } from "@/lib/setSportBox";
import { formatMark, parseMark, rankEntries, attemptMarks } from "@/lib/athleticsResults";
import FibaBoxScore from "@/components/basketball/FibaBoxScore";
import SetSportBoxScore from "@/components/setsport/SetSportBoxScore";
import TieBox from "@/components/ties/TieBox";
import { ShareImageButton } from "@/components/engagement/EngagementBits";

const Banner = () => (
  <div className="flex items-start gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100">
    <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
    <p><b>Sample data.</b> Teams, players and results on this page are made up to show what SKOR produces. Every number comes from the same scoring engine and box-score code that runs live competitions.</p>
  </div>
);

/** /demo: the demo centre. */
export default function DemoCentre() {
  usePageMeta({
    title: "See SKOR in action | Sample box scores and reports for every sport",
    description: "Open a sample FIBA basketball box score, volleyball and tennis match stats, a table tennis team tie and athletics results, produced by the SKOR Africa scoring engines.",
    canonical: "/demo",
    robots: "noindex,follow", // sample data: useful for visitors, not for search results
  });
  return (
    <main className="min-h-screen bg-[#080d0a] text-white">
      <section className="relative overflow-hidden border-b border-white/10">
        <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[120%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(191,254,0,.16),transparent)]" />
        <div className="relative mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <p className="text-[11px] font-black uppercase tracking-[.3em] text-[#BFFE00]">Demo centre</p>
          <h1 className="mt-3 max-w-4xl font-heading text-5xl uppercase leading-[.95] sm:text-7xl">See it in action.</h1>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-white/65">Open a finished game in any sport and see what organisers, players and fans get: the box score, the player stats and the official report. No sign-in needed.</p>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-12">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {DEMO_SPORTS.map((s) => (
            <Link key={s.slug} to={`/demo/${s.slug}`} className="group flex flex-col rounded-3xl border border-white/10 bg-white/[.03] p-5 transition hover:border-[#BFFE00]/50">
              <span className="text-4xl" aria-hidden>{s.icon}</span>
              <h2 className="mt-4 font-heading text-2xl uppercase">{s.name}</h2>
              <p className="mt-1 flex-1 text-sm leading-6 text-white/60">{s.blurb}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-[#BFFE00]">Open the sample <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></span>
            </Link>
          ))}
          <Link to="/match-centre" className="flex flex-col justify-between rounded-3xl border border-dashed border-white/15 p-5">
            <div><span className="text-4xl" aria-hidden>⚽</span><h2 className="mt-4 font-heading text-2xl uppercase">Football</h2><p className="mt-1 text-sm leading-6 text-white/60">Football runs on SKOR every week. See real live matches, lineups, events and match reports in the Match Centre.</p></div>
            <span className="mt-4 text-sm font-bold text-[#BFFE00]">Live and results →</span>
          </Link>
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link to="/create/competition" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#BFFE00] px-5 font-black text-black">Start your competition <ArrowRight className="h-4 w-4" /></Link>
          <Link to="/sports" className="inline-flex min-h-12 items-center rounded-xl border border-white/20 px-5 font-bold">All sport engines</Link>
        </div>
      </section>
    </main>
  );
}

function Scoreboard({ home, away, hs, as, sub }) {
  return (
    <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#0f1a12] to-[#080d0a] p-5 sm:p-7">
      <p className="text-center text-[11px] font-black uppercase tracking-[.25em] text-white/45">{DEMO_COMPETITION} · Final</p>
      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <p className={`text-right font-heading text-2xl uppercase sm:text-4xl ${hs > as ? "" : "text-white/60"}`}>{home}</p>
        <p className="font-heading text-4xl tabular-nums text-[#BFFE00] sm:text-6xl">{hs}<span className="px-2 text-white/30">–</span>{as}</p>
        <p className={`font-heading text-2xl uppercase sm:text-4xl ${as > hs ? "" : "text-white/60"}`}>{away}</p>
      </div>
      {sub && <p className="mt-3 text-center text-sm text-white/55">{sub}</p>}
    </div>
  );
}

const card = (args) => async () => { const { renderPlayerCard } = await import("@/lib/shareCards"); return renderPlayerCard({ competition: DEMO_COMPETITION, verified: false, ...args }); };

function BasketballDemo({ paper }) {
  const feed = useMemo(() => demoBasketball(), []);
  const box = useMemo(() => buildBox(feed), [feed]);
  const all = [...box.teams.home.rows.map((r) => ({ ...r, team: box.teams.home.name })), ...box.teams.away.rows.map((r) => ({ ...r, team: box.teams.away.name }))];
  const top = all.sort((a, b) => b.eff - a.eff)[0];
  return (
    <>
      <Scoreboard home={box.teams.home.name} away={box.teams.away.name} hs={box.score.home} as={box.score.away} sub={box.periods.map((p) => `${p.label} ${p.home}-${p.away}`).join("  ·  ")} />
      {top && <TopPerformer title="Player of the game" name={top.name} team={top.team} line={`${top.pts} PTS · ${top.reb} REB · ${top.ast} AST · ${top.eff} EFF`}
        render={card({ name: top.name, team: top.team, number: top.shirt, position: "Basketball", rating: top.eff, ratingLabel: "EFFICIENCY", stats: [{ label: "PTS", value: top.pts }, { label: "REB", value: top.reb }, { label: "AST", value: top.ast }, { label: "FG", value: `${top.fgm}/${top.fga}` }] })} />}
      <div className={paper ? "rounded-2xl bg-white p-4" : "rounded-2xl border border-border bg-card p-3"}><FibaBoxScore box={box} paper={paper} /></div>
    </>
  );
}

function SetDemo({ make, paper, sport }) {
  const feed = useMemo(() => make(), [make]);
  const box = useMemo(() => buildSetBox(feed), [feed]);
  const vb = box.kind === "volleyball";
  const sets = box.sets.map((s) => `${s.home}-${s.away}${s.tb ? ` (${Math.min(s.tb.home, s.tb.away)})` : ""}`).join("  ·  ");
  let top = null;
  if (vb) {
    const all = ["home", "away"].flatMap((s) => box.teams[s].rows.map((r) => ({ ...r, team: box.teams[s].name })));
    top = all.sort((a, b) => b.points - a.points)[0];
  }
  const w = box.setsWon.home > box.setsWon.away ? "home" : "away";
  return (
    <>
      <Scoreboard home={box.teams.home.name} away={box.teams.away.name} hs={box.setsWon.home} as={box.setsWon.away} sub={sets} />
      {vb && top && <TopPerformer title="Top scorer" name={top.name} team={top.team} line={`${top.points} PTS · ${top.kills} kills · ${top.blocks} blocks · ${top.aces} aces`}
        render={card({ name: top.name, team: top.team, number: top.shirt, position: "Volleyball", rating: top.points, ratingLabel: "POINTS", stats: [{ label: "KILLS", value: top.kills }, { label: "BLK", value: top.blocks }, { label: "ACES", value: top.aces }, { label: "ATT %", value: top.attPct }] })} />}
      {!vb && box.tennis && <TopPerformer title="Winner" name={box.teams[w].name} team={sport} line={`${box.tennis[w].aces} aces · ${box.tennis[w].firstWon}% first-serve points won · break points ${box.tennis[w].bp}`}
        render={card({ name: box.teams[w].name, team: "Tennis", position: "Singles", rating: `${box.setsWon[w]}-${box.setsWon[w === "home" ? "away" : "home"]}`, ratingLabel: "MATCH WIN", stats: [{ label: "ACES", value: box.tennis[w].aces }, { label: "1ST WON", value: `${box.tennis[w].firstWon}%` }, { label: "BP", value: box.tennis[w].bp }, { label: "WINNERS", value: box.tennis[w].winners }] })} />}
      <div className={paper ? "rounded-2xl bg-white p-4" : "rounded-2xl border border-border bg-card p-3"}><SetSportBoxScore box={box} paper={paper} /></div>
    </>
  );
}

function TieDemo({ paper }) {
  const feed = useMemo(() => demoTie(), []);
  return (
    <>
      <Scoreboard home={feed.match.home_team_name} away={feed.match.away_team_name} hs={feed.match.home_score} as={feed.match.away_score} sub="Team tie · first to 3 rubbers · singles and doubles" />
      <div className={paper ? "rounded-2xl bg-white p-4" : "rounded-2xl border border-border bg-card p-3"}><TieBox feed={feed} paper={paper} /></div>
    </>
  );
}

function AthleticsDemo() {
  const meet = useMemo(() => demoAthletics(), []);
  return (
    <>
      <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#0f1a12] to-[#080d0a] p-5 text-center sm:p-7"><p className="text-[11px] font-black uppercase tracking-[.25em] text-white/45">Results</p><p className="mt-2 font-heading text-3xl uppercase sm:text-5xl">{meet.meet.name}</p><p className="mt-2 text-sm text-white/55">{meet.meet.venue} · {meet.meet.date}</p></div>
      {meet.events.map((ev) => {
        const rows = ev.rows.map((r) => {
          const marks = ev.type === "time" ? [] : attemptMarks(r.attempts, ev.type);
          return { ...r, markValue: ev.type === "time" ? parseMark(r.mark, "time") : marks[0] ?? null };
        });
        const pos = rankEntries(rows.map((r) => ({ key: r.key, mark: r.markValue, special_code: r.special_code, attempts: r.attempts })), ev.type);
        const rec = parseMark(ev.record.mark, ev.type);
        const sorted = [...rows].sort((a, b) => (pos.get(a.key) ?? 99) - (pos.get(b.key) ?? 99));
        return (
          <section key={ev.id} className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-end justify-between gap-2"><h3 className="font-heading text-2xl">{ev.name}</h3><p className="text-xs text-muted-foreground">{ev.wind ? `Wind ${ev.wind} · ` : ""}Meet record {ev.record.mark} ({ev.record.holder})</p></div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-widest text-muted-foreground"><th className="p-2">Pos</th>{ev.type === "time" && <th className="p-2">Lane</th>}<th className="p-2">Athlete</th><th className="p-2">Team</th>{ev.type === "time" ? <th className="p-2 text-right">Reaction</th> : <th className="p-2">Attempts</th>}<th className="p-2 text-right">Mark</th></tr></thead>
                <tbody>
                  {sorted.map((r) => {
                    const p = pos.get(r.key); const isRec = r.markValue != null && (ev.type === "time" ? r.markValue < rec : r.markValue > rec);
                    return (
                      <tr key={r.key} className="border-t border-border/50">
                        <td className="p-2 font-bold">{p ?? "–"}</td>{ev.type === "time" && <td className="p-2 text-muted-foreground">{r.lane}</td>}
                        <td className="p-2 font-bold">{r.name}</td><td className="p-2 text-muted-foreground">{r.team}</td>
                        {ev.type === "time" ? <td className="p-2 text-right tabular-nums text-muted-foreground">{r.reaction ?? ""}</td> : <td className="p-2 tabular-nums text-muted-foreground">{r.attempts.filter(Boolean).join("  ")}</td>}
                        <td className="p-2 text-right font-heading text-lg tabular-nums">{r.special_code || formatMark(r.markValue, ev.type)}{isRec && <span className="ml-2 rounded bg-[#BFFE00] px-1.5 py-0.5 text-[10px] font-black text-black">MR</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">{ev.type === "time" ? "Ranked by time. DQ = disqualified." : "Ranked by best mark; ties broken on the next best attempt (countback). x = foul, NM = no mark."}</p>
          </section>
        );
      })}
    </>
  );
}

function TopPerformer({ title, name, team, line, render }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#BFFE00]/25 bg-[#BFFE00]/[.06] p-4">
      <div><p className="text-[11px] font-black uppercase tracking-widest text-[#BFFE00]">{title}</p><p className="font-heading text-2xl uppercase">{name}</p><p className="text-sm text-white/60">{team} · {line}</p></div>
      <ShareImageButton render={render} title={`${name} · ${DEMO_COMPETITION}`} filename={`skor-demo-${name.toLowerCase().replace(/\s+/g, "-")}.png`} label="Share card" />
    </div>
  );
}

/** /demo/:sport: one sample game. */
export function DemoSportPage() {
  const { sport } = useParams();
  const s = DEMO_SPORTS.find((x) => x.slug === sport);
  const [paper, setPaper] = useState(false);
  usePageMeta(s ? { title: `${s.name} sample box score | SKOR Africa demo`, description: s.blurb, canonical: `/demo/${s.slug}`, robots: "noindex,follow" } : { robots: "noindex,follow" });
  if (!s) return <Navigate to="/demo" replace />;
  return (
    <main className="min-h-screen bg-[#080d0a] text-white">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-8">
        <nav className="text-xs text-white/50"><Link to="/demo" className="hover:text-white">Demo centre</Link> / <span className="text-white/80">{s.name}</span></nav>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="font-heading text-4xl uppercase sm:text-5xl">{s.icon} {s.name}</h1><p className="mt-1 max-w-2xl text-sm text-white/60">{s.blurb}</p></div>
          {s.slug !== "athletics" && <button type="button" onClick={() => setPaper((v) => !v)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/20 px-3 text-sm font-bold"><Printer className="h-4 w-4" />{paper ? "Screen view" : "Official report view"}</button>}
        </div>
        <Banner />
        {s.slug === "basketball" && <BasketballDemo paper={paper} />}
        {s.slug === "volleyball" && <SetDemo make={demoVolleyball} paper={paper} sport="Volleyball" />}
        {s.slug === "tennis" && <SetDemo make={demoTennis} paper={paper} sport="Tennis" />}
        {s.slug === "table-tennis" && <TieDemo paper={paper} />}
        {s.slug === "athletics" && <AthleticsDemo />}
        <div className="flex flex-wrap gap-3 border-t border-white/10 pt-6">
          <Link to={`/sports/${s.engine}`} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#BFFE00] px-5 font-black text-black">About the {s.name.toLowerCase()} engine <ArrowRight className="h-4 w-4" /></Link>
          <Link to="/demo" className="inline-flex min-h-12 items-center rounded-xl border border-white/20 px-5 font-bold">Other sports</Link>
        </div>
      </div>
    </main>
  );
}
