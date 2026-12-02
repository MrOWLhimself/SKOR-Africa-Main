import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { getPlayerMatchRecords, calculatePlayerMatchStats } from '@/lib/playerMatchStats';


export default function PlayerStats({ profile, tournamentPlayers = [], tournamentMode = false }) {
  const profileId = profile?.id;
  const tpIds = tournamentPlayers.map(tp => tp.id);
  // Canonical player-per-match ledger. This is the only source allowed to
  // count appearances because registration and event counts are not lineups.
  const { data: matchRecords = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["canonical-player-match-records", profileId],
    queryFn: () => getPlayerMatchRecords(profileId),
    enabled: !!profileId,
    staleTime: 30000,
  });

  // ── MOTM awards: authoritative match-award ledger ─────────────────────────
  const { data: motmAwards = [] } = useQuery({
    queryKey: ["player-motm-awards", profileId, tpIds.join(",")],
    queryFn: async () => {
      const chunks = [];
      if (profileId) {
        const { data } = await skor.supabase.from("match_player_awards").select("id,match_id,tournament_id,tournament_player_id,profile_id,player_name,team_name,awarded_at,is_verified").eq("award_type", "motm").eq("profile_id", profileId).eq("is_verified", true);
        chunks.push(...(data || []));
      }
      if (tpIds.length) {
        const {data,error}=await skor.supabase.from("match_player_awards").select("id,match_id,tournament_id,tournament_player_id,profile_id,player_name,team_name,awarded_at,is_verified").eq("award_type","motm").in("tournament_player_id",tpIds).eq("is_verified",true);
        if(error) throw error;
        chunks.push(...(data||[]));
      }
      const seen = new Set();
      return chunks.filter(a => { if (seen.has(a.match_id)) return false; seen.add(a.match_id); return true; });
    },
    enabled: !!profileId || tpIds.length > 0,
    staleTime: 30000,
  });

  const { goals, assists, yellowCards, redCards, appearances, saves, ownGoals } =
    calculatePlayerMatchStats(matchRecords, tournamentMode ? tournamentPlayers[0]?.tournament_id : null);
  const source = 'match_records';

  const goalsPerGame = appearances > 0 ? (goals / appearances).toFixed(2) : "0";
  let motmCount = tournamentMode
    ? motmAwards.filter(a => tpIds.includes(a.tournament_player_id)).length
    : motmAwards.length;

  for (const season of matchRecords.seasonStatistics || []) {
    if (season.statistics_source !== 'official_season_snapshot' || (tournamentMode && season.tournament_id !== tournamentPlayers[0]?.tournament_id)) continue;
    motmCount += Number(season.motm_awards || 0) - motmAwards.filter(award => award.tournament_id === season.tournament_id).length;
  }

  if (isLoading) return <p role="status" className="rounded-2xl border border-white/10 p-5 text-white/60">Loading match statistics...</p>;
  if (isError) return <div role="alert" className="rounded-2xl border border-white/10 p-5"><p>Match statistics could not be loaded.</p><button onClick={()=>refetch()} className="mt-3 min-h-11 text-primary">Try again</button></div>;
  const topStats = [
    { label: "Matches", value: appearances, icon: "⚽", accent: false },
    { label: "Goals", value: goals, icon: "🎯", accent: true },
    { label: "Assists", value: assists, icon: "⚡", accent: false },
    { label: "MOTM", value: motmCount, icon: "⭐", accent: false },
  ];

  const bottomStats = [
    { label: "Goals/Game", value: goalsPerGame, icon: "📊" },
    { label: "Yellow", value: yellowCards, icon: "🟨" },
    { label: "Red", value: redCards, icon: "🟥" },
    ...(saves > 0 ? [{ label: "Saves", value: saves, icon: "🧤" }] : []),
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-heading text-2xl text-white flex items-center gap-2">
          <span className="w-1 h-6 bg-[#BFFE00] rounded-full inline-block" />
          {tournamentMode ? "TOURNAMENT STATS" : "CAREER STATS"}
        </h2>
        {!tournamentMode && source === "events" && (
          <span className="text-[10px] font-bold px-2 py-1 rounded-full uppercase tracking-wider"
            style={{ background: "rgba(191,254,0,0.1)", color: "#BFFE00" }}>
            Live from matches
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
        {topStats.map(({ label, value, icon, accent }) => (
          <div key={label}
            className={`p-5 rounded-2xl border text-center relative overflow-hidden ${accent ? "bg-[#BFFE00]/10 border-[#BFFE00]/30" : "bg-white/5 border-white/10"}`}>
            <div className="text-2xl mb-1">{icon}</div>
            <div className={`font-heading text-4xl ${accent ? "text-[#BFFE00]" : "text-white"}`}>{value}</div>
            <div className="text-xs text-white/40 mt-1 tracking-widest uppercase">{label}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {bottomStats.map(({ label, value, icon }) => (
          <div key={label} className="p-4 rounded-xl bg-white/5 border border-white/10 flex items-center gap-4">
            <span className="text-xl">{icon}</span>
            <div>
              <div className="font-heading text-2xl text-white">{value}</div>
              <div className="text-xs text-white/40 tracking-widest uppercase">{label}</div>
            </div>
          </div>
        ))}
      </div>
      {ownGoals > 0 && (
        <p className="text-xs text-white/30 mt-3">
          Includes {ownGoals} own goal{ownGoals > 1 ? "s" : ""}
        </p>
      )}
    </div>
  );
}
