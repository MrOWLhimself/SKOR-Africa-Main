// Backend function stub — real implementation is in /functions/rebuildTournamentStats.js (Deno)
// Call this via: skor.functions.invoke("rebuildTournamentStats", { tournament_id })
// Admin only. Rebuilds match scores from MatchEvent records, standings, group table, player stats, leaderboard.
// Returns a repair report: { fixed_matches, fixed_standings, fixed_player_stats, orphan_events, errors }
export default async function rebuildTournamentStats() {
  throw new Error("Call via skor.functions.invoke('rebuildTournamentStats', { tournament_id }) — Admin only backend function.");
}