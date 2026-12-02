import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { supabase } from "@/lib/supabase";

// Match analysis from the SKOR Match Analysis Sheet (or the live analyst console).
// Shown separately from the official record: it never changes goals, cards, tables or ratings.

export const ANALYSIS_ROWS = [
  ["shots", "Shots"], ["shots_on_target", "Shots on target"], ["chances_created", "Chances created"], ["passes_completed", "Passes completed"],
  ["dribbles", "Successful dribbles"], ["crosses", "Crosses"], ["duels_won", "Duels won"], ["tackles_won", "Tackles won"],
  ["interceptions", "Interceptions"], ["clearances", "Clearances"], ["blocks", "Blocks"], ["recoveries", "Recoveries"], ["pressures", "Pressures"], ["fouls_won", "Fouls won"], ["errors", "Errors"],
];
const PLAYER_COLS = [["tackles_won", "Tkl"], ["interceptions", "Int"], ["clearances", "Clr"], ["duels_won", "Duels"], ["chances_created", "Chances"], ["dribbles", "Drb"], ["shots", "Shots"], ["passes_completed", "Pass"]];
const num = (v) => Number(v || 0);

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

export function MatchAnalysisPanel({ match }) {
  const [showAll, setShowAll] = useState(false);
  const { data } = useQuery({ queryKey: ["match-analysis-public", match?.id], enabled: !!match?.id, staleTime: 60000, queryFn: () => rpc("skor_match_analysis_public", { p_match_id: match.id }) });
  if (!data?.has_analysis) return null;
  const totals = Object.fromEntries((data.teams || []).map((t) => [t.team_id, t.totals || {}]));
  const home = totals[match.home_team_id] || {}, away = totals[match.away_team_id] || {};
  const rows = ANALYSIS_ROWS.filter(([k]) => num(home[k]) + num(away[k]) > 0);
  const teamName = (id) => (id === match.home_team_id ? match.home_team_name : id === match.away_team_id ? match.away_team_name : "");
  const players = data.players || [];
  return (
    <section className="rounded-3xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-xs uppercase tracking-widest text-primary"><ClipboardList className="h-4 w-4" />Match analysis</p>
          <h2 className="mt-1 font-heading text-2xl">Detailed match analysis</h2>
          <p className="text-sm text-muted-foreground">{data.from_paper_sheet ? "Recorded by the organiser on the SKOR Match Analysis Sheet." : "Recorded by the match analyst."} Shown alongside the official record; it does not change goals, cards or the table.</p>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-[1fr_auto_1fr] gap-x-3 text-xs font-bold uppercase tracking-wider text-muted-foreground"><span className="truncate">{match.home_team_name}</span><span /><span className="truncate text-right">{match.away_team_name}</span></div>
      <div className="mt-2 space-y-2.5">
        {rows.map(([k, label]) => {
          const h = num(home[k]), a = num(away[k]), total = h + a || 1;
          return (
            <div key={k}>
              <div className="grid grid-cols-[48px_1fr_48px] items-center text-sm"><b className="tabular-nums">{h}</b><span className="text-center text-muted-foreground">{label}</span><b className="text-right tabular-nums">{a}</b></div>
              <div className="mt-1 flex h-1.5 gap-1 overflow-hidden rounded-full"><span className="rounded-full bg-primary" style={{ width: `${(h / total) * 100}%` }} /><span className="rounded-full bg-sky-400" style={{ width: `${(a / total) * 100}%` }} /></div>
            </div>
          );
        })}
      </div>
      {players.length > 0 && (
        <div className="mt-6">
          <h3 className="text-xs uppercase tracking-widest text-muted-foreground">Player contributions</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="py-2 pr-2">Player</th>{PLAYER_COLS.map(([k, l]) => <th key={k} className="px-1 py-2 text-right">{l}</th>)}<th className="py-2 pl-2 text-right" title="Analysis score">Score</th></tr></thead>
              <tbody>
                {players.slice(0, showAll ? players.length : 10).map((p) => (
                  <tr key={p.tournament_player_id} className="border-t border-border/50">
                    <td className="py-2 pr-2"><div className="font-semibold">{p.shirt != null && <span className="mr-1.5 text-muted-foreground">#{p.shirt}</span>}{p.name || "Player"}</div><div className="text-[11px] text-muted-foreground">{teamName(p.team_id)}</div></td>
                    {PLAYER_COLS.map(([k]) => <td key={k} className="px-1 py-2 text-right tabular-nums">{num(p.stats?.[k]) || <span className="text-muted-foreground/40">0</span>}</td>)}
                    <td className="py-2 pl-2 text-right font-heading text-lg text-primary">{Number(p.score || 0).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {players.length > 10 && <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-2 text-xs font-bold text-primary hover:underline">{showAll ? "Show top 10" : `Show all ${players.length} players`}</button>}
          <p className="mt-2 text-[11px] text-muted-foreground">Tkl tackles won · Int interceptions · Clr clearances · Drb dribbles · Score weighs every recorded action (defending, creating, attacking) minus errors.</p>
        </div>
      )}
    </section>
  );
}

export function PlayerAnalysisCard({ profileId, className = "" }) {
  const { data } = useQuery({ queryKey: ["player-analysis-profile", profileId], enabled: !!profileId, staleTime: 120000, queryFn: () => rpc("skor_player_analysis_profile", { p_profile_id: profileId }) });
  if (!data || !num(data.matches)) return null;
  const s = data.stats || {};
  const items = ANALYSIS_ROWS.filter(([k]) => num(s[k]) > 0);
  return (
    <section className={className}>
      <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]"><ClipboardList className="h-3.5 w-3.5" />Match analysis</p>
      <p className="mt-1 text-xs text-white/50">From {num(data.matches)} analysed match{num(data.matches) === 1 ? "" : "es"} (SKOR Match Analysis Sheet). Separate from the official record.</p>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center sm:grid-cols-4">
        {items.map(([k, label]) => <div key={k} className="rounded-2xl bg-white/[.04] p-2.5"><div className="text-xl font-black">{num(s[k])}</div><div className="text-[10px] leading-tight text-white/55">{label}</div></div>)}
      </div>
      <p className="mt-3 text-[11px] text-white/45">Analysis score {Number(data.score || 0).toFixed(1)} · {(num(data.score) / Math.max(1, num(data.matches))).toFixed(1)} per analysed match</p>
    </section>
  );
}
