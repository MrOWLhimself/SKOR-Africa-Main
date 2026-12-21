const INACTIVE = new Set(["rejected", "removed", "withdrawn", "transferred", "deleted"]);
const approved = (t) => ["approved", "confirmed"].includes(String(t?.registration_status || "").toLowerCase());

/** Pure helper (unit-tested): approved teams that have no active registered players. */
export function teamsWithoutSquad(teams = [], players = [], { requireApproved = true } = {}) {
  const counts = new Map();
  for (const p of players || []) {
    if (!p?.team_id) continue;
    if (INACTIVE.has(String(p.status || "").toLowerCase()) || INACTIVE.has(String(p.registration_status || "").toLowerCase())) continue;
    counts.set(p.team_id, (counts.get(p.team_id) || 0) + 1);
  }
  return (teams || []).filter((t) => (!requireApproved || approved(t)) && !counts.get(t.id)).map((t) => ({ id: t.id, name: t.name }));
}
