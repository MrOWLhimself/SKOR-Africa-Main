// Fuzzy "did you mean" for typed scorer names on the match desk.
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();

/** Squad players sharing a name part (3+ letters, prefix match) with the typed name; best first, max 4. */
export function similarSquadPlayers(typed, squad = [], limit = 4) {
  const parts = norm(typed).split(" ").filter((p) => p.length >= 3);
  if (!parts.length) return [];
  const scored = [];
  for (const p of squad || []) {
    const names = norm(p?.display_name).split(" ").filter(Boolean);
    let score = 0;
    for (const t of parts) for (const n of names) { if (n === t) score += 3; else if (n.startsWith(t) || t.startsWith(n) && n.length >= 3) score += 1; }
    if (score > 0) scored.push([score, p]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, p]) => p);
}
