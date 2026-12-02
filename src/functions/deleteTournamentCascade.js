// Backend function stub — real implementation is in /functions/deleteTournamentCascade.js (Deno)
// Call this via: skor.functions.invoke("deleteTournamentCascade", { tournament_id, dry_run })
// Admin only. Deletes tournament + all connected records (matches, events, teams, players, standings, etc).
// Pass dry_run: true to preview what would be deleted without deleting anything.
export default async function deleteTournamentCascade() {
  throw new Error("Call via skor.functions.invoke('deleteTournamentCascade', { tournament_id, dry_run }) — Admin only backend function.");
}