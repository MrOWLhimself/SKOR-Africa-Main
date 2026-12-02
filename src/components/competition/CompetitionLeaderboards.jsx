import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Trophy, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { getTournamentPlayerLedger } from '@/lib/tournamentPlayerLedger';

const TABS = [
  { id: "top_scorers", label: "Top Scorers", icon: "⚽" },
  { id: "assists", label: "Assists", icon: "🅰️" },
  { id: "cards", label: "Cards", icon: "🟨" },
  { id: "clean_sheets", label: "Clean Sheets", icon: "🧤" },
  { id: "motm", label: "MOTM", icon: "⭐" },
  { id: "all", label: "All Players", icon: "👥" },
];

function PlayerRow({ rank, player, stat, subStat, subLabel, badge }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/20 transition-colors border-b border-border/30 last:border-0">
      <span className={`w-7 text-center font-heading text-sm shrink-0 ${rank <= 3 ? "text-primary" : "text-muted-foreground"}`}>
        {rank <= 3 ? ["🥇", "🥈", "🥉"][rank - 1] : rank}
      </span>
      <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-bold overflow-hidden shrink-0">
        {player.photo_url
          ? <img src={player.photo_url} alt={player.display_name} className="w-full h-full object-cover" />
          : (player.display_name || "P")[0]
        }
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm truncate">{player.display_name || "Unknown Player"}</p>
        <p className="text-xs text-muted-foreground truncate">{player.team_name || player.club_name || "—"}</p>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {badge}
        <div className="text-right">
          <p className="font-heading text-lg text-primary leading-none">{stat}</p>
          {subStat != null && <p className="text-[10px] text-muted-foreground">{subLabel}: {subStat}</p>}
        </div>
      </div>
    </div>
  );
}

function CardBadge({ yellow, red }) {
  return (
    <div className="flex gap-1 items-center">
      {yellow > 0 && <span className="flex items-center gap-0.5 text-xs font-bold bg-yellow-500/10 text-yellow-400 px-1.5 py-0.5 rounded">🟨{yellow}</span>}
      {red > 0 && <span className="flex items-center gap-0.5 text-xs font-bold bg-red-500/10 text-red-400 px-1.5 py-0.5 rounded">🟥{red}</span>}
    </div>
  );
}

export default function CompetitionLeaderboards({ tournamentIds = [], competitionId }) {
  const [activeTab, setActiveTab] = useState("top_scorers");
  const [rebuilding, setRebuilding] = useState(false);

  // Fetch players for all tournament IDs in this competition
  const { data: allPlayers = [], refetch, isLoading } = useQuery({
    queryKey: ["competition-leaderboard-players", tournamentIds.join(",")],
    queryFn: async () => {
      if (!tournamentIds.length) return [];
      const groups = await Promise.all(
        tournamentIds.slice(0, 10).map(id =>
          skor.entities.TournamentPlayer.filter({ tournament_id: id }, "-goals", 500).catch(() => [])
        )
      );
      return groups.flat();
    },
    enabled: tournamentIds.length > 0,
    refetchInterval: 30000, // auto-refresh every 30s
    staleTime: 15000,
  });
  const { data: ledgerPlayers = [], refetch: refetchLedger } = useQuery({
    queryKey: ['competition-ledger-players', tournamentIds.join(',')],
    enabled: tournamentIds.length > 0,
    queryFn: async () => (await Promise.all(tournamentIds.map(getTournamentPlayerLedger))).flat(),
  });

  // Deduplicate by player identity — aggregate stats across seasons
  const aggregated = useMemo(() => {
    const map = new Map();
    const details = new Map(allPlayers.filter(p => p.profile_id).map(p => [p.profile_id, p]));
    for (const stats of ledgerPlayers) {
      const key = stats.profile_id || stats.id;
      const p = { ...(details.get(stats.profile_id) || {}), ...stats };
      if (!map.has(key)) {
        map.set(key, {
          ...p,
          goals: 0, assists: 0,
          yellow_cards: 0, red_cards: 0,
          own_goals: 0, clean_sheets: 0,
          motm_awards: 0, appearances: 0,
        });
      }
      const entry = map.get(key);
      entry.goals += Number(p.goals || 0);
      entry.assists += Number(p.assists || 0);
      entry.yellow_cards += Number(p.yellow_cards || 0);
      entry.red_cards += Number(p.red_cards || 0);
      entry.own_goals += Number(p.own_goals || 0);
      entry.clean_sheets += Number(p.clean_sheets || 0);
      entry.motm_awards += Number(p.motm_awards || 0);
      entry.appearances += Number(p.appearances || 0);
    }
    return [...map.values()];
  }, [allPlayers, ledgerPlayers]);

  const topScorers = useMemo(() =>
    [...aggregated].filter(p => p.goals > 0).sort((a, b) => b.goals - a.goals || b.assists - a.assists).slice(0, 30),
    [aggregated]
  );

  const topAssists = useMemo(() =>
    [...aggregated].filter(p => p.assists > 0).sort((a, b) => b.assists - a.assists || b.goals - a.goals).slice(0, 30),
    [aggregated]
  );

  const mostCards = useMemo(() =>
    [...aggregated]
      .filter(p => (p.yellow_cards || 0) + (p.red_cards || 0) > 0)
      .sort((a, b) => {
        const totalA = Number(a.yellow_cards || 0) + Number(a.red_cards || 0) * 2;
        const totalB = Number(b.yellow_cards || 0) + Number(b.red_cards || 0) * 2;
        return totalB - totalA;
      })
      .slice(0, 30),
    [aggregated]
  );

  const cleanSheets = useMemo(() =>
    [...aggregated].filter(p => p.clean_sheets > 0).sort((a, b) => b.clean_sheets - a.clean_sheets).slice(0, 30),
    [aggregated]
  );

  const motmLeaders = useMemo(() =>
    [...aggregated].filter(p => p.motm_awards > 0).sort((a, b) => b.motm_awards - a.motm_awards || b.goals - a.goals).slice(0, 30),
    [aggregated]
  );

  const handleRebuild = async () => {
    setRebuilding(true);
    try {
      await Promise.all([refetch(), refetchLedger()]);
      toast.success("Match-backed statistics refreshed.");
    } catch (e) {
      toast.error("Rebuild failed: " + e.message);
    }
    setRebuilding(false);
  };

  if (!tournamentIds.length) {
    return (
      <div className="text-center py-12 bg-card rounded-xl border border-border/50">
        <Trophy className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
        <p className="text-muted-foreground">No seasons found for this competition.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header + Rebuild button */}
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-xl">COMPETITION LEADERBOARDS</h2>
        <div className="flex gap-2">
        <Link to={`/records/motm?competition=${competitionId || ""}`}><Button variant="outline" size="sm">⭐ MOTM Records</Button></Link>
        <Button
          variant="outline"
          size="sm"
          className="gap-2 border-border"
          onClick={handleRebuild}
          disabled={rebuilding}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? "animate-spin" : ""}`} />
          {rebuilding ? "Refreshing..." : "Refresh Stats"}
        </Button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-card border border-border/50 rounded-xl p-3 text-center">
          <p className="font-heading text-2xl text-primary">{topScorers[0]?.goals || 0}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Top scorer goals</p>
          <p className="text-xs font-medium mt-0.5 truncate">{topScorers[0]?.display_name || "—"}</p>
        </div>
        <div className="bg-card border border-border/50 rounded-xl p-3 text-center">
          <p className="font-heading text-2xl text-blue-400">{topAssists[0]?.assists || 0}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Most assists</p>
          <p className="text-xs font-medium mt-0.5 truncate">{topAssists[0]?.display_name || "—"}</p>
        </div>
        <div className="bg-card border border-border/50 rounded-xl p-3 text-center">
          <p className="font-heading text-2xl text-yellow-400">{aggregated.reduce((s, p) => s + Number(p.yellow_cards || 0), 0)}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Yellow cards total</p>
        </div>
        <div className="bg-card border border-border/50 rounded-xl p-3 text-center">
          <p className="font-heading text-2xl text-red-400">{aggregated.reduce((s, p) => s + Number(p.red_cards || 0), 0)}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Red cards total</p>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 overflow-x-auto border-b border-border/50 pb-0">
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${
              activeTab === tab.id
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <span>{tab.icon}</span> {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="bg-card border border-border/50 rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="py-12 text-center text-muted-foreground">Loading stats...</div>
        ) : (
          <>
            {/* TOP SCORERS */}
            {activeTab === "top_scorers" && (
              topScorers.length === 0
                ? <EmptyState label="No goals recorded yet" />
                : topScorers.map((p, i) => (
                  <PlayerRow key={p.id || i} rank={i + 1} player={p}
                    stat={p.goals} subStat={p.assists} subLabel="Assists" />
                ))
            )}

            {/* ASSISTS */}
            {activeTab === "assists" && (
              topAssists.length === 0
                ? <EmptyState label="No assists recorded yet" />
                : topAssists.map((p, i) => (
                  <PlayerRow key={p.id || i} rank={i + 1} player={p}
                    stat={p.assists} subStat={p.goals} subLabel="Goals" />
                ))
            )}

            {/* CARDS */}
            {activeTab === "cards" && (
              mostCards.length === 0
                ? <EmptyState label="No cards recorded yet" />
                : mostCards.map((p, i) => (
                  <PlayerRow
                    key={p.id || i} rank={i + 1} player={p}
                    stat={Number(p.yellow_cards || 0) + Number(p.red_cards || 0)}
                    badge={<CardBadge yellow={p.yellow_cards || 0} red={p.red_cards || 0} />}
                  />
                ))
            )}

            {/* CLEAN SHEETS */}
            {activeTab === "clean_sheets" && (
              cleanSheets.length === 0
                ? <EmptyState label="No clean sheets recorded yet" />
                : cleanSheets.map((p, i) => (
                  <PlayerRow key={p.id || i} rank={i + 1} player={p}
                    stat={p.clean_sheets} />
                ))
            )}

            {/* MAN OF THE MATCH */}
            {activeTab === "motm" && (
              motmLeaders.length === 0
                ? <EmptyState label="No Man of the Match awards recorded yet" />
                : motmLeaders.map((p, i) => (
                  <PlayerRow key={p.id || i} rank={i + 1} player={p}
                    stat={p.motm_awards} subStat={p.goals} subLabel="Goals" badge={<span className="text-yellow-400">⭐</span>} />
                ))
            )}

            {/* ALL PLAYERS */}
            {activeTab === "all" && (
              aggregated.length === 0
                ? <EmptyState label="No players registered yet" />
                : [...aggregated]
                    .sort((a, b) => b.goals - a.goals || b.assists - a.assists)
                    .map((p, i) => (
                      <div key={p.id || i} className="flex items-center gap-3 px-4 py-2.5 hover:bg-secondary/20 transition-colors border-b border-border/30 last:border-0">
                        <span className="text-xs text-muted-foreground w-6 text-center shrink-0">{i + 1}</span>
                        <div className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center text-xs font-bold shrink-0">
                          {(p.display_name || "P")[0]}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{p.display_name}</p>
                          <p className="text-xs text-muted-foreground truncate">{p.team_name || p.club_name || "—"}</p>
                        </div>
                        <div className="flex gap-3 shrink-0 text-xs text-center">
                          <div><p className="font-heading text-sm text-primary">{p.goals || 0}</p><p className="text-muted-foreground">G</p></div>
                          <div><p className="font-heading text-sm">{p.assists || 0}</p><p className="text-muted-foreground">A</p></div>
                          <div><p className="font-heading text-sm text-yellow-400">{p.yellow_cards || 0}</p><p className="text-muted-foreground">YC</p></div>
                          <div><p className="font-heading text-sm text-red-400">{p.red_cards || 0}</p><p className="text-muted-foreground">RC</p></div>
                        </div>
                      </div>
                    ))
            )}
          </>
        )}
      </div>
    </div>
  );
}

function EmptyState({ label }) {
  return (
    <div className="py-12 text-center text-muted-foreground text-sm">{label}</div>
  );
}
