import React from "react";
import { actionLabel } from "@/lib/pointScoring";

/** Live scoreboard for point-by-point matches: sets/games won, current set or game, server, completed sets. */
export function PointScoreboard({ match, state }) {
  if (!state) return null;
  const tennis = String(state.sport).toLowerCase() === "tennis";
  const cur = state.current || {};
  const unitWord = state.unit_label === "game" ? "Game" : "Set";
  const row = (side, name) => (
    <div className="grid grid-cols-[1fr_auto_auto] items-center gap-3 py-2">
      <span className="flex min-w-0 items-center gap-2 font-semibold">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${state.server === side ? "bg-primary shadow-[0_0_10px] shadow-primary" : "bg-transparent"}`} aria-label={state.server === side ? "Serving" : undefined} />
        <span className="truncate">{name}</span>
      </span>
      <span className="flex gap-0.5 sm:gap-1">
        {(state.units || []).map((u) => <span key={u.unit_number} className={`grid h-7 w-7 place-items-center rounded-md text-xs tabular-nums sm:h-8 sm:w-8 sm:text-sm ${u[`${side}_score`] > u[`${side === "home" ? "away" : "home"}_score`] ? "bg-primary/15 font-black text-primary" : "bg-secondary text-muted-foreground"}`}>{u[`${side}_score`]}</span>)}
        {!state.decided && <span className="grid h-7 min-w-7 place-items-center rounded-md border border-primary/50 px-1 text-xs font-bold tabular-nums sm:h-8 sm:min-w-8 sm:text-sm">{tennis ? cur.games?.[side] ?? 0 : cur[side] ?? 0}</span>}
      </span>
      <span className="w-10 text-right font-heading text-3xl tabular-nums sm:w-14">{tennis && !state.decided ? cur.points?.[side] : state.sets?.[side]}</span>
    </div>
  );
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        <span>{state.decided ? "Final" : tennis ? (cur.match_tiebreak ? "Match tiebreak" : cur.tiebreak ? "Tiebreak" : cur.deuce ? "Deuce" : `Set ${state.unit_number}`) : `${unitWord} ${state.unit_number}`}</span>
        <span>{tennis && !state.decided ? `Sets ${state.sets.home}-${state.sets.away} · points` : `Best of ${state.best_of}`}</span>
      </div>
      <div className="mt-1 divide-y divide-border/60">{row("home", match.home_team_name)}{row("away", match.away_team_name)}</div>
      {state.decided && <p className="mt-2 rounded-xl bg-primary/10 p-2 text-center text-sm font-bold text-primary">{state.winner === "home" ? match.home_team_name : match.away_team_name} win {Math.max(state.sets.home, state.sets.away)}-{Math.min(state.sets.home, state.sets.away)}</p>}
    </div>
  );
}

/** Recent rallies, newest first. */
export function PointFeed({ match, state, limit = 12 }) {
  const items = (state?.recent || []).slice(0, limit);
  if (!items.length) return null;
  return (
    <ol className="min-w-0 space-y-1.5 text-sm">
      {items.map((p) => (
        <li key={p.seq} className="flex items-center justify-between gap-2 rounded-xl bg-secondary/50 px-3 py-2">
          <span className="min-w-0 truncate"><b>{p.won === "home" ? match.home_team_name : match.away_team_name}</b> <span className="text-muted-foreground">· {actionLabel(p.type)}{p.by !== p.won ? ` by ${p.by === "home" ? match.home_team_name : match.away_team_name}` : ""}{p.player ? ` (${p.shirt != null ? `#${p.shirt} ` : ""}${p.player})` : ""}</span></span>
          <span className="shrink-0 text-[11px] text-muted-foreground">{state.unit_label === "game" ? "G" : "S"}{p.unit}</span>
        </li>
      ))}
    </ol>
  );
}

/** Player leaders from the rallies (points won and errors, by action type). */
export function PointPlayerTable({ match, state }) {
  const rows = state?.players || [];
  if (!rows.length) return null;
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-[320px] text-sm">
        <thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted-foreground"><th className="py-2">Player</th><th className="py-2 text-right">Points</th><th className="py-2 text-right">Errors</th><th className="py-2 pl-3">Breakdown</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.player_id} className="border-t border-border/50">
              <td className="py-2"><div className="font-semibold">{r.shirt != null && <span className="mr-1 text-muted-foreground">#{r.shirt}</span>}{r.name || "Player"}</div><div className="text-[11px] text-muted-foreground">{r.side === "home" ? match.home_team_name : match.away_team_name}</div></td>
              <td className="py-2 text-right font-heading text-lg text-primary">{r.won}</td>
              <td className="py-2 text-right tabular-nums">{r.errors}</td>
              <td className="py-2 pl-3 text-xs text-muted-foreground">{Object.entries(r.by_type || {}).map(([k, v]) => `${actionLabel(k)} ${v}`).join(" · ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
