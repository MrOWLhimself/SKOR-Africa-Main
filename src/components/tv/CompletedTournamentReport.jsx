import { normalizeCompetitionWhatsApp } from "@/lib/competitionContact";
import {buildCompetitionRecap} from "@/lib/competitionRecap";
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchTournamentAwards } from "@/components/competition/OfficialAwardsEditor";
import { skor } from "@/api/skorClient";
import { toast } from "sonner";
import { Star, Shield, Target, Users, BarChart2,
  TrendingUp, BookOpen, Plus, Link as LinkIcon
} from "lucide-react";
import { isSuperAdmin } from "@/lib/permissionEngine";
import useCanManageTournament from "@/hooks/useCanManageTournament";

// ── helpers ──────────────────────────────────────────────────────────────────

function StatCard({ icon, label, value, sub, accent }) {
  return (
    <div className="rounded-2xl p-4" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.07)" }}>
      <div className="flex items-center gap-2 mb-2">
        <span style={{ color: accent || "#BFFE00" }}>{icon}</span>
        <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.35)" }}>{label}</p>
      </div>
      <p className="font-heading text-2xl text-white leading-none">{value ?? "—"}</p>
      {sub && <p className="text-xs mt-1" style={{ color: "rgba(255,255,255,0.4)" }}>{sub}</p>}
    </div>
  );
}

function SectionHead({ label }) {
  return (
    <p className="font-heading text-lg tracking-wider text-white mb-3">{label}</p>
  );
}

function parseOfficialAwards(text = "") {
  const source = String(text || "");
  const pick = (rx) => source.match(rx)?.[1]?.trim() || null;
  return {
    goldenBoot: pick(/Golden Boot:\s*([^.(]+?)(?:\s*\(|,|\.)/i),
    goldenBootGoals: Number(source.match(/Golden Boot:.*?(\d+)\s*goals?/i)?.[1] || 0) || null,
    goldenGlove: pick(/Golden Glove:\s*([^.(]+?)(?:\s*\(|,|\.)/i),
    cleanSheets: Number(source.match(/Golden Glove:.*?(\d+)\s*clean sheets?/i)?.[1] || 0) || null,
    mostAssists: pick(/Most Assists:\s*([^.(]+?)(?:\s*\(|,|\.)/i),
    mostAssistsCount: Number(source.match(/Most Assists:.*?(\d+)\s*assists?/i)?.[1] || 0) || null,
    playerOfTournament: pick(/Player of the Tournament:\s*([^.(]+?)(?:\s*\(|,|\.)/i),
  };
}

function PodiumRow({ rank, name, sub, emoji }) {
  const gold   = { bg: "rgba(255,215,0,0.08)",   border: "rgba(255,215,0,0.25)",   color: "#FFD700" };
  const silver = { bg: "rgba(192,192,192,0.06)",  border: "rgba(192,192,192,0.15)", color: "#C0C0C0" };
  const bronze = { bg: "rgba(205,127,50,0.06)",   border: "rgba(205,127,50,0.15)", color: "#CD7F32" };
  const theme = rank === 1 ? gold : rank === 2 ? silver : bronze;
  return (
    <div className="flex items-center gap-4 p-4 rounded-2xl mb-2"
      style={{ background: theme.bg, border: `1px solid ${theme.border}` }}>
      <span className="text-2xl">{emoji}</span>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-widest mb-0.5" style={{ color: theme.color }}>
          {rank === 1 ? "Champions" : rank === 2 ? "Runners-Up" : "Third Place"}
        </p>
        <p className="font-heading text-xl text-white">{name || "—"}</p>
        {sub && <p className="text-xs" style={{ color: "rgba(255,255,255,0.45)" }}>{sub}</p>}
      </div>
    </div>
  );
}

// ── KEY FIX: derive podium from knockout matches, not standings ───────────────
//
// Priority order for each position:
//   1. tournament field (winner_team_name etc.) — set when organiser declares result
//   2. Knockout Final match — home/away winner derived from score
//   3. Fallback to sorted standings (group stage) — only if no knockout data
//
function derivePodium(tournament,matches) {
  const recap=buildCompetitionRecap({tournament,matches,sport:tournament.sport||'Football'});
  return {championName:recap.champion,runnerUpName:recap.runner,thirdPlaceName:recap.third,finalMatch:recap.final,thirdPlaceMatch:matches.find(m=>/third.place/i.test(m.round_name||''))||null};
}

export default function CompletedTournamentReport({ tournament, matches, players, teams, standings, user }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [saving, setSaving]       = useState(false);
  const [converting, setConverting] = useState(false);
  const [savedToHistory, setSavedToHistory] = useState(false);
  const [declared, setDeclared]   = useState(!!tournament.winner_team_name);

  const canManage = useCanManageTournament(tournament?.id);
  const isOrganizer = !!user && !!tournament && (canManage || isSuperAdmin(user));

  // ── computed stats ─────────────────────────────────────────────────────────

  const completed = matches.filter(m => m.status === "Completed");

  // Goals — exclude penalty shootout goals from the count
  const totalGoals = completed.reduce((s, m) => {
    if (m.went_to_pens) {
      // Only count 90-min + ET goals, not penalties
      return s + (m.home_score || 0) + (m.away_score || 0);
    }
    return s + (m.home_score || 0) + (m.away_score || 0);
  }, 0);

  const avgGoals = completed.length
    ? (totalGoals / completed.length).toFixed(1)
    : "0";

  // --- PODIUM: use the fixed derivation function ---
  const { championName, runnerUpName, thirdPlaceName, finalMatch, thirdPlaceMatch } =
    derivePodium(tournament, matches, standings);

  // Player awards
  // Goals recorded without a scorer are not a player.
  const named = (p) => p && String(p.display_name || "").trim() && !/^(unknown|unnamed|no scorer|n\/a)/i.test(String(p.display_name).trim());
  const { data: officialList = [] } = useQuery({ queryKey: ["tournament-awards", tournament?.id], enabled: !!tournament?.id, queryFn: () => fetchTournamentAwards(tournament.id).catch(() => []) });
  const scorers   = [...players].filter(p => named(p) && (p.goals || 0) > 0).sort((a, b) => (b.goals || 0) - (a.goals || 0));
  const topScorer = scorers[0];
  const assisters = [...players].filter(p => named(p) && (p.assists || 0) > 0).sort((a, b) => (b.assists || 0) - (a.assists || 0));
  const topAssist = assisters[0];

  const mvp = [...players].sort((a, b) =>
    ((b.goals || 0) * 3 + (b.assists || 0) * 2) -
    ((a.goals || 0) * 3 + (a.assists || 0) * 2)
  )[0];

  const officialAwards = parseOfficialAwards(tournament?.awards || "");
  const officialTopScorer = officialAwards.goldenBoot || tournament?.top_scorer_name || topScorer?.display_name || null;
  const officialTopScorerGoals = officialAwards.goldenBootGoals || tournament?.top_scorer_goals || topScorer?.goals || null;
  const officialBestGK = officialAwards.goldenGlove || null;
  const officialMVP = officialAwards.playerOfTournament || null;

  // Team records — use ONLY knockout + all-stage standings (goals_for / goals_against)
  const sortedStandings = [...standings].sort((a, b) =>
    (b.points || 0) - (a.points || 0) ||
    (b.goal_difference || 0) - (a.goal_difference || 0)
  );

  const bestAttack  = [...standings].sort((a, b) => (b.goals_for  || 0) - (a.goals_for  || 0))[0];
  const bestDefense = [...standings].sort((a, b) => (a.goals_against || 0) - (b.goals_against || 0))[0];
  const mostWins    = [...standings].sort((a, b) => (b.won || 0) - (a.won || 0))[0];

  // Match records — across ALL stages
  const highestScoring = [...completed].sort((a, b) =>
    ((b.home_score || 0) + (b.away_score || 0)) -
    ((a.home_score || 0) + (a.away_score || 0))
  )[0];

  const biggestWin = [...completed].sort((a, b) =>
    Math.abs((b.home_score || 0) - (b.away_score || 0)) -
    Math.abs((a.home_score || 0) - (a.away_score || 0))
  )[0];

  const penaltyMatches = completed.filter(m => m.went_to_pens);

  // Discipline
  const totalYellows = players.reduce((s, p) => s + (p.yellow_cards || 0), 0);
  const totalReds    = players.reduce((s, p) => s + (p.red_cards    || 0), 0);

  // Fair play
  const teamCardMap = {};
  players.forEach(p => {
    if (!p.team_id) return;
    if (!teamCardMap[p.team_id]) teamCardMap[p.team_id] = { id: p.team_id, cards: 0 };
    teamCardMap[p.team_id].cards += (p.yellow_cards || 0) + (p.red_cards || 0) * 2;
  });
  const teamWithName = (id) =>
    teams.find(t => t.id === id)?.name ||
    standings.find(s => s.team_id === id)?.team_name;
  const playedTeamCards = Object.values(teamCardMap).filter(
    t => standings.find(s => s.team_id === t.id)?.played > 0
  );
  const fairPlayTeam = playedTeamCards.sort((a, b) => a.cards - b.cards)[0];

  // ── share to WhatsApp ──────────────────────────────────────────────────────

  const shareResult = () => {
    const url = `${window.location.origin}/tournament?id=${tournament.id}`;
    const topScorerLine = topScorer
      ? `\n⚽ Top Scorer: ${topScorer.display_name} (${topScorer.goals} goals)`
      : "";
    const runnerUpLine  = runnerUpName  ? `\n🥈 Runners-Up: ${runnerUpName}`  : "";
    const thirdLine     = thirdPlaceName ? `\n🥉 Third Place: ${thirdPlaceName}` : "";
    const message = `🏆 ${championName} are CHAMPIONS of ${tournament.name}!${runnerUpLine}${thirdLine}${topScorerLine}\n\nFollow the tournament: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank");
  };

  // ── declare official result ────────────────────────────────────────────────

  const handleDeclareResult = async () => {
    try {
      await skor.entities.Tournament.update(tournament.id, {
        champion_team_name:    championName,
        runner_up_team_name:   runnerUpName,
        third_place_team_name: thirdPlaceName,
        status: "Ended",
        registration_open: false,
        top_scorer_name: topScorer?.display_name || tournament.top_scorer_name || null,
        top_scorer_goals: topScorer?.goals || tournament.top_scorer_goals || 0,
      });
      if (tournament.season_id) {
        await skor.entities.Season.update(tournament.season_id, {
          status:                "Ended",
          champion_team_name:    championName,
          top_scorer_name:       topScorer?.display_name,
          top_scorer_goals:      topScorer?.goals || 0,
        }).catch(() => null);
      }
      qc.invalidateQueries({ queryKey: ["tournament-public"] });
      toast.success("Official result declared! Published to Hall of Fame.");
      setDeclared(true);
    } catch (e) {
      toast.error("Failed to declare result: " + e.message);
    }
  };

  // ── save to history ────────────────────────────────────────────────────────

  const handleSaveToHistory = async () => {
    setSaving(true);
    try {
      const year = tournament.start_date
        ? new Date(tournament.start_date).getFullYear()
        : new Date().getFullYear();

      if (tournament.competition_id) {
        await skor.entities.HistoricalSeason.create({
          competition_id:    tournament.competition_id,
          season_year:       year,
          season_label:      tournament.name,
          was_held:          true,
          champion_team:     championName,
          runner_up_team:    runnerUpName,
          third_place_team:  thirdPlaceName,
          top_scorer_name:   topScorer?.display_name,
          top_scorer_goals:  topScorer?.goals || 0,
          best_player_name:  mvp?.display_name,
          num_teams:         teams.length,
          matches_played:    completed.length,
          total_goals:       totalGoals,
          venue_name:        tournament.venue_name,
          venue_city:        tournament.location_city,
          detail_level:      "standard",
        });

        if (tournament.season_id) {
          await skor.entities.Season.update(tournament.season_id, {
            status:             "Ended",
            champion_team_name: championName,
            top_scorer_name:    topScorer?.display_name,
            top_scorer_goals:   topScorer?.goals || 0,
          }).catch(() => null);
        }

        toast.success("Saved to competition history!");
      } else {
        toast.info("Link to a Competition first to save full history. Use 'Convert to Competition'.");
      }

      await skor.entities.Tournament.update(tournament.id, { status: "Ended" });
      qc.invalidateQueries({ queryKey: ["tournament-public"] });
      setSavedToHistory(true);
    } catch (e) {
      toast.error("Save failed: " + e.message);
    } finally {
      setSaving(false);
    }
  };

  // ── convert to competition ─────────────────────────────────────────────────

  const handleConvertToCompetition = async () => {
    if (tournament.competition_id) {
      navigate(`/organizer/competition?id=${tournament.competition_id}`);
      return;
    }
    setConverting(true);
    try {
      const contact = window.prompt("Organiser WhatsApp number with country code", tournament.organizer_whatsapp || "");
      if (contact === null) return;
      const organizerWhatsApp = normalizeCompetitionWhatsApp(contact);
      const comp = await skor.entities.Competition.create({
        organizer_whatsapp: organizerWhatsApp,
        name:           tournament.name,
        sport:          tournament.sport,
        is_public:      tournament.is_public !== false,
        founded_year:   tournament.start_date
          ? new Date(tournament.start_date).getFullYear()
          : new Date().getFullYear(),
        logo_url:       tournament.banner_url || null,
        description:    tournament.description || null,
        location_city:  tournament.location_city || null,
        location_state: tournament.location_state || null,
      });

      await skor.entities.Tournament.update(tournament.id, {
        competition_id: comp.id,
      });

      qc.invalidateQueries({ queryKey: ["tournament-public"] });
      toast.success("Competition created! Redirecting...");
      navigate(`/organizer/competition?id=${comp.id}`);
    } catch (e) {
      toast.error("Conversion failed: " + e.message);
    } finally {
      setConverting(false);
    }
  };

  // ── render ─────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-8 pb-8">

      {/* Champion Banner */}
      <div className="text-center py-8 rounded-3xl relative overflow-hidden"
        style={{
          background: "linear-gradient(135deg, rgba(255,215,0,0.12) 0%, rgba(191,254,0,0.08) 100%)",
          border: "1px solid rgba(255,215,0,0.2)"
        }}>
        <div className="text-5xl mb-3">🏆</div>
        <p className="text-xs font-bold uppercase tracking-widest mb-1"
          style={{ color: "rgba(255,215,0,0.6)" }}>TOURNAMENT CHAMPIONS</p>
        <p className="font-heading text-4xl text-white mb-1">{championName || "—"}</p>
        <p className="text-sm" style={{ color: "rgba(255,255,255,0.4)" }}>
          {tournament.name} · {tournament.sport}
        </p>
      </div>

      {/* Podium — now correctly derived from knockout data */}
      <div>
        <SectionHead label="FINAL STANDINGS" />
        <PodiumRow rank={1} name={championName}    emoji="🥇" />
        <PodiumRow rank={2} name={runnerUpName}    emoji="🥈" />
        {thirdPlaceName && (
          <PodiumRow rank={3} name={thirdPlaceName} emoji="🥉" />
        )}
      </div>

      {/* Final Match Result */}
      {finalMatch && (
        <div>
          <SectionHead label="FINAL MATCH" />
          <div className="rounded-2xl p-5"
            style={{ background: "#161B22", border: "1px solid rgba(255,215,0,0.15)" }}>
            <p className="text-[10px] font-bold uppercase tracking-widest mb-3"
              style={{ color: "rgba(255,215,0,0.5)" }}>THE FINAL</p>
            <div className="flex items-center justify-between gap-2">
              <p className="font-heading text-lg text-white flex-1">{finalMatch.home_team_name}</p>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-heading text-3xl text-white">{finalMatch.home_score ?? "—"}</span>
                <span className="text-sm" style={{ color: "rgba(255,255,255,0.3)" }}>–</span>
                <span className="font-heading text-3xl text-white">{finalMatch.away_score ?? "—"}</span>
                {finalMatch.went_to_pens && (
                  <span className="text-xs px-2 py-0.5 rounded-full"
                    style={{ background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.5)" }}>
                    ({finalMatch.home_score_pens}–{finalMatch.away_score_pens} pens)
                  </span>
                )}
              </div>
              <p className="font-heading text-lg text-white flex-1 text-right">{finalMatch.away_team_name}</p>
            </div>
            {finalMatch.went_to_et && !finalMatch.went_to_pens && (
              <p className="text-center text-xs mt-2" style={{ color: "rgba(255,255,255,0.4)" }}>
                After Extra Time
              </p>
            )}
          </div>
        </div>
      )}

      {/* Third-place match */}
      {thirdPlaceMatch && (
        <div>
          <SectionHead label="THIRD PLACE PLAYOFF" />
          <div className="rounded-2xl p-4"
            style={{ background: "#161B22", border: "1px solid rgba(205,127,50,0.15)" }}>
            <div className="flex items-center justify-between gap-2">
              <p className="font-heading text-base text-white flex-1">{thirdPlaceMatch.home_team_name}</p>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-heading text-2xl text-white">{thirdPlaceMatch.home_score ?? "—"}</span>
                <span className="text-sm" style={{ color: "rgba(255,255,255,0.3)" }}>–</span>
                <span className="font-heading text-2xl text-white">{thirdPlaceMatch.away_score ?? "—"}</span>
              </div>
              <p className="font-heading text-base text-white flex-1 text-right">{thirdPlaceMatch.away_team_name}</p>
            </div>
          </div>
        </div>
      )}

      {/* Tournament Stats */}
      <div>
        <SectionHead label="TOURNAMENT STATISTICS" />
        <div className="grid grid-cols-2 gap-3">
          <StatCard icon={<Users className="w-4 h-4" />}    label="Total Teams"       value={teams.length} />
          <StatCard icon={<BarChart2 className="w-4 h-4" />} label="Matches Played"    value={completed.length} />
          <StatCard icon={<Target className="w-4 h-4" />}    label="Total Goals"       value={totalGoals} />
          <StatCard icon={<TrendingUp className="w-4 h-4" />} label="Avg Goals/Match"  value={avgGoals} />
          <StatCard icon={<span>🟨</span>}                   label="Yellow Cards"      value={totalYellows} />
          <StatCard icon={<span>🟥</span>}                   label="Red Cards"         value={totalReds} />
          <StatCard icon={<span>⚽</span>}                   label="Penalty Shootouts" value={penaltyMatches.length} />
          <StatCard icon={<Shield className="w-4 h-4" />}    label="Fair Play Team"
            value={fairPlayTeam ? teamWithName(fairPlayTeam.id) : "—"}
            sub={fairPlayTeam ? `${fairPlayTeam.cards} card pts` : null} />
        </div>
      </div>

      {/* Individual Awards */}
      <div>
        <SectionHead label="INDIVIDUAL AWARDS" />
        <div className="space-y-2">
          {(officialList.length ? officialList.map((a) => ({ emoji: a.award_key === "golden_boot" ? "👟" : a.award_key === "best_goalkeeper" ? "🧤" : a.award_key === "player_of_tournament" ? "⭐" : a.award_key === "most_assists" ? "🎯" : "🏅", label: a.label, name: a.team_name ? `${a.player_name} · ${a.team_name}` : a.player_name, value: a.value_text })) : tournament?.awards ? [
            { emoji: "👟", label: "Golden Boot", name: officialTopScorer, value: officialTopScorerGoals ? `${officialTopScorerGoals} goals` : null },
            { emoji: "🧤", label: "Golden Glove", name: officialBestGK, value: officialAwards.cleanSheets ? `${officialAwards.cleanSheets} clean sheets` : null },
            { emoji: "⭐", label: "Player of the Tournament", name: officialMVP, value: null },
            { emoji: "🎯", label: "Most Assists", name: officialAwards.mostAssists, value: officialAwards.mostAssistsCount != null ? `${officialAwards.mostAssistsCount} assists` : null },
          ] : [
            { emoji: "👟", label: "Leading goal scorer (statistics)", name: topScorer?.display_name, value: topScorer ? `${topScorer.goals} goals` : null },
            { emoji: "🎯", label: "Leading assists (statistics)", name: topAssist?.display_name, value: topAssist ? `${topAssist.assists} assists` : null },
            
            
          ]).filter(({ name }) => name).map(({ emoji, label, name, value }) => (
            <div key={label} className="flex items-center gap-4 p-4 rounded-2xl"
              style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
              <span className="text-2xl">{emoji}</span>
              <div className="flex-1">
                <p className="text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: "rgba(255,255,255,0.35)" }}>{label}</p>
                <p className="font-semibold text-white mt-0.5">{name || "—"}</p>
              </div>
              {value && (
                <span className="text-sm font-heading" style={{ color: "#BFFE00" }}>{value}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Team Awards */}
      <div>
        <SectionHead label="TEAM AWARDS" />
        <div className="space-y-2">
          {[
            { emoji: "⚔️", label: "Best Attacking Team",  name: bestAttack?.team_name,  value: bestAttack  ? `${bestAttack.goals_for} goals`      : null },
            { emoji: "🛡️", label: "Best Defensive Team", name: bestDefense?.team_name, value: bestDefense ? `${bestDefense.goals_against} conceded` : null },
            { emoji: "🔥", label: "Most Wins",            name: mostWins?.team_name,    value: mostWins    ? `${mostWins.won} wins`                 : null },
          ].map(({ emoji, label, name, value }) => (
            <div key={label} className="flex items-center gap-4 p-4 rounded-2xl"
              style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
              <span className="text-2xl">{emoji}</span>
              <div className="flex-1">
                <p className="text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: "rgba(255,255,255,0.35)" }}>{label}</p>
                <p className="font-semibold text-white mt-0.5">{name || "—"}</p>
              </div>
              {value && (
                <span className="text-sm font-heading" style={{ color: "#BFFE00" }}>{value}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Match Records */}
      <div>
        <SectionHead label="MATCH RECORDS" />
        <div className="space-y-2">
          {highestScoring && (
            <div className="p-4 rounded-2xl" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
              <p className="text-[10px] font-bold uppercase tracking-widest mb-1"
                style={{ color: "rgba(255,255,255,0.35)" }}>🎆 Highest Scoring Match</p>
              <p className="font-semibold text-white">
                {highestScoring.home_team_name} {highestScoring.home_score}–{highestScoring.away_score} {highestScoring.away_team_name}
              </p>
              <p className="text-xs mt-0.5" style={{ color: "#BFFE00" }}>
                {(highestScoring.home_score || 0) + (highestScoring.away_score || 0)} goals
              </p>
            </div>
          )}
          {biggestWin && (
            <div className="p-4 rounded-2xl" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
              <p className="text-[10px] font-bold uppercase tracking-widest mb-1"
                style={{ color: "rgba(255,255,255,0.35)" }}>💥 Biggest Win</p>
              <p className="font-semibold text-white">
                {biggestWin.home_team_name} {biggestWin.home_score}–{biggestWin.away_score} {biggestWin.away_team_name}
              </p>
              <p className="text-xs mt-0.5" style={{ color: "#BFFE00" }}>
                {Math.abs((biggestWin.home_score || 0) - (biggestWin.away_score || 0))} goal margin
              </p>
            </div>
          )}
          {penaltyMatches.length > 0 && (
            <div className="p-4 rounded-2xl" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
              <p className="text-[10px] font-bold uppercase tracking-widest mb-1"
                style={{ color: "rgba(255,255,255,0.35)" }}>🎯 Penalty Shootouts</p>
              <div className="space-y-1 mt-1">
                {penaltyMatches.map(m => (
                  <p key={m.id} className="text-sm text-white">
                    {m.home_team_name} vs {m.away_team_name}
                    <span className="text-xs ml-2" style={{ color: "rgba(255,255,255,0.4)" }}>
                      ({m.home_score_pens}–{m.away_score_pens} pens)
                    </span>
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Organizer Actions */}
      {isOrganizer && (
        <div className="space-y-3 pt-2">
          <p className="font-heading text-lg tracking-wider text-white">ORGANIZER ACTIONS</p>

          {/* Share to WhatsApp */}
          <button onClick={shareResult}
            className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-heading text-lg tracking-wider uppercase"
            style={{ background: "rgba(37,211,102,0.12)", border: "1px solid rgba(37,211,102,0.25)", color: "#25D366" }}>
            📲 Share Results on WhatsApp
          </button>

          {/* Declare official result */}
          {!declared ? (
            <button onClick={handleDeclareResult}
              className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-heading text-lg tracking-wider uppercase"
              style={{ background: "#BFFE00", color: "#0D1117" }}>
              <Star className="w-5 h-5" /> Declare Official Result
            </button>
          ) : (
            <>
              <div className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl"
                style={{ background: "rgba(191,254,0,0.1)", border: "1px solid rgba(191,254,0,0.3)", color: "#BFFE00" }}>
                ✅ Official Result Declared
              </div>
              <p className="text-center text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>
                Published to Hall of Fame, club records and player profiles.
              </p>
              <button onClick={() => navigate(`/tournament?id=${tournament.id}`)}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl font-semibold text-sm"
                style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)", color: "#fff" }}>
                View Tournament Page →
              </button>
            </>
          )}

          {/* Save to History */}
          {!savedToHistory ? (
            <button onClick={handleSaveToHistory} disabled={saving}
              className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-heading text-lg tracking-wider uppercase disabled:opacity-60"
              style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)", color: "#fff" }}>
              <BookOpen className="w-5 h-5" />
              {saving ? "Saving..." : "Save to Competition History"}
            </button>
          ) : (
            <div className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl"
              style={{ background: "rgba(191,254,0,0.1)", border: "1px solid rgba(191,254,0,0.3)", color: "#BFFE00" }}>
              ✅ Saved to History
            </div>
          )}

          {/* Convert / View Competition */}
          <button onClick={handleConvertToCompetition} disabled={converting}
            className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-heading text-lg tracking-wider uppercase disabled:opacity-60"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.7)" }}>
            {converting ? "Creating..." : tournament.competition_id ? (
              <><LinkIcon className="w-5 h-5" /> View Competition</>
            ) : (
              <><Plus className="w-5 h-5" /> Convert to Competition</>
            )}
          </button>

          {tournament.competition_id && (
            <button onClick={() => navigate(`/organizer/competition?id=${tournament.competition_id}`)}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl font-semibold text-sm"
              style={{ background: "rgba(191,254,0,0.08)", border: "1px dashed rgba(191,254,0,0.3)", color: "#BFFE00" }}>
              <Plus className="w-4 h-4" /> Create New Season
            </button>
          )}
        </div>
      )}
    </div>
  );
}
