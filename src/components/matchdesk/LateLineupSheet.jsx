import React, { useEffect, useMemo, useState } from "react";
import { Loader2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";

const LIME = "#BFFE00";

/** Registered squad for one team, with the players already seen in this match's events ticked in advance. */
async function loadSquad(match, teamId) {
  const [{ data: squad }, { data: ev }] = await Promise.all([
    supabase.from("tournament_players").select("id,display_name,jersey_number,position,status").eq("team_id", teamId).eq("tournament_id", match.tournament_id).limit(80),
    supabase.from("match_events").select("player_id").eq("match_id", match.id).eq("team_id", teamId).not("player_id", "is", null).limit(300),
  ]);
  const seen = new Set((ev || []).map((e) => e.player_id));
  return (squad || [])
    .filter((p) => !["released", "withdrawn", "transferred", "transferred_out", "rejected"].includes(String(p.status || "").toLowerCase()))
    .map((p) => ({ ...p, seen: seen.has(p.id) }))
    .sort((a, b) => Number(b.seen) - Number(a.seen) || (Number(a.jersey_number) || 99) - (Number(b.jersey_number) || 99));
}

/**
 * "No lineup for [Team]. Add who started?" Tick boxes from the registered squad, players already in this match's events
 * ticked in advance. Save records the lineup (ratings and the round's Team of the Week refresh); Later moves on.
 */
export default function LateLineupSheet({ match, teamId, teamName, sideSize = 11, required = false, message = null, onSaved, onLater, onClose }) {
  const [squad, setSquad] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(message);
  useEffect(() => { setError(message); }, [message]);
  useEffect(() => {
    let live = true;
    setSquad(null);
    loadSquad(match, teamId).then((rows) => { if (!live) return; setSquad(rows); setPicked(new Set(rows.filter((p) => p.seen).slice(0, sideSize).map((p) => p.id))); })
      .catch((e) => { if (live) { setSquad([]); setError(e.message || "Squad could not be loaded"); } });
    return () => { live = false; };
  }, [match, teamId, sideSize]);
  const count = picked.size;
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else if (n.size < sideSize) n.add(id); return n; });
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const { data, error: err } = await supabase.rpc("skor_record_late_lineup", { p_match_id: match.id, p_team_id: teamId, p_player_ids: [...picked], p_reason: "Added at full time" });
      if (err) throw new Error(err.message);
      onSaved?.(data);
    } catch (e) { setError(e.message || "Lineup could not be saved"); }
    finally { setBusy(false); }
  };
  const seenCount = useMemo(() => (squad || []).filter((p) => p.seen).length, [squad]);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={`Lineup for ${teamName}`}>
      <div className="flex max-h-[94vh] w-full flex-col rounded-t-3xl border border-white/10 bg-[#0d1410] text-white sm:max-w-xl sm:rounded-3xl">
        <div className="flex items-start gap-3 p-4 sm:p-5">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black tracking-[.2em]" style={{ color: LIME }}>LINEUP</p>
            <h2 className="mt-1 text-xl font-black leading-tight">No lineup for {teamName}. Add who started?</h2>
            <p className="mt-1 text-xs text-white/55">Takes 30 seconds. {seenCount ? `${Math.min(seenCount, sideSize)} players from this match's events are ticked already.` : "Tick the players who started."}</p>
          </div>
          {onClose && <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10"><X className="h-4 w-4" /></button>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-5">
          {!squad ? <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin" style={{ color: LIME }} /> : !squad.length ? <p className="rounded-xl border border-white/10 p-3 text-sm text-white/60">No registered players for this team.</p> : (
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {squad.map((p) => {
                const on = picked.has(p.id);
                return (
                  <li key={p.id}>
                    <label className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 ${on ? "border-[#BFFE00]/60 bg-[#BFFE00]/10" : "border-white/10"}`}>
                      <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="h-5 w-5 accent-[#BFFE00]" />
                      <span className="w-7 text-center font-mono text-sm font-black">{p.jersey_number ?? "–"}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-bold">{p.display_name}</span>
                      {p.seen && <span className="shrink-0 rounded bg-white/10 px-1.5 text-[10px] font-black text-white/60">IN EVENTS</span>}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="border-t border-white/10 p-4 sm:p-5">
          {error && <p role="alert" className="mb-3 rounded-xl border border-amber-300/40 bg-amber-300/10 p-3 text-sm text-amber-100">{error}</p>}
          <div className="flex gap-2">
            {onLater && <button type="button" onClick={onLater} disabled={busy} className="min-h-12 flex-1 rounded-xl border border-white/15 font-bold disabled:opacity-50">{required ? "Later (match stays open)" : "Later"}</button>}
            <button type="button" onClick={save} disabled={busy || !count} className="min-h-12 flex-[2] rounded-xl font-black text-black disabled:opacity-40" style={{ background: LIME }}>{busy ? "Saving…" : `Save lineup (${count}/${sideSize})`}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
