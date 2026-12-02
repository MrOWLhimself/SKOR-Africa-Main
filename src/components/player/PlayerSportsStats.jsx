import React from "react";
import { Link } from "react-router-dom";
import { SPORT_ENGINES } from "@/data/sportEngines";

const eng = (sport) => SPORT_ENGINES.find((e) => e.dbSports.includes(String(sport || "").toLowerCase()));
const Stat = ({ v, l }) => <div className="rounded-xl bg-white/[.04] p-3 text-center"><p className="font-heading text-2xl text-white">{v ?? "–"}</p><p className="text-[10px] font-bold uppercase tracking-widest text-white/45">{l}</p></div>;
function Card({ sport, title, children }) {
  const e = eng(sport);
  return (
    <div className="rounded-3xl border border-white/10 bg-[#0D1310] p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><p className="font-heading text-xl uppercase">{e?.icon} {title || e?.name}</p>{e && <Link to={`/sports/${e.slug}`} className="text-[11px] font-bold text-[#BFFE00]">About {e.name}</Link>}</div>
      {children}
    </div>
  );
}

/** Player stats outside football (skor_player_sport_stats). Renders nothing when there are none. */
export const hasSportStats = (d) => !!d && ["basketball", "volleyball", "racket", "team_ties", "athletics"].some((k) => d[k]);

export default function PlayerSportsStats({ data }) {
  if (!hasSportStats(data)) return null;
  const b = data.basketball, v = data.volleyball, a = data.athletics;
  return (
    <div className="space-y-3">
      {b && <Card sport="basketball"><div className="grid grid-cols-3 gap-2 sm:grid-cols-6"><Stat v={b.games} l="Games" /><Stat v={b.ppg} l="PPG" /><Stat v={b.rpg} l="RPG" /><Stat v={b.apg} l="APG" /><Stat v={b.fg_pct != null ? `${b.fg_pct}%` : "–"} l="FG%" /><Stat v={b.three_pct != null ? `${b.three_pct}%` : "–"} l="3P%" /></div><p className="mt-2 text-xs text-white/45">{b.points} points · {b.steals ?? 0} steals · {b.blocks ?? 0} blocks · best game {b.best_points ?? 0} points</p></Card>}
      {v && <Card sport="volleyball"><div className="grid grid-cols-3 gap-2 sm:grid-cols-6"><Stat v={v.matches} l="Matches" /><Stat v={v.points} l="Points" /><Stat v={v.kills} l="Kills" /><Stat v={v.blocks} l="Blocks" /><Stat v={v.aces} l="Aces" /><Stat v={v.digs} l="Digs" /></div><p className="mt-2 text-xs text-white/45">{v.points_per_match} points per match · {v.assists ?? 0} set assists</p></Card>}
      {(data.racket || []).map((r) => <Card key={r.sport} sport={r.sport}><div className="grid grid-cols-4 gap-2"><Stat v={r.matches} l="Matches" /><Stat v={r.wins} l="Won" /><Stat v={r.losses} l="Lost" /><Stat v={`${r.sets_won ?? 0}-${r.sets_lost ?? 0}`} l="Sets" /></div></Card>)}
      {data.team_ties && <Card sport="table tennis" title="Team ties"><div className="grid grid-cols-3 gap-2"><Stat v={data.team_ties.rubbers} l="Rubbers" /><Stat v={data.team_ties.won} l="Won" /><Stat v={data.team_ties.lost} l="Lost" /></div></Card>}
      {a && <Card sport="athletics"><div className="grid grid-cols-4 gap-2"><Stat v={a.events} l="Events" /><Stat v={a.medals?.gold} l="Gold" /><Stat v={a.medals?.silver} l="Silver" /><Stat v={a.medals?.bronze} l="Bronze" /></div>{(a.bests || []).length > 0 && <div className="mt-3 grid gap-1.5 sm:grid-cols-2">{a.bests.map((x) => <p key={x.discipline} className="flex justify-between rounded-lg bg-white/[.03] px-3 py-2 text-sm"><span>{x.discipline}</span><b className="text-[#BFFE00]">{x.result_display}</b></p>)}</div>}</Card>}
    </div>
  );
}
