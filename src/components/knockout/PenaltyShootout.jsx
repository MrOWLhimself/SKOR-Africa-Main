import React, { useState } from "react";
import { X, Plus, Check } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useFormatRules } from "@/lib/footballFormats";

function KickRow({ kick, onUpdate, players = [] }) {
  const [isManual, setIsManual] = useState(false);

  return (
    <div className="flex items-center gap-3 py-2">
      <span className="text-xs font-bold w-6 shrink-0" style={{ color: "rgba(255,255,255,0.4)" }}>#{kick.kick_number}</span>
      {players.length > 0 && !isManual ? (
        <div className="flex-1 flex flex-col gap-1">
          <select
            value={kick.taker_name || ""}
            onChange={e => {
              if (e.target.value === "__manual__") {
                setIsManual(true);
                onUpdate({ ...kick, taker_name: "" });
              } else {
                onUpdate({ ...kick, taker_name: e.target.value });
              }
            }}
            className="flex-1 text-sm text-white border-b focus:outline-none py-0.5"
            style={{ borderColor: "rgba(255,255,255,0.12)", background: "transparent" }}
          >
            <option value="" style={{ background: "#0D1117" }}>— Select player —</option>
            {players.map(p => (
              <option key={p.id} value={p.display_name} style={{ background: "#0D1117" }}>
                {p.jersey_number ? `#${p.jersey_number}  ` : ""}{p.display_name}
              </option>
            ))}
            <option value="__manual__" style={{ background: "#0D1117" }}>+ Type manually</option>
          </select>
        </div>
      ) : (
        <div className="flex-1 flex items-center gap-2">
          <input
            value={kick.taker_name || ""}
            onChange={e => onUpdate({ ...kick, taker_name: e.target.value })}
            placeholder="Type player name"
            className="flex-1 bg-transparent text-sm text-white border-b focus:outline-none py-0.5"
            style={{ borderColor: "rgba(255,255,255,0.12)" }}
          />
          {players.length > 0 && (
            <button
              onClick={() => { setIsManual(false); onUpdate({ ...kick, taker_name: "" }); }}
              className="text-xs shrink-0"
              style={{ color: "rgba(255,255,255,0.4)" }}
            >
              ← List
            </button>
          )}
        </div>
      )}
      <div className="flex gap-2 shrink-0">
        <button onClick={() => onUpdate({ ...kick, scored: true })}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold transition-all"
          style={{ background: kick.scored ? "rgba(34,197,94,0.2)" : "rgba(255,255,255,0.06)", color: kick.scored ? "#22C55E" : "rgba(255,255,255,0.4)", border: `1px solid ${kick.scored ? "rgba(34,197,94,0.3)" : "rgba(255,255,255,0.08)"}` }}>
          ✅
        </button>
        <button onClick={() => onUpdate({ ...kick, scored: false })}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold transition-all"
          style={{ background: !kick.scored && kick.taker_name ? "rgba(239,68,68,0.2)" : "rgba(255,255,255,0.06)", color: !kick.scored && kick.taker_name ? "#EF4444" : "rgba(255,255,255,0.4)", border: `1px solid ${!kick.scored && kick.taker_name ? "rgba(239,68,68,0.3)" : "rgba(255,255,255,0.08)"}` }}>
          ❌
        </button>
      </div>
    </div>
  );
}

export default function PenaltyShootout({ homeTeam, awayTeam, onConfirm, onClose, matchId = null, tournamentId = null }) {
  const { data: formatRules } = useFormatRules(tournamentId);
  // Rolling formats default to the players on the pitch at the final whistle (organiser option penalty_takers).
  const onPitchOnly = (formatRules?.penalty_takers || (formatRules?.sub_mode === "rolling" && !formatRules?.legacy ? "on_pitch" : "squad")) === "on_pitch";
  const [showAll, setShowAll] = useState(false);
  const { data: onPitch = null } = useQuery({
    queryKey: ["pen-on-pitch", matchId], enabled: !!matchId && onPitchOnly,
    queryFn: async () => {
      const { data, error } = await skor.supabase.from("match_lineup_players").select("team_id,tournament_player_id,player_id,display_name,is_starting,subbed_in_minute,subbed_out_minute").eq("match_id", String(matchId));
      if (error) throw error;
      return new Set((data || []).filter((r) => (r.is_starting || r.subbed_in_minute != null) && r.subbed_out_minute == null).map((r) => r.tournament_player_id || r.player_id));
    },
  });
  const limit = (list) => (onPitchOnly && !showAll && onPitch?.size ? list.filter((p) => onPitch.has(p.id)) : list);
  const makeKicks = (count = 5) => Array.from({ length: count }, (_, i) => ({ kick_number: i + 1, taker_name: "", scored: false }));
  const [homeKicks, setHomeKicks] = useState(makeKicks());
  const [awayKicks, setAwayKicks] = useState(makeKicks());

  const { data: homePlayers = [] } = useQuery({
    queryKey: ["pen-players-home", homeTeam.id],
    queryFn: () => skor.entities.TournamentPlayer.filter({ team_id: homeTeam.id }),
    enabled: !!homeTeam.id,
  });

  const { data: awayPlayers = [] } = useQuery({
    queryKey: ["pen-players-away", awayTeam.id],
    queryFn: () => skor.entities.TournamentPlayer.filter({ team_id: awayTeam.id }),
    enabled: !!awayTeam.id,
  });

  const homeScore = homeKicks.filter(k => k.taker_name && k.scored).length;
  const awayScore = awayKicks.filter(k => k.taker_name && k.scored).length;

  const updateKick = (arr, setArr, idx, val) => {
    const copy = [...arr];
    copy[idx] = val;
    setArr(copy);
  };

  const addKick = (arr, setArr) => {
    setArr([...arr, { kick_number: arr.length + 1, taker_name: "", scored: false }]);
  };

  const canConfirm = homeScore !== awayScore;
  const winner = homeScore > awayScore ? homeTeam : awayTeam;

  const handleConfirm = () => {
    onConfirm({
      homeKicks,
      awayKicks,
      homeScore,
      awayScore,
      winner: homeScore > awayScore ? "home" : "away",
    });
  };

  return (
    <div className="fixed inset-0 z-60 flex items-end" style={{ background: "rgba(0,0,0,0.85)" }}>
      <div className="w-full max-h-[95vh] overflow-y-auto rounded-t-3xl"
        style={{ background: "#0D1117", border: "1px solid rgba(255,255,255,0.1)" }}>
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4"
          style={{ background: "#0D1117", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <p className="font-heading text-2xl text-white tracking-wider">PENALTY SHOOTOUT</p>
          <button onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10">
            <X className="w-4 h-4 text-white/60" />
          </button>
        </div>

        <div className="px-5 pb-8 pt-4">
          {/* Score */}
          <div className="flex items-center justify-center gap-6 py-6 mb-4 rounded-2xl"
            style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <div className="text-center">
              <p className="text-xs font-bold mb-1" style={{ color: "rgba(255,255,255,0.5)" }}>{homeTeam.name}</p>
              <p className="font-heading" style={{ fontSize: 56, color: "#fff", lineHeight: 1 }}>{homeScore}</p>
            </div>
            <p className="font-heading text-2xl" style={{ color: "rgba(255,255,255,0.2)" }}>—</p>
            <div className="text-center">
              <p className="text-xs font-bold mb-1" style={{ color: "rgba(255,255,255,0.5)" }}>{awayTeam.name}</p>
              <p className="font-heading" style={{ fontSize: 56, color: "#fff", lineHeight: 1 }}>{awayScore}</p>
            </div>
          </div>

          {onPitchOnly && onPitch?.size > 0 && (
            <label className="mb-3 flex items-center gap-2 text-xs" style={{ color: "rgba(255,255,255,0.6)" }}>
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
              Takers are the players on the pitch at the final whistle. Tick to choose from the whole squad.
            </label>
          )}
          <div className="grid grid-cols-2 gap-4">
            {/* Home kicks */}
            <div>
              <p className="text-xs font-bold mb-2" style={{ color: "#BFFE00" }}>{homeTeam.name}</p>
              <div className="divide-y" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                {homeKicks.map((k, i) => (
                  <KickRow key={i} kick={k} onUpdate={val => updateKick(homeKicks, setHomeKicks, i, val)} players={limit(homePlayers)} />
                ))}
              </div>
              <button onClick={() => addKick(homeKicks, setHomeKicks)}
                className="mt-2 flex items-center gap-1 text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>
                <Plus className="w-3 h-3" /> Add Kick
              </button>
            </div>

            {/* Away kicks */}
            <div>
              <p className="text-xs font-bold mb-2" style={{ color: "#BFFE00" }}>{awayTeam.name}</p>
              <div className="divide-y" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                {awayKicks.map((k, i) => (
                  <KickRow key={i} kick={k} onUpdate={val => updateKick(awayKicks, setAwayKicks, i, val)} players={limit(awayPlayers)} />
                ))}
              </div>
              <button onClick={() => addKick(awayKicks, setAwayKicks)}
                className="mt-2 flex items-center gap-1 text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>
                <Plus className="w-3 h-3" /> Add Kick
              </button>
            </div>
          </div>

          {/* Summary */}
          <div className="mt-6 p-4 rounded-xl" style={{ background: "rgba(255,255,255,0.04)" }}>
            <div className="flex justify-between text-xs" style={{ color: "rgba(255,255,255,0.5)" }}>
              <span>{homeTeam.name}: {homeKicks.filter(k=>k.scored && k.taker_name).map(k=>k.scored?"✅":"❌").join(" ") || "—"}</span>
              <span>{homeScore}</span>
            </div>
            <div className="flex justify-between text-xs mt-1" style={{ color: "rgba(255,255,255,0.5)" }}>
              <span>{awayTeam.name}: {awayKicks.filter(k=>k.scored && k.taker_name).map(k=>k.scored?"✅":"❌").join(" ") || "—"}</span>
              <span>{awayScore}</span>
            </div>
          </div>

          {homeScore === awayScore && (
            <p className="text-center text-sm mt-4" style={{ color: "rgba(255,255,255,0.4)" }}>
              Still level after {homeKicks.length} kicks each. Add more kicks.
            </p>
          )}

          <button onClick={handleConfirm} disabled={!canConfirm}
            className="mt-4 w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-heading text-xl tracking-wider uppercase disabled:opacity-40"
            style={{ background: "#BFFE00", color: "#0D1117" }}>
            <Check className="w-5 h-5" /> CONFIRM WINNER
          </button>
        </div>
      </div>
    </div>
  );
}