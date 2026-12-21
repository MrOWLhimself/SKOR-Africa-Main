import React, { useState } from "react";
import { ArrowLeft, Flag, Keyboard, X } from "lucide-react";
import { toast } from "sonner";
import { skor } from "@/api/skorClient";
import { fmtClock, pitchLines, takesAssist } from "@/lib/matchDesk";
import { similarSquadPlayers } from "@/lib/squadNameMatch";
import AssistStep from "@/components/matchdesk/AssistStep";

const LIME = "#BFFE00";
const SKY = "#38bdf8";

/**
 * Pop-up capture: event -> team -> player on the pitch (or bench / typed name) -> confirm when official.
 * Calls onRecord({ event, team, player, other }) and stays open for sticky events (passes).
 */
const canTypeFor = (event) => event?.kind === "official" && !event?.pair;

export default function CapturePopup({ popup, setPopup, match, players, clockSeconds, onRecord, busy, onSquadChanged }) {
  const [typed, setTyped] = useState("");
  const [addToSquad, setAddToSquad] = useState(true);
  const [adding, setAdding] = useState(false);
  if (!popup) return null;
  const { event, step, team, off, pending } = popup;
  const homeId = match.home_team_id, awayId = match.away_team_id;
  const teamName = (id) => (id === homeId ? match.home_team_name : match.away_team_name);
  const color = team === awayId ? SKY : LIME;
  const squad = players.filter((p) => p.team_id === team);
  const onPitch = squad.filter((p) => p.onPitch), bench = squad.filter((p) => !p.onPitch);
  const close = () => { setPopup(null); setTyped(""); };

  const chooseTeam = (id) => {
    if (event.team) { onRecord({ event, team: id, player: null }); close(); return; }
    setPopup({ ...popup, step: "player", team: id });
  };
  const choosePlayer = (player) => {
    if (event.pair) {
      if (step === "player") { setPopup({ ...popup, step: "subOn", off: player }); return; }
      setPopup({ ...popup, step: "confirm", pending: { event, team, player, other: off } });
      return;
    }
    const payload = { event, team, player };
    if (takesAssist(event)) { setPopup({ ...popup, step: "assist", pending: payload }); return; }
    if (event.verify) { setPopup({ ...popup, step: "confirm", pending: payload }); return; }
    onRecord(payload);
    setTyped("");
    if (!event.sticky) close();
  };
  const submitTyped = async () => {
    const name = typed.trim().replace(/\s+/g, " ");
    if (name.length < 2 || adding) return;
    if (addToSquad && match.tournament_id) {
      // Add the player to the registered squad so the goal/card counts in their stats.
      setAdding(true);
      try {
        const row = await skor.entities.TournamentPlayer.create({ tournament_id: match.tournament_id, team_id: team, display_name: name, status: "active", source: "match_desk_late_add" });
        if (row?.id) {
          toast.success(`${name} added to ${teamName(team)} squad`);
          onSquadChanged?.();
          choosePlayer({ display_name: name, tournament_player_id: row.id, id: row.id, team_id: team });
          return;
        }
      } catch (err) {
        toast.warning(`Could not add ${name} to the squad (${err?.message || "no permission"}). The name is saved on the match but won't count in player stats.`);
      } finally { setAdding(false); }
    }
    choosePlayer({ display_name: name, typed: true, team_id: team });
  };
  const suggestions = canTypeFor(event) && typed.trim().length >= 3 ? similarSquadPlayers(typed, squad) : [];
  const canType = canTypeFor(event);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={`${event.label}: choose ${step === "team" ? "team" : "player"}`}>
      <div className="max-h-[94vh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d1410] p-4 text-white sm:max-w-xl sm:rounded-3xl sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          {step !== "team" && <button type="button" onClick={() => setPopup(step === "subOn" ? { ...popup, step: "player", off: null } : step === "confirm" || step === "assist" ? { ...popup, step: event.pair ? "subOn" : "player", pending: null } : { ...popup, step: "team", team: null })} aria-label="Back" className="grid h-11 w-11 place-items-center rounded-xl border border-white/10"><ArrowLeft className="h-4 w-4" /></button>}
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black tracking-[.2em]" style={{ color: LIME }}>{event.kind === "official" ? "OFFICIAL EVENT" : "ANALYSIS EVENT"} · {fmtClock(clockSeconds)}</p>
            <h2 className="truncate text-xl font-black">{event.label}{team ? <span className="text-white/50"> · {teamName(team)}</span> : null}</h2>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-xl border border-white/10"><X className="h-4 w-4" /></button>
        </div>

        {step === "team" && (
          <div className="grid gap-3 sm:grid-cols-2">
            {[homeId, awayId].map((id) => (
              <button key={id} type="button" onClick={() => chooseTeam(id)} className="min-h-24 rounded-2xl border-2 px-4 text-left" style={{ borderColor: id === awayId ? SKY : LIME, background: id === awayId ? "rgba(56,189,248,.08)" : "rgba(191,254,0,.08)" }}>
                <span className="block text-[10px] font-black tracking-[.2em]" style={{ color: id === awayId ? SKY : LIME }}>{id === awayId ? "AWAY" : "HOME"}</span>
                <span className="mt-1 block text-2xl font-black leading-tight">{teamName(id)}</span>
              </button>
            ))}
          </div>
        )}

        {(step === "player" || step === "subOn") && (
          <>
            {event.pair && <p className="mb-2 text-sm text-amber-200">{step === "player" ? "Tap the player going OFF." : <>Off: <b>{off?.display_name}</b>. Now tap the player coming ON.</>}</p>}
            {step === "player" && <Pitch lines={pitchLines(onPitch)} color={color} onPick={choosePlayer} />}
            {step === "player" && !onPitch.length && <p className="rounded-xl border border-white/10 p-3 text-sm text-white/60">No starting XI recorded for this team. Use the bench list or type a name.</p>}
            {(step === "subOn" || bench.length > 0) && (
              <div className="mt-3">
                <p className="mb-2 text-[10px] font-black uppercase tracking-[.2em] text-white/40">{step === "subOn" ? "Bench" : `Bench (${bench.length})`}</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{bench.map((p) => (
                  <button key={p.tournament_player_id || p.id} type="button" onClick={() => choosePlayer(p)} className="flex min-h-12 items-center gap-2 rounded-xl border border-white/10 px-2 text-left hover:bg-white/[.05]">
                    <span className="w-7 text-center font-mono font-black">{p.jersey_number ?? "-"}</span><span className="truncate text-sm">{p.display_name}</span>
                  </button>))}</div>
                {step === "subOn" && !bench.length && <p className="text-sm text-white/50">No bench players listed.</p>}
              </div>
            )}
            {canType && (
              <div className="mt-4 rounded-2xl border border-white/10 p-3">
                <label className="flex items-center gap-2 text-xs font-bold text-white/60"><Keyboard className="h-4 w-4" />Player not listed? Type the name</label>
                <div className="mt-2 flex gap-2">
                  <input value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitTyped(); }} placeholder="e.g. Ade Bola" className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-transparent px-3 text-sm outline-none" />
                  <button type="button" onClick={submitTyped} disabled={typed.trim().length < 2 || busy || adding} className="min-h-11 rounded-xl px-4 text-sm font-black text-black disabled:opacity-40" style={{ background: LIME }}>{adding ? "Adding…" : "Use name"}</button>
                </div>
                {suggestions.length > 0 && (
                  <div className="mt-2">
                    <p className="text-[11px] font-bold text-amber-200">Already in the squad? Tap to use the registered player:</p>
                    <div className="mt-1 flex flex-wrap gap-2">{suggestions.map((p) => <button key={p.tournament_player_id || p.id} type="button" onClick={() => choosePlayer(p)} className="min-h-10 rounded-xl border border-amber-300/40 px-3 text-sm font-bold">{p.jersey_number != null ? `#${p.jersey_number} ` : ""}{p.display_name}</button>)}</div>
                  </div>
                )}
                {match.tournament_id && <label className="mt-2 flex items-start gap-2 text-[11px] text-white/60"><input type="checkbox" checked={addToSquad} onChange={(e) => setAddToSquad(e.target.checked)} className="mt-0.5" />Add this player to the {teamName(team)} squad so it counts in their stats (recommended)</label>}
              </div>
            )}
            {event.kind === "analysis" && <p className="mt-3 text-[11px] text-white/40">Analysis events need a registered player from the lineup. Typed names work for official events.</p>}
            {event.sticky && <p className="mt-3 text-[11px] text-white/50">Stays open for the next {event.label.toLowerCase()}. Close when done.</p>}
          </>
        )}

        {step === "assist" && pending && (
          <AssistStep players={players} scorer={pending.player} teamId={team} busy={busy} subtitle={`${teamName(team)} · tap once to save the goal`}
            onCancel={() => setPopup({ ...popup, step: "player", pending: null })}
            onChoose={(p, status) => { onRecord({ ...pending, assister: p, assistStatus: status }); close(); }} />
        )}

        {step === "confirm" && pending && (
          <div>
            <p className="text-sm text-white/70">{event.pair ? <>On: <b>{pending.player.display_name}</b> · Off: <b>{pending.other.display_name}</b></> : <><b>{pending.player?.jersey_number != null ? `#${pending.player.jersey_number} ` : ""}{pending.player?.display_name}</b>{pending.player?.typed ? " (typed name)" : ""}</>} · {teamName(team)}</p>
            <p className="mt-2 text-xs text-white/40">This updates the official match record{["goal", "own_goal", "penalty_goal"].includes(event.type) ? " and the score" : ""}.</p>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={close} className="min-h-12 flex-1 rounded-xl border border-white/15 font-bold">Cancel</button>
              <button type="button" disabled={busy} onClick={() => { onRecord(pending); close(); }} className="min-h-12 flex-1 rounded-xl font-black text-black disabled:opacity-50" style={{ background: LIME }}><Flag className="mr-1 inline h-4 w-4" />Record</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Pitch({ lines, color, onPick }) {
  // Vertical pitch: own goal at the bottom, attacking upwards.
  const ordered = [...lines].reverse();
  return (
    <div className="relative overflow-hidden rounded-2xl border-2 border-white/30 bg-gradient-to-b from-emerald-700 to-emerald-800 px-2 py-3" style={{ minHeight: 360 }}>
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/30" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/30" />
      <div className="pointer-events-none absolute bottom-0 left-1/2 h-12 w-40 -translate-x-1/2 border-x border-t border-white/30" />
      <div className="pointer-events-none absolute left-1/2 top-0 h-12 w-40 -translate-x-1/2 border-x border-b border-white/30" />
      <div className="relative flex h-full flex-col justify-between gap-3" style={{ minHeight: 336 }}>
        {ordered.map((line) => (
          <div key={line.key} className="flex justify-around gap-1">
            {line.players.map((p) => (
              <button key={p.tournament_player_id || p.id} type="button" onClick={() => onPick(p)} className="flex w-16 flex-col items-center gap-1 sm:w-20" aria-label={`#${p.jersey_number ?? ""} ${p.display_name}`}>
                <span className="grid h-12 w-12 place-items-center rounded-full border-2 border-white font-mono text-lg font-black text-black shadow-lg transition active:scale-95" style={{ background: color }}>{p.jersey_number ?? "-"}</span>
                <span className="w-full truncate rounded bg-black/50 px-1 text-center text-[10px] font-bold leading-4">{String(p.display_name || "").split(" ").slice(-1)[0]}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
