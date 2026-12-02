// Backend function stub — real implementation is in /functions/syncClubDatabase.js (Deno)
// Call this via: skor.functions.invoke("syncClubDatabase", { action }) — action: "report" | "cleanup"
// Admin only. Reports or cleans up orphaned TeamPlayer/Team/ClubClaim records with invalid club_id references.
export default async function syncClubDatabase() {
  throw new Error("Call via skor.functions.invoke('syncClubDatabase', { action }) — Admin only backend function.");
}