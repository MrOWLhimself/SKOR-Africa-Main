import React from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import TeamCrest from "@/components/team/TeamCrest";
import { ShareImageButton } from "@/components/engagement/EngagementBits";

// Broadcast-style scoreboard for set sports, tennis and basketball. Designed to look finished in a screenshot:
// competition + status bar, crests, serve indicator, big score, current set/quarter, set strip, skor.africa mark.

export const SIDE = { home: { text: "text-[#BFFE00]", bg: "bg-[#BFFE00]", ring: "ring-[#BFFE00]/60", soft: "bg-[#BFFE00]/12" }, away: { text: "text-sky-300", bg: "bg-sky-400", ring: "ring-sky-300/60", soft: "bg-sky-400/12" } };
const periodName = (type, n) => (type === "period" ? "Game" : type === "overtime" && n === 2 ? "OT" : type === "quarter" || type === "overtime" ? (n <= 4 ? `Q${n}` : n === 5 ? "OT" : `OT${n - 4}`) : `${type === "game" ? "G" : "S"}${n}`);

/** Builds the display model from a point-by-point state (skor_point_state). */
export function modelFromPoints(state) {
  if (!state) return null;
  const tennis = String(state.sport).toLowerCase() === "tennis";
  const cur = state.current || {};
  const units = (state.units || []).map((u) => ({ label: periodName(u.unit_type || state.unit_label, u.unit_number), home: u.home_score, away: u.away_score, done: true, tb: u.tiebreak }));
  if (!state.decided && state.points > 0) units.push({ label: periodName(state.unit_label, state.unit_number), home: tennis ? cur.games?.home ?? 0 : cur.home ?? 0, away: tennis ? cur.games?.away ?? 0 : cur.away ?? 0, done: false });
  return {
    sport: state.sport, live: !state.decided, final: !!state.decided, mainLabel: tennis ? "Sets" : `${state.unit_label === "game" ? "Games" : "Sets"} won`,
    main: { home: state.sets?.home ?? 0, away: state.sets?.away ?? 0 }, server: state.server, units,
    current: state.decided ? null : {
      label: tennis ? (cur.match_tiebreak ? "Match tiebreak" : cur.tiebreak ? "Tiebreak" : cur.deuce ? "Deuce" : `Set ${state.unit_number} · game`) : `${state.unit_label === "game" ? "Game" : "Set"} ${state.unit_number}`,
      home: tennis ? cur.points?.home : cur.home ?? 0, away: tennis ? cur.points?.away : cur.away ?? 0,
    },
    winner: state.winner, footer: `Best of ${state.best_of}`,
  };
}

/** Builds the display model from the basketball live state (skor_bb_state). */
export function modelFromBasketball(st, match) {
  if (!st) return null;
  const final = String(st.status || match?.status || "").toLowerCase() === "completed";
  const units = (st.units || []).map((u) => ({ label: periodName(u.unit_type || "quarter", u.unit_number), home: u.home_score, away: u.away_score, done: u.status !== "in_progress" }));
  const q = st.quarter || 1;
  return {
    sport: "Basketball", live: !final, final, mainLabel: "Points", main: { home: st.home ?? 0, away: st.away ?? 0 }, server: null, units,
    current: final ? null : { label: `${periodName("quarter", q)} in play`, home: units.find((u) => u.label === periodName("quarter", q))?.home ?? 0, away: units.find((u) => u.label === periodName("quarter", q))?.away ?? 0 },
    winner: final ? ((st.home ?? 0) > (st.away ?? 0) ? "home" : "away") : null, footer: final ? "Full time" : "Live",
  };
}

export function useCompetitionName(match) {
  const { data } = useQuery({
    queryKey: ["sb-tournament-name", match?.tournament_id], enabled: !!match?.tournament_id, staleTime: 3600000,
    queryFn: async () => { const { data: t } = await supabase.from("tournaments").select("name").eq("id", match.tournament_id).maybeSingle(); return t?.name || ""; },
  });
  return data || match?.tournament_name || "";
}

function TeamBlock({ match, side, model }) {
  const name = side === "home" ? match.home_team_name : match.away_team_name;
  const id = side === "home" ? match.home_team_id : match.away_team_id;
  const serving = model.server === side;
  const won = model.final && model.winner === side;
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      <span className={`relative rounded-2xl p-1 ring-2 ${serving || won ? SIDE[side].ring : "ring-white/10"}`}>
        <TeamCrest id={id} name={name} size={64} rounded="rounded-xl" />
        {serving && <span className={`absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full ${SIDE[side].bg} text-[11px] shadow-lg`} aria-label="Serving">●</span>}
      </span>
      <p className="line-clamp-2 min-h-[2.5rem] text-[15px] font-black leading-tight text-white">{name}</p>
      {serving ? <span className={`rounded-full ${SIDE[side].soft} px-2 py-0.5 text-[10px] font-black uppercase tracking-widest ${SIDE[side].text}`}>Serving</span>
        : won ? <span className="rounded-full bg-[#BFFE00] px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-black">Winner</span>
        : <span className="h-[18px]" />}
    </div>
  );
}

export default function PremiumScoreboard({ match, model, competition, className = "" }) {
  const comp = useCompetitionName(match);
  if (!model) return null;
  const name = competition || comp;
  return (
    <div className={`relative overflow-hidden rounded-[28px] border border-[#BFFE00]/20 bg-[linear-gradient(180deg,#0B120D_0%,#060907_55%,#030504_100%)] p-4 text-white shadow-[0_20px_60px_-20px_rgba(0,0,0,.8)] sm:p-6 ${className}`}>
      <div className="pointer-events-none absolute -top-32 left-1/2 h-72 w-[130%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(191,254,0,.14),transparent)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_92%_100%,rgba(56,189,248,.08),transparent_55%),radial-gradient(ellipse_at_50%_45%,transparent_40%,rgba(0,0,0,.45))]" />

      <div className="relative flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[.22em] text-[#BFFE00]">{model.sport}</p>
          <p className="truncate text-sm font-bold text-white/80">{name || "SKOR Africa"}</p>
        </div>
        {model.live
          ? <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-red-500/15 px-3 py-1 text-[11px] font-black uppercase tracking-widest text-red-300"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" /></span>Live</span>
          : <span className="shrink-0 rounded-full bg-[#BFFE00] px-3 py-1 text-[11px] font-black uppercase tracking-widest text-black">Final</span>}
      </div>

      <div className="relative mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 sm:gap-4">
        <TeamBlock match={match} side="home" model={model} />
        <div className="flex flex-col items-center pt-2">
          <div className={`flex items-center gap-1.5 font-heading leading-none tabular-nums ${Math.max(Number(model.main.home) || 0, Number(model.main.away) || 0) >= 100 ? "text-[40px] sm:text-[60px]" : Math.max(Number(model.main.home) || 0, Number(model.main.away) || 0) >= 10 ? "text-[48px] sm:text-[72px]" : "text-[64px] sm:text-[80px]"}`}>
            <span className={model.final && model.winner === "away" ? "text-white/45" : "text-white"}>{model.main.home}</span>
            <span className="text-3xl text-white/25 sm:text-4xl">:</span>
            <span className={model.final && model.winner === "home" ? "text-white/45" : "text-white"}>{model.main.away}</span>
          </div>
          <span className="mt-1 text-[10px] font-black uppercase tracking-[.2em] text-white/45">{model.mainLabel}</span>
        </div>
        <TeamBlock match={match} side="away" model={model} />
      </div>

      {model.current && (
        <div className="relative mx-auto mt-4 flex w-fit items-center gap-3 rounded-2xl border border-white/10 bg-white/[.05] px-4 py-2 backdrop-blur">
          <span className={`font-heading text-3xl tabular-nums ${SIDE.home.text}`}>{model.current.home}</span>
          <span className="text-[10px] font-black uppercase tracking-[.18em] text-white/55">{model.current.label}</span>
          <span className={`font-heading text-3xl tabular-nums ${SIDE.away.text}`}>{model.current.away}</span>
        </div>
      )}

      {model.units.length > 0 && (
        <div className="relative mt-5 overflow-x-auto">
          <table className="w-full min-w-[280px] border-separate border-spacing-x-1 border-spacing-y-1 text-center tabular-nums">
            <thead><tr className="text-[10px] font-black uppercase tracking-widest text-white/40"><th className="text-left font-black">&nbsp;</th>{model.units.map((u, i) => <th key={i}>{u.label}</th>)}</tr></thead>
            <tbody>
              {["home", "away"].map((side) => (
                <tr key={side}>
                  <td className="max-w-[90px] truncate pr-1 text-left text-xs font-bold text-white/70">{(side === "home" ? match.home_team_name : match.away_team_name)}</td>
                  {model.units.map((u, i) => {
                    const mine = Number(u[side]), theirs = Number(u[side === "home" ? "away" : "home"]);
                    const lead = u.done && mine > theirs;
                    return <td key={i} className={`h-9 min-w-9 rounded-lg text-sm font-bold ${!u.done ? "border border-white/30 bg-white/10 text-white" : lead ? `${SIDE[side].soft} ${SIDE[side].text}` : "bg-white/[.04] text-white/55"}`}>{u[side]}{u.tb && mine < theirs && <sup className="ml-0.5 text-[9px] opacity-70">{u.tb[side]}</sup>}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="relative mt-4 flex items-center justify-between text-[10px] font-bold uppercase tracking-[.18em] text-white/35">
        <span>{model.footer}</span>
        <span className="font-black tracking-[.12em] text-white/60">skor<span className="text-[#BFFE00]">.</span>africa</span>
      </div>
    </div>
  );
}

/** Saves / shares the scoreboard as a 1080x1350 image (WhatsApp Status, Instagram, X). */
export function ScoreboardShareButton({ match, model, leaders = [], className = "" }) {
  const comp = useCompetitionName(match);
  if (!model) return null;
  const render = async () => {
    const [{ renderSportScoreboardCard }, { loadTeamLogo }] = await Promise.all([import("@/lib/shareCards"), import("@/components/team/TeamCrest")]);
    const [h, a] = await Promise.all([loadTeamLogo(match.home_team_id), loadTeamLogo(match.away_team_id)]);
    return renderSportScoreboardCard({ competition: comp, home: match.home_team_name, away: match.away_team_name, homeLogo: h?.logo, awayLogo: a?.logo, model, leaders, info: [match.venue, match.match_date].filter(Boolean).join(" · ") || model.footer });
  };
  return <ShareImageButton render={render} title={`${match.home_team_name} ${model.main.home}-${model.main.away} ${match.away_team_name}`} url={typeof window !== "undefined" ? window.location.href : undefined}
    filename={`skor-${String(match.home_team_name || "home").replace(/\W+/g, "-")}-v-${String(match.away_team_name || "away").replace(/\W+/g, "-")}.png`} label="Share scoreboard" className={className} />;
}
