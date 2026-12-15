import React, { useEffect, useState } from "react";
import { FREE_KICK_GOAL_META } from "@/lib/goalTypes";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { flushMatchEventOutbox, recordLiveMatchEvent } from "@/lib/liveSyncEngine";
import { resolveProfileForTournamentPlayer } from "@/lib/playerIdentity";
import usePersistentMatchClock, {getMatchClockSeconds} from "@/hooks/usePersistentMatchClock";
import { invalidateMatchEventQueries, validateSubstitutionSelection } from '@/lib/matchEventCache';
import { Plus, Zap, Lock, Play } from "lucide-react";
import { playsWithoutKeeper, useFormatRules } from "@/lib/footballFormats";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const EVENT_ICONS = {
  goal: "⚽", assist: "🅰️", yellow_card: "🟨", red_card: "🟥",
  substitution: "🔄", sub_on: "🔄↑", sub_off: "🔄↓", own_goal: "⚽🔴", penalty_goal: "⚽P", free_kick_goal: "⚽FK",
  penalty_miss: "❌P", suspension: "🚫", red_card_rescinded: "↩️🟥",
  foul: "⚠️", corner: "🚩", injury: "🏥", var_review: "📺",
  goalkeeper_save: "🧤", offside: "🚫",
  shot_on_target: "◎", shot_off_target: "○", big_chance_created: "+", big_chance_missed: "×",
  pass_completed: "→", pass_failed: "↛", key_pass: "◇", progressive_pass: "⇢",
  long_pass_completed: "⟶", cross_completed: "↗", dribble_completed: "⌁", dribble_failed: "×",
  tackle_won: "✓", tackle_lost: "×", interception: "I", clearance: "C", block: "B",
  foul_won: "+", penalty_saved: "S", penalty_won: "P+", penalty_conceded: "P−", hit_woodwork: "▮", shot_blocked: "⊘",
  goal_line_clearance: "GL", error_lead_to_shot: "E", error_lead_to_goal: "E!", goalkeeper_change: "🧤↔",
};

const EVENT_GROUPS = {
  "Goals": ["goal", "free_kick_goal", "penalty_goal", "own_goal", "penalty_miss"],
  "Assists": ["assist"],
  "Cards": ["yellow_card", "red_card", "suspension", "red_card_rescinded"],
  "Subs": ["substitution"],
  "Goalkeeping": ["goalkeeper_save", "penalty_saved", "goalkeeper_change"],
  "Shooting": ["shot_on_target", "shot_off_target", "shot_blocked", "big_chance_created", "big_chance_missed", "hit_woodwork", "penalty_won"],
  "Passing": ["pass_completed", "pass_failed", "key_pass", "progressive_pass", "long_pass_completed", "cross_completed"],
  "Possession": ["dribble_completed", "dribble_failed"],
  "Defending": ["tackle_won", "tackle_lost", "interception", "clearance", "block", "foul_won", "goal_line_clearance", "penalty_conceded", "error_lead_to_shot", "error_lead_to_goal"],
  "Other": ["foul", "corner", "injury", "offside", "var_review"],
};

export default function MatchAddEventPanel({ match, tournamentId, isOrganizer, canEdit }) {
  const qc = useQueryClient();
  const clock = usePersistentMatchClock(match);
  const { data: formatRules } = useFormatRules(tournamentId || match?.tournament_id);
  const noKeeper = playsWithoutKeeper(formatRules);
  const captureTime=()=>{const seconds=getMatchClockSeconds(match);return {minute:String(Math.floor(seconds/60)),event_second:seconds%60};};
  const [subWindow, setSubWindow] = useState('new');
  const [subProtocol,setSubProtocol]=useState('normal');
  const [officialNote,setOfficialNote]=useState('');
  const [refereeInformed,setRefereeInformed]=useState(false);
  const [showForm, setShowForm] = useState(false);
  // Guided recording: after a goal is saved, ask "Who assisted?" (saved as its own assist event, which stats count).
  const [assistFor, setAssistFor] = useState(null);
  const [form, setForm] = useState({
    team_id: "", player_id: "", manual_player_name: "", manual_jersey: "",
    event_type: "goal", minute: "", related_player_id: "", unregistered_mode: false,
  });
  const [queuedCount, setQueuedCount] = useState(() => {
    try { return JSON.parse(localStorage.getItem("skor-match-event-outbox-v2") || "[]").length; } catch { return 0; }
  });

  useEffect(() => {
    const flush = async () => {
      const result = await flushMatchEventOutbox();
      setQueuedCount(result.remaining);
      if (result.sent) {
        await invalidateMatchEventQueries(qc, match?.id);
        toast.success(`${result.sent} offline event${result.sent === 1 ? "" : "s"} synced.`);
      }
    };
    window.addEventListener("online", flush);
    if (navigator.onLine) flush();
    return () => window.removeEventListener("online", flush);
  }, [match?.id, qc]);

  // ── All tournament players (fallback pool) ────────────────────────────────
  const { data: allPlayers = [] } = useQuery({
    queryKey: ["tp", tournamentId],
    queryFn: () => skor.entities.TournamentPlayer.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  // ── Published lineups for this match ─────────────────────────────────────
  const { data: lineups = [] } = useQuery({
    queryKey: ["match-lineups", match?.id],
    queryFn: () => skor.entities.MatchLineup.filter({ match_id: match.id }),
    enabled: !!match?.id,
  });

  const { data: lineupPlayers = [] } = useQuery({
    queryKey: ["match-lineup-players", match?.id],
    queryFn: () => skor.entities.MatchLineupPlayer.filter({ match_id: match.id }),
    enabled: !!match?.id,
  });

  // ── Events for this match ─────────────────────────────────────────────────
  const { data: events = [] } = useQuery({
    queryKey: ["events", match?.id],
    queryFn: () => skor.entities.MatchEvent.filter({ match_id: match.id }, "minute", 200),
    enabled: !!match?.id,
    refetchInterval: match?.status === "Live" ? 8000 : false,
  });

  const subbedOff = new Set(events.filter(e => ["sub_off","substitution"].includes(e.event_type)).map(e => e.event_type === "substitution" ? e.metadata?.player_off_id || e.related_player_id : e.player_id));

  // ── FIX: Build player list from lineup if published, fallback to squad ────
  const getTeamPlayers = (teamId, eventType = form.event_type) => {
    // A GATIG lineup can be entered directly in match_lineup_players without a
    // legacy match_lineups header row. Treat either source as a published lineup.
    const teamLineup = lineups.find(l => l.team_id === teamId);
    const lineupTeamPlayers = lineupPlayers.filter(lp => lp.team_id === teamId);

    if (teamLineup || lineupTeamPlayers.length > 0) {
      if (lineupTeamPlayers.length > 0) {
        // Build the player selector from the official match lineup. For a player
        // coming ON we must expose bench players who have not entered the match yet.
        // For every other event, expose players currently on the field.
        const result = lineupTeamPlayers
          .filter(lp => {
            const playerKey = lp.tournament_player_id || lp.player_id || lp.id;
            const isOff = lp.subbed_out_minute != null || events.some(e=>e.player_id===playerKey&&["red_card","second_yellow_red"].includes(e.event_type));
            if (["sub_on","substitution"].includes(eventType)) {
              const sentOff=events.some(e=>e.player_id===playerKey&&['red_card','second_yellow_red'].includes(e.event_type));
              const concussionOff=events.some(e=>e.metadata?.substitution_protocol==='concussion'&&e.metadata?.player_off_id===playerKey);
              const returnAllowed=match.football_rule_snapshot?.return_substitutions||(subProtocol==='concussion'&&match.football_rule_snapshot?.max_named_substitutes===match.football_rule_snapshot?.max_substitutions);
              return !sentOff&&!concussionOff&&((lp.is_substitute&&lp.subbed_in_minute==null)||(returnAllowed&&lp.subbed_out_minute!=null));
            }
            if (lp.is_starting) return !isOff;
            if (lp.is_substitute) return lp.subbed_in_minute != null && !isOff;
            return false;
          })
          .sort((a, b) => (a.jersey_number || 99) - (b.jersey_number || 99))
          .map(lp => {
            // Find matching tournament player for ID cross-reference
            const tp = allPlayers.find(p => p.id === lp.tournament_player_id);
            return {
              id: lp.tournament_player_id || lp.player_id || lp.id,
              player_id: tp?.player_id || lp.player_id,
              display_name: lp.display_name || tp?.display_name || "Unknown",
              jersey_number: lp.jersey_number || tp?.jersey_number,
              position: lp.position || tp?.position,
              team_id: teamId,
              _from_lineup: true,
            };
          });

        return result;
      }
    }

    // Fallback: full tournament squad for this team, minus subbed-off players
    if (['substitution','sub_on','sub_off'].includes(eventType)) return [];
    return allPlayers
      .filter(p => p.team_id === teamId && !subbedOff.has(p.id))
      .sort((a, b) => (a.jersey_number || 99) - (b.jersey_number || 99));
  };

  const addEvent = useMutation({
    mutationFn: async (data) => {
      if(data.event_type==='substitution') validateSubstitutionSelection({playerId:data.player_id,relatedPlayerId:data.related_player_id,teamId:data.team_id,lineupPlayers});
      const player = allPlayers.find(p => p.id === data.player_id);
      const relPlayer = allPlayers.find(p => p.id === data.related_player_id);
      let guest = null;
      if (data.unregistered_mode || (player && !player.profile_id)) {
        const { data: resolved, error } = await skor.supabase.rpc('resolve_match_guest_player', {
          p_match_id: match.id, p_team_id: data.team_id,
          p_name: data.unregistered_mode ? data.manual_player_name?.trim() : player.display_name,
          p_jersey: data.unregistered_mode ? (data.manual_jersey ? Number(data.manual_jersey) : null) : (player.jersey_number || null),
        });
        if (error) throw error;
        guest = resolved;
        qc.invalidateQueries({ queryKey: ['tp', tournamentId] });
      }
      const playerProfile = player?.profile_id ? await resolveProfileForTournamentPlayer(player) : null;
      const relProfile = relPlayer?.profile_id ? await resolveProfileForTournamentPlayer(relPlayer) : null;
      let resolvedRelated = null;
      if (relPlayer && !relPlayer.profile_id) {
        const { data: resolved, error } = await skor.supabase.rpc('resolve_match_guest_player', {
          p_match_id: match.id, p_team_id: data.team_id,
          p_name: relPlayer.display_name, p_jersey: relPlayer.jersey_number || null,
        });
        if (error) throw error;
        resolvedRelated = resolved;
        qc.invalidateQueries({ queryKey: ['tp', tournamentId] });
      }

      const created = await recordLiveMatchEvent({
        team_id: data.team_id,
        tournament_id: tournamentId,
        profile_id: guest?.profile_id || playerProfile?.id || player?.profile_id || "",
        player_id: guest?.player_id || playerProfile?.id || player?.profile_id || data.player_id,
        tournament_player_id: guest?.tournament_player_id || data.player_id,
        related_profile_id: resolvedRelated?.profile_id || relProfile?.id || relPlayer?.profile_id || "",
        related_player_id: resolvedRelated?.player_id || relProfile?.id || relPlayer?.profile_id || data.related_player_id || "",
        related_tournament_player_id: resolvedRelated?.tournament_player_id || data.related_player_id || "",
        match_id: match.id,
        event_type: data.event_type === 'free_kick_goal' ? 'goal' : data.event_type,
        player_name: guest?.display_name || player?.display_name || playerProfile?.full_name || "Unknown",
        related_player_name: relPlayer?.display_name || relProfile?.full_name || "",
        minute: parseInt(data.minute) || 0,
        event_second: data.event_second || 0,
        status: "approved",
        metadata: data.event_type==='free_kick_goal'?{...FREE_KICK_GOAL_META}:data.event_type==='substitution'?{player_on_id:guest?.tournament_player_id||data.player_id,player_off_id:resolvedRelated?.tournament_player_id||data.related_player_id,substitution_window_id:subWindow==='new'?crypto.randomUUID():subWindow,substitution_protocol:subProtocol,official_note:officialNote}:data.event_type==='goalkeeper_change'?{referee_informed:refereeInformed}:undefined,
      });

      if (created?._queued) {
        setQueuedCount((value) => value + 1);
        return created;
      }

      // Score and player-stat mutation is server-authoritative.
      // recordLiveMatchEvent uses the canonical idempotent match-event endpoint,
      // which rebuilds the score from the event ledger. Never increment scores in the browser.

      // If sub_on — mark as subbed in on the lineup player record
      if (data.event_type === "sub_on" && data.player_id) {
        const lp = lineupPlayers.find(p => p.tournament_player_id === data.player_id);
        if (lp) {
          skor.entities.MatchLineupPlayer.update(lp.id, {
            subbed_in_minute: parseInt(data.minute) || 0,
        event_second: data.event_second || 0,
          }).catch(() => null);
        }
      }

      // If sub_off — mark as subbed out on the lineup player record
      if (data.event_type === "sub_off" && data.player_id) {
        const lp = lineupPlayers.find(p => p.tournament_player_id === data.player_id);
        if (lp) {
          skor.entities.MatchLineupPlayer.update(lp.id, {
            subbed_out_minute: parseInt(data.minute) || 0,
        event_second: data.event_second || 0,
          }).catch(() => null);
        }
      }

      // Trigger backend stat sync — fire-and-forget (don't block UI)
      skor.functions.invoke("syncMatchEventStats", {
        tournament_id: tournamentId,
        match_id: match.id,
      }).catch(() => null);

      return created;
    },
    onSuccess: async (created, data) => {
      if (!created?._queued && data?.event_type === "goal" && data.team_id && (data.player_id || data.manual_player_name)) {
        const scorer = allPlayers.find((p) => p.id === data.player_id);
        setAssistFor({ team_id: data.team_id, scorer_id: data.player_id || "", scorer_name: scorer?.display_name || data.manual_player_name || "the scorer", minute: data.minute, event_second: data.event_second || 0 });
      }
      if (data?.event_type === "assist") { setAssistFor(null); }
      await invalidateMatchEventQueries(qc, match.id);
      qc.invalidateQueries({ queryKey: ["match", match.id] });
      qc.invalidateQueries({ queryKey: ["match-lineup-players", match.id] });
      // Invalidate leaderboard/player caches so competition pages refresh
      qc.invalidateQueries({ queryKey: ["tp", tournamentId] });
      qc.invalidateQueries({ queryKey: ["tournament-players", tournamentId] });
      qc.invalidateQueries({ queryKey: ["standings", tournamentId] });
      setSubWindow("new");
      setShowForm(false);
      setForm({ team_id: "", player_id: "", manual_player_name: "", manual_jersey: "", event_type: "goal", minute: "", related_player_id: "", unregistered_mode: false });
      toast.success(created?._queued ? "Event saved on this device. It will appear in the timeline after syncing." : "Event recorded!");
    },
    onError: (e) => toast.error(e?.message || "Failed to record event"),
  });

  const teamPlayers = form.team_id ? getTeamPlayers(form.team_id) : [];
  const hasLineup = lineups.length > 0 || lineupPlayers.length > 0;

  if (!isOrganizer) {
    return (
      <div className="text-center py-12">
        <p className="text-sm" style={{ color: "rgba(255,255,255,0.3)" }}>Live updates will appear here.</p>
      </div>
    );
  }

  if (match.status === "Scheduled") {
    return (
      <div className="text-center py-12 space-y-3">
        <div className="w-12 h-12 rounded-full mx-auto flex items-center justify-center" style={{ background: "rgba(191,254,0,0.1)" }}>
          <Play className="w-6 h-6 text-primary" />
        </div>
        <p className="font-heading text-xl text-white">Match hasn't started</p>
        <p className="text-sm" style={{ color: "rgba(255,255,255,0.35)" }}>Use the Kickoff button above to start the match.</p>
      </div>
    );
  }

  if (match.status === "Completed" && match.locked) {
    return (
      <div className="text-center py-12 space-y-3">
        <Lock className="w-10 h-10 mx-auto text-muted-foreground opacity-40" />
        <p className="font-heading text-xl text-white">Match Locked</p>
        <p className="text-sm" style={{ color: "rgba(255,255,255,0.35)" }}>Use "Reopen" to edit events.</p>
      </div>
    );
  }

  const assistOptions = assistFor ? getTeamPlayers(assistFor.team_id, "assist").filter((p) => p.id !== assistFor.scorer_id) : [];
  const saveAssist = (assisterId) => addEvent.mutate({
    team_id: assistFor.team_id, player_id: assisterId, related_player_id: assistFor.scorer_id, event_type: "assist",
    minute: assistFor.minute, event_second: assistFor.event_second, manual_player_name: "", manual_jersey: "", unregistered_mode: false,
  });

  return (
    <div className="space-y-4">
      {assistFor && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="assist-title">
          <div className="w-full max-w-md rounded-3xl border border-[#BFFE00]/30 bg-[#101812] p-4 text-white shadow-2xl">
            <p className="text-[10px] font-black uppercase tracking-[.16em] text-[#BFFE00]">Goal saved · {assistFor.minute}' · {assistFor.scorer_name}</p>
            <h3 id="assist-title" className="mt-1 text-lg font-black">Who assisted?</h3>
            {assistOptions.length === 0 ? <p className="mt-2 text-sm text-white/55">No teammates found in the lineup.</p> : (
              <div className="mt-3 grid max-h-64 grid-cols-3 gap-2 overflow-y-auto pr-1">
                {assistOptions.map((p) => (
                  <button key={p.id} type="button" disabled={addEvent.isPending} onClick={() => saveAssist(p.id)} className="min-h-12 rounded-xl bg-white/[.07] px-2 text-xs font-black leading-tight hover:bg-[#BFFE00] hover:text-black disabled:opacity-50">
                    {p.jersey_number != null && p.jersey_number !== "" ? `#${p.jersey_number} ` : ""}{String(p.display_name || "").split(" ").slice(-1)[0] || p.display_name}
                  </button>
                ))}
              </div>
            )}
            <button type="button" onClick={() => setAssistFor(null)} disabled={addEvent.isPending} className="mt-3 min-h-11 w-full rounded-xl bg-white/[.08] text-sm font-black">No assist</button>
          </div>
        </div>
      )}
      {queuedCount > 0 && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
          {queuedCount} event{queuedCount === 1 ? "" : "s"} waiting for internet connection. Keep this device open until they sync.
        </div>
      )}
      {/* Live scoreboard */}
      <div className="rounded-2xl p-4 text-center" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.07)" }}>
        <div className="flex items-center justify-center gap-4">
          <p className="font-heading text-lg text-white flex-1 text-right">{match.home_team_name}</p>
          <p className="font-heading text-4xl" style={{ color: "#BFFE00" }}>
            {match.home_score ?? 0} – {match.away_score ?? 0}
          </p>
          <p className="font-heading text-lg text-white flex-1 text-left">{match.away_team_name}</p>
        </div>
        {hasLineup && (
          <p className="text-[10px] mt-2 font-bold uppercase tracking-widest" style={{ color: "rgba(191,254,0,0.5)" }}>
            ✓ Using published lineup
          </p>
        )}
      </div>

      {/* Add event button / form */}
      {!showForm ? (
        <button onClick={() => {setForm(f=>({...f,...captureTime()}));setShowForm(true);}}
          className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-bold text-sm uppercase tracking-wider"
          style={{ background: "rgba(191,254,0,0.1)", border: "1px dashed rgba(191,254,0,0.3)", color: "#BFFE00" }}>
          <Plus className="w-5 h-5" /> Add Match Event · {clock.minute}:{String(clock.second).padStart(2,"0")}
        </button>
      ) : (
        <div className="rounded-2xl p-4 space-y-3" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.1)" }}>
          <p className="font-heading text-lg text-white">Record Event</p>

          <div className="grid grid-cols-2 gap-3">
            <Select value={form.team_id} onValueChange={v => setForm(f => ({ ...f, team_id: v, player_id: "", related_player_id: "" }))}>
              <SelectTrigger className="bg-secondary"><SelectValue placeholder="Team" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={match.home_team_id}>{match.home_team_name}</SelectItem>
                <SelectItem value={match.away_team_id}>{match.away_team_name}</SelectItem>
              </SelectContent>
            </Select>

            <Input type="number" placeholder="Minute" value={form.minute}
              onChange={e => setForm(f => ({ ...f, minute: e.target.value }))}
              className="bg-secondary" min="0" max="130" />
          </div>

          <p className="text-xs text-white/60">Enter when the event happened. Earlier events go into their own half without moving the live clock.</p>

          {/* Event type grid */}
          <div>
            <p className="text-xs mb-2" style={{ color: "rgba(255,255,255,0.4)" }}>Event Type</p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(EVENT_GROUPS).filter(([g]) => !(noKeeper && g === "Goalkeeping")).map(([, types]) =>
                types.map(t => (
                  <button key={t} onClick={() => setForm(f => ({ ...f, event_type: t, player_id: "", related_player_id: "" }))}
                    className="px-3 py-1.5 rounded-full text-xs font-bold transition-all"
                    style={{
                      background: form.event_type === t ? "#BFFE00" : "rgba(255,255,255,0.07)",
                      color: form.event_type === t ? "#0D1117" : "rgba(255,255,255,0.6)",
                    }}>
                    {EVENT_ICONS[t]} {t.replace(/_/g, " ")}
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Player selector — lineup-aware */}
          {!form.unregistered_mode ? (
            <div className="space-y-2">
              <Select
                value={form.player_id}
                onValueChange={v => setForm(f => ({ ...f, player_id: v, manual_player_name: "" }))}
                disabled={!form.team_id}
              >
                <SelectTrigger className="bg-secondary">
                  <SelectValue placeholder={
                    !form.team_id ? "Select team first"
                    : teamPlayers.length === 0 ? "No players registered for this team"
                    : `Select player (${teamPlayers.length} available)`
                  } />
                </SelectTrigger>
                <SelectContent>
                  {teamPlayers.map(p => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.jersey_number ? `#${p.jersey_number} ` : ""}
                      {p.display_name}
                      {p.position ? ` (${p.position.slice(0, 3)})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {form.team_id && (
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, unregistered_mode: true, player_id: "" }))}
                  className="text-xs underline underline-offset-2"
                  style={{ color: "rgba(191,254,0,0.6)" }}
                >
                  + Player not in the squad? Create match player
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2 rounded-xl p-3" style={{ background: "rgba(191,254,0,0.06)", border: "1px solid rgba(191,254,0,0.2)" }}>
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "rgba(191,254,0,0.8)" }}>Add player to this team</p>
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, unregistered_mode: false, manual_player_name: "", manual_jersey: "" }))}
                  className="text-xs text-muted-foreground hover:text-foreground underline"
                >
                  Pick from squad instead
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Input
                  placeholder="Player name *"
                  value={form.manual_player_name || ""}
                  onChange={e => setForm(f => ({ ...f, manual_player_name: e.target.value }))}
                  className="bg-secondary col-span-2"
                />
                <Input
                  placeholder="#Jersey"
                  type="number"
                  value={form.manual_jersey || ""}
                  onChange={e => setForm(f => ({ ...f, manual_jersey: e.target.value }))}
                  className="bg-secondary"
                  min="1" max="99"
                />
              </div>
              <p className="text-[11px]" style={{ color: "rgba(255,255,255,0.3)" }}>
                The player will receive a profile and be linked to this team's competition squad before the event is saved.
              </p>
            </div>
          )}

          {form.event_type==='substitution'&&match.football_rule_snapshot?.concussion_substitutions&&<label className="block text-sm text-white">Substitution type<select value={subProtocol} onChange={e=>setSubProtocol(e.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-white/20 bg-[#101820] p-3"><option value="normal">Normal</option><option value="concussion">Permanent concussion substitution</option><option value="opponent_concussion">Opponent concussion allowance</option></select></label>}
          {form.event_type==='substitution'&&subProtocol!=='normal'&&<label className="block text-sm text-white">Team decision and official notification<input required minLength={8} value={officialNote} onChange={e=>setOfficialNote(e.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-white/20 bg-[#101820] p-3"/><span className="text-xs text-white/60">Record the decision, not private medical details.</span></label>}
          {form.event_type==='goalkeeper_change'&&<label className="flex gap-3 text-sm text-white"><input required type="checkbox" checked={refereeInformed} onChange={e=>setRefereeInformed(e.target.checked)}/>The referee was informed. Select the on-field player taking over as goalkeeper. This does not use a substitution.</label>}
          {form.event_type==='substitution'&&<label className="block text-sm text-white">Substitution opportunity<select value={subWindow} onChange={e=>setSubWindow(e.target.value)} className="mt-2 min-h-11 w-full rounded-lg border border-white/20 bg-[#101820] p-3"><option value="new">New opportunity</option>{[...new Set(events.filter(e=>e.team_id===form.team_id&&e.event_type==='substitution'&&(e.metadata?.substitution_protocol||'normal')==='normal'&&e.metadata?.substitution_window_id&&String(e.minute)===String(form.minute)&&e.period===match.match_period).map(e=>e.metadata.substitution_window_id))].map((id,i)=><option key={id} value={id}>Same opportunity as change {i+1}</option>)}</select><span className="mt-1 block text-xs text-white/50">Select the incoming player above and the outgoing player below.</span></label>}
          {form.event_type==='substitution' && !lineupPlayers.some(p=>p.team_id===form.team_id) && <p role="alert" className="text-sm text-amber-200">Add this team's starting players and substitutes in Match setup before recording a substitution.</p>}
          {/* Related player for assists / subs */}
          {["substitution", "sub_on", "sub_off", "assist"].includes(form.event_type) && (
            <Select
              value={form.related_player_id}
              onValueChange={v => setForm(f => ({ ...f, related_player_id: v }))}
            >
              <SelectTrigger className="bg-secondary">
                <SelectValue placeholder={form.event_type === "assist" ? "Assisting player" : "Player leaving the field"} />
              </SelectTrigger>
              <SelectContent>
                {(lineupPlayers.filter(p => p.team_id === form.team_id).length > 0
                  ? lineupPlayers
                      .filter(p => p.team_id === form.team_id)
                      .filter(p => {
                        const key = p.tournament_player_id || p.id;
                        if (key === form.player_id || p.id === form.player_id) return false;
                        if (["sub_on","substitution"].includes(form.event_type)) {
                          // Partner is the player leaving the field.
                          return (p.is_starting || (p.is_substitute && p.subbed_in_minute != null)) && p.subbed_out_minute == null;
                        }
                        if (form.event_type === "sub_off") {
                          // Partner is the bench player entering the field.
                          return p.is_substitute && p.subbed_in_minute == null;
                        }
                        return true;
                      })
                      .map(p => ({ id: p.tournament_player_id || p.id, display_name: p.display_name, jersey_number: p.jersey_number }))
                  : allPlayers.filter(p => p.team_id === form.team_id && p.id !== form.player_id))
                  .map(p => (
                    <SelectItem key={p.id} value={p.id}>{p.jersey_number != null ? `#${p.jersey_number} ` : ''}{p.display_name}</SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )}

          <div className="flex gap-2">
            <Button
              onClick={() => addEvent.mutate(form)}
              disabled={form.minute==="" || addEvent.isPending || (form.unregistered_mode && !form.manual_player_name?.trim())}
              className="flex-1 gap-2"
            >
              <Zap className="w-4 h-4" /> {addEvent.isPending ? "Saving..." : "Record"}
            </Button>
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
          </div>
        </div>
      )}

      {/* Recent events preview */}
      {events.length > 0 && (
        <div className="space-y-1 mt-2">
          <p className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: "rgba(255,255,255,0.35)" }}>
            Recent Events
          </p>
          {[...events].sort((a, b) => (b.minute || 0) - (a.minute || 0)).slice(0, 5).map(ev => (
            <div key={ev.id} className="flex items-center gap-3 px-3 py-2 rounded-xl"
              style={{ background: "rgba(255,255,255,0.04)" }}>
              <span className="font-heading text-primary text-sm w-8">{ev.minute}'</span>
              <span>{EVENT_ICONS[ev.event_type] || "•"}</span>
              <span className="text-sm flex-1" style={{ color: "rgba(255,255,255,0.75)" }}>{ev.player_name}</span>
              <span className="text-xs" style={{ color: "rgba(255,255,255,0.3)" }}>{ev.event_type.replace(/_/g, " ")}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
