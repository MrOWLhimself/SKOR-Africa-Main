import React from "react";

const LIME = "#BFFE00";
const pid = (p) => p?.tournament_player_id || p?.player_id || p?.id || null;
const sentOff = (p) => !!p?.sent_off_minute || /sent|red/i.test(String(p?.state || ""));

/**
 * "Assisted by" step for an open-play goal. One tap saves the goal:
 * "No assist" (status none), a teammate (status set) or "Skip" (status skipped, shows in Assists to check).
 * Teammates on the pitch come first; the scorer and sent-off players are left out.
 */
export default function AssistStep({ players, scorer, teamId, title = "Assisted by", subtitle, busy, onChoose, onCancel, cancelLabel = "Back" }) {
  const scorerId = pid(scorer);
  const mates = (players || [])
    .filter((p) => p.team_id === teamId && pid(p) !== scorerId && !sentOff(p))
    .sort((a, b) => Number(!!b.onPitch) - Number(!!a.onPitch) || Number(!!b.inEvents) - Number(!!a.inEvents) || (a.jersey_number ?? 99) - (b.jersey_number ?? 99));
  return (
    <div>
      <p className="text-[10px] font-black tracking-[.2em]" style={{ color: LIME }}>GOAL · {String(scorer?.display_name || "").toUpperCase()}</p>
      <h3 className="mt-1 text-2xl font-black">{title}</h3>
      {subtitle && <p className="mt-1 text-xs text-white/50">{subtitle}</p>}
      <button type="button" disabled={busy} onClick={() => onChoose(null, "none")} className="mt-3 min-h-14 w-full rounded-2xl text-lg font-black text-black disabled:opacity-50" style={{ background: LIME }}>No assist</button>
      <div className="mt-3 grid max-h-[42vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
        {mates.map((p) => (
          <button key={pid(p)} type="button" disabled={busy} onClick={() => onChoose(p, "set")} className={`flex min-h-12 items-center gap-2 rounded-xl border px-2 text-left disabled:opacity-50 ${p.onPitch ? "border-white/20 bg-white/[.04]" : "border-white/8 text-white/55"}`}>
            <span className="w-7 shrink-0 text-center font-mono font-black">{p.jersey_number ?? "–"}</span>
            <span className="min-w-0 truncate text-sm font-bold">{p.display_name}</span>
          </button>
        ))}
      </div>
      {!mates.length && <p className="mt-2 text-sm text-white/50">No teammates listed for this team.</p>}
      <div className="mt-4 flex items-center justify-between gap-3">
        <button type="button" onClick={onCancel} className="min-h-11 rounded-xl border border-white/15 px-4 text-sm font-bold">{cancelLabel}</button>
        <button type="button" disabled={busy} onClick={() => onChoose(null, "skipped")} className="min-h-11 px-2 text-sm font-bold text-white/60 underline underline-offset-4 disabled:opacity-50">Skip</button>
      </div>
    </div>
  );
}
