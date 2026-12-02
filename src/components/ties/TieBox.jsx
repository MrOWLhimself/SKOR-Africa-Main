import React from "react";
import { setsWon, tiePlayerRecords } from "@/lib/teamTies";

/** Rubbers with players and set scores, tie score and player records. `paper` = black on white (report). */
export default function TieBox({ feed, paper = false }) {
  if (!feed?.tie) return null;
  const m = feed.match;
  const names = new Map((feed.players || []).map((p) => [p.id, p.name]));
  const who = (ids) => (ids || []).map((id) => names.get(id) || "Player").join(" / ") || "–";
  const b = paper ? "border border-black" : "border-b border-border/40";
  const td = `px-2 py-1.5 align-top ${b}`;
  const recs = tiePlayerRecords(feed);
  return (
    <div className={`space-y-4 ${paper ? "text-black" : "text-foreground"}`}>
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-[12px]">
          <thead><tr className="font-black"><th className={`${td} text-left`}>Rubber</th><th className={`${td} text-left`}>{m.home_team_name}</th><th className={`${td} text-left`}>{m.away_team_name}</th><th className={`${td} text-center`}>Sets</th><th className={`${td} text-left`}>Scores</th><th className={`${td} text-center`}>Result</th></tr></thead>
          <tbody>
            {feed.rubbers.map((r) => {
              const sw = setsWon(r.sets);
              return (
                <tr key={r.rubber_no}>
                  <td className={td}><b>{r.label}</b><span className={`block text-[10px] ${paper ? "text-black/60" : "text-muted-foreground"}`}>best of {r.best_of}</span></td>
                  <td className={`${td} ${r.winner_side === "home" ? "font-black" : ""}`}>{who(r.home_players)}</td>
                  <td className={`${td} ${r.winner_side === "away" ? "font-black" : ""}`}>{who(r.away_players)}</td>
                  <td className={`${td} text-center tabular-nums`}>{r.status === "walkover" ? "W/O" : `${sw.home}-${sw.away}`}</td>
                  <td className={`${td} tabular-nums`}>{(r.sets || []).map((s) => `${s.home}-${s.away}`).join(", ") || (r.status === "not_played" ? "Not played" : "")}</td>
                  <td className={`${td} text-center text-[11px] font-bold uppercase`}>{r.status === "completed" || r.status === "walkover" ? (r.winner_side === "home" ? m.home_team_name : m.away_team_name) : r.status === "live" ? "In play" : r.status === "not_played" ? "–" : "Scheduled"}</td>
                </tr>
              );
            })}
            <tr className="font-black"><td className={td}>Tie</td><td className={td} colSpan={2}>{m.home_team_name} {m.home_score ?? 0} – {m.away_score ?? 0} {m.away_team_name}</td><td className={td} colSpan={3}>First to {feed.tie.rubbers_to_win} rubbers{feed.tie.play_all ? " · all rubbers played" : ""}</td></tr>
          </tbody>
        </table>
      </div>
      {recs.length > 0 && (
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-[12px]">
            <thead><tr className="font-black"><th className={`${td} text-left`}>Player</th><th className={`${td} text-left`}>Team</th><th className={`${td} text-center`}>Played</th><th className={`${td} text-center`}>Won</th><th className={`${td} text-center`}>Lost</th><th className={`${td} text-center`}>Sets</th><th className={`${td} text-center`}>Points</th></tr></thead>
            <tbody>{recs.map((x) => <tr key={x.id}><td className={td}>{x.name}</td><td className={td}>{x.side === "home" ? m.home_team_name : m.away_team_name}</td><td className={`${td} text-center`}>{x.played}</td><td className={`${td} text-center font-bold`}>{x.won}</td><td className={`${td} text-center`}>{x.lost}</td><td className={`${td} text-center`}>{x.setsW}-{x.setsL}</td><td className={`${td} text-center`}>{x.ptsW}-{x.ptsL}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
