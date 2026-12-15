import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Repeat, ShieldAlert, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { fmtClock, recordCapture, undoCapture } from "@/lib/matchDesk";
import { isSentOff, minsLabel, pairLineChange, pid, pitchCount, stintTotals } from "@/lib/rollingSubs";
import { playsWithoutKeeper } from "@/lib/footballFormatRules";

const LIME = "#BFFE00";
const SUB_EVENT = { key: "sub", label: "Substitution", kind: "official", type: "substitution", pair: true };
const GK_EVENT = { key: "gk", label: "Goalkeeper change", kind: "official", type: "goalkeeper_change" };

/**
 * Rolling substitutions on the Match Desk: two taps swap a player (no confirm), with a
 * 10-second Undo. Line change swaps several at the same second. Long-press makes a keeper.
 */
export default function RollingSubsBoard({ match, rules, players, version, clockSeconds, live, teamName, onRecorded }) {
  const noKeeper = playsWithoutKeeper(rules);
  const { data: stints = [] } = useQuery({
    queryKey: ["match-desk-stints", match.id], refetchInterval: 20000,
    queryFn: async () => {
      const { data, error } = await supabase.from("match_player_stints").select("player_id,team_id,role,on_second,off_second,ended_by,continues_previous").eq("match_id", match.id);
      if (error) throw error;
      return data || [];
    },
  });
  const totals = useMemo(() => stintTotals(stints, clockSeconds), [stints, clockSeconds]);
  const size = Number(rules?.players_on_field) || 11;
  return (
    <section className="mx-auto mt-3 max-w-[1500px] px-4" aria-label="Rolling substitutions">
      <div className="grid gap-3 lg:grid-cols-2">
        {[match.home_team_id, match.away_team_id].map((teamId) => (
          <TeamBoard key={teamId} noKeeper={noKeeper} version={version} match={match} teamId={teamId} name={teamName(teamId)} size={size}
            players={players.filter((p) => p.team_id === teamId)} totals={totals} clockSeconds={clockSeconds} live={live} onRecorded={onRecorded} />
        ))}
      </div>
    </section>
  );
}

function TeamBoard({ noKeeper, version, match, teamId, name, size, players, totals, clockSeconds, live, onRecorded }) {
  // Local view of who is on, so quick swaps work before the server list refreshes (and offline).
  const [override, setOverride] = useState({});
  const [sel, setSel] = useState({ offs: [], ons: [] });
  const [lineMode, setLineMode] = useState(false);
  const [menu, setMenu] = useState(null);
  const busy = useRef(false);
  useEffect(() => { setOverride({}); }, [version]);

  const list = players.map((p) => ({ ...p, onPitch: override[pid(p)] ?? p.onPitch, ...(override[`gk:${pid(p)}`] != null ? { is_goalkeeper: override[`gk:${pid(p)}`] } : {}) }));
  const onPitch = list.filter((p) => p.onPitch && !isSentOff(p)).sort((a, b) => Number(!!b.is_goalkeeper) - Number(!!a.is_goalkeeper) || (a.jersey_number ?? 99) - (b.jersey_number ?? 99));
  const bench = list.filter((p) => !p.onPitch || isSentOff(p)).sort((a, b) => Number(isSentOff(a)) - Number(isSentOff(b)) || (a.jersey_number ?? 99) - (b.jersey_number ?? 99));
  const count = pitchCount(list, size);

  async function swap(pairs) {
    if (!live) { toast.error("Start the match (or the next half) before recording swaps."); return; }
    if (busy.current) return;
    busy.current = true;
    const clock = clockSeconds;
    const done = [];
    try {
      for (const { off, on } of pairs) {
        const entry = await recordCapture({ match, event: SUB_EVENT, team: teamId, player: on, second: off, clock });
        done.push(entry);
        setOverride((o) => ({ ...o, [pid(off)]: false, [pid(on)]: true, ...(off.is_goalkeeper ? { [`gk:${pid(off)}`]: false, [`gk:${pid(on)}`]: true } : {}) }));
      }
      const label = pairs.length === 1 ? `${pairs[0].on.display_name} on · ${pairs[0].off.display_name} off` : `Line change: ${pairs.length} swaps`;
      const queued = done.some((e) => e.kind === "queued");
      toast.success(`${label} · ${fmtClock(clock)}`, {
        duration: 10000,
        description: queued ? "Saved on this device. It will send when the signal returns." : undefined,
        action: { label: "Undo", onClick: async () => {
          try { for (const e of [...done].reverse()) await undoCapture(e); setOverride({}); toast.message("Swap undone"); onRecorded(); }
          catch (err) { toast.error(err.message || "Could not undo"); }
        } },
      });
      onRecorded();
    } catch (err) {
      toast.error(`${err.message || "Swap could not be saved"}${done.length ? ` (${done.length} of ${pairs.length} saved)` : ""}`);
      onRecorded();
    } finally {
      busy.current = false;
      setSel({ offs: [], ons: [] });
    }
  }

  function tap(p, side) {
    if (isSentOff(p)) { toast.message(`${p.display_name} was sent off and cannot return.`); return; }
    const key = side === "on" ? "offs" : "ons";
    const has = sel[key].some((x) => pid(x) === pid(p));
    const next = { ...sel, [key]: has ? sel[key].filter((x) => pid(x) !== pid(p)) : lineMode ? [...sel[key], p] : [p] };
    if (!lineMode && next.offs.length === 1 && next.ons.length === 1) {
      setSel({ offs: [], ons: [] });
      swap(pairLineChange(next.offs, next.ons));
      return;
    }
    setSel(next);
  }

  async function makeKeeper(p) {
    setMenu(null);
    if (!live) { toast.error("Start the match before changing the goalkeeper."); return; }
    try {
      const entry = await recordCapture({ match, event: GK_EVENT, team: teamId, player: p, clock: clockSeconds, extraMeta: { referee_informed: "true" } });
      setOverride((o) => { const n = { ...o, [`gk:${pid(p)}`]: true }; onPitch.forEach((x) => { if (x.is_goalkeeper && pid(x) !== pid(p)) n[`gk:${pid(x)}`] = false; }); return n; });
      toast.success(`${p.display_name} is in goal · ${fmtClock(clockSeconds)}`, { duration: 10000, action: { label: "Undo", onClick: async () => { try { await undoCapture(entry); setOverride({}); onRecorded(); } catch (err) { toast.error(err.message || "Could not undo"); } } } });
      onRecorded();
    } catch (err) { toast.error(err.message || "Could not change the goalkeeper"); }
  }

  const pairs = pairLineChange(sel.offs, sel.ons);
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.025] p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[.2em]" style={{ color: LIME }}>Rolling subs</p>
          <p className="truncate font-black">{name}</p>
        </div>
        <button type="button" onClick={() => { setLineMode((v) => !v); setSel({ offs: [], ons: [] }); }} aria-pressed={lineMode}
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-black ${lineMode ? "border-transparent text-black" : "border-white/15 text-white/70"}`} style={lineMode ? { background: LIME } : undefined}>
          <Users className="h-4 w-4" />Line change
        </button>
      </div>
      {count.short && (
        <p className="mt-2 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-sm font-bold text-rose-100">
          <ShieldAlert className="h-4 w-4 shrink-0" />Playing short: {count.on}/{count.size}
        </p>
      )}
      <p className="mt-2 text-[11px] text-white/45">{lineMode ? "Pick the players going off and the same number coming on, then tap Swap." : `Tap a player on the pitch, then one on the bench.${noKeeper ? "" : " Long-press a player on the pitch to put them in goal."}`}</p>

      <p className="mb-1 mt-3 text-[10px] font-black uppercase tracking-[.2em] text-white/40">On the pitch ({count.on})</p>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {onPitch.map((p) => (
          <Chip key={pid(p)} p={p} picked={sel.offs.some((x) => pid(x) === pid(p))} onTap={() => tap(p, "on")} onLong={noKeeper ? undefined : () => setMenu(p)}
            sub={p.is_goalkeeper ? "GK" : minsLabel(totals.get(pid(p))?.secs)} />
        ))}
      </div>
      <p className="mb-1 mt-3 text-[10px] font-black uppercase tracking-[.2em] text-white/40">Bench ({bench.filter((p) => !isSentOff(p)).length})</p>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {bench.map((p) => {
          const t = totals.get(pid(p));
          const off = isSentOff(p);
          return <Chip key={pid(p)} p={p} dim={off} picked={sel.ons.some((x) => pid(x) === pid(p))} onTap={() => tap(p, "bench")}
            sub={off ? "Sent off" : t?.secs ? <>{minsLabel(t.secs)} <span aria-label="has played">↺</span></> : "Not used"} />;
        })}
      </div>
      {lineMode && (
        <button type="button" disabled={!pairs} onClick={() => swap(pairs)} className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl font-black text-black disabled:opacity-40" style={{ background: LIME }}>
          <Repeat className="h-4 w-4" />{pairs ? `Swap ${pairs.length}` : `Pick ${Math.max(sel.offs.length, sel.ons.length) || "players"}${sel.offs.length !== sel.ons.length ? " (counts must match)" : ""}`}
        </button>
      )}
      {menu && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" role="dialog" aria-modal="true" aria-label="Player options" onClick={() => setMenu(null)}>
          <div className="w-full rounded-t-3xl border border-white/10 bg-[#111820] p-4 sm:max-w-sm sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <p className="font-black">#{menu.jersey_number ?? "–"} {menu.display_name}</p>
            <button type="button" disabled={!!menu.is_goalkeeper} onClick={() => makeKeeper(menu)} className="mt-3 min-h-12 w-full rounded-xl font-black text-black disabled:opacity-40" style={{ background: LIME }}>{menu.is_goalkeeper ? "Already in goal" : "Make goalkeeper"}</button>
            <p className="mt-2 text-[11px] text-white/45">Records a goalkeeper change and tells the system the referee was informed.</p>
            <button type="button" onClick={() => setMenu(null)} className="mt-2 min-h-11 w-full rounded-xl border border-white/15 font-bold">Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Chip({ p, picked, dim, sub, onTap, onLong }) {
  const timer = useRef(null);
  const long = useRef(false);
  const start = () => { long.current = false; if (!onLong) return; timer.current = setTimeout(() => { long.current = true; onLong(); }, 550); };
  const stop = () => clearTimeout(timer.current);
  return (
    <button type="button" disabled={dim} onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onContextMenu={(e) => { if (onLong) { e.preventDefault(); } }}
      onClick={() => { if (long.current) { long.current = false; return; } onTap(); }}
      className={`flex min-h-14 select-none items-center gap-2 rounded-xl border px-2 text-left ${picked ? "border-[#BFFE00] bg-[#BFFE00]/15" : "border-white/10 bg-black/20"} ${dim ? "opacity-40" : ""}`}>
      <span className="w-7 shrink-0 text-center font-mono text-base font-black">{p.jersey_number ?? "–"}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{p.display_name}</span><span className="block text-[11px] text-white/45">{sub}</span></span>
    </button>
  );
}
