// Team tie formats for racket sports and player records from the rubbers (skor_tie_feed).
const S = (n, best_of) => ({ label: `Singles ${n}`, kind: "singles", best_of });
const D = (label, best_of) => ({ label, kind: "doubles", best_of });

export const TIE_FORMATS = {
  tennis: [
    { key: "davis", name: "Davis Cup style: 4 singles + 1 doubles", rubbers: [S(1, 3), S(2, 3), D("Doubles", 3), S(3, 3), S(4, 3)] },
    { key: "tennis_3", name: "2 singles + 1 doubles", rubbers: [S(1, 3), S(2, 3), D("Doubles", 3)] },
  ],
  "table tennis": [
    { key: "swaythling", name: "5 singles (3 players each)", rubbers: [1, 2, 3, 4, 5].map((n) => S(n, 5)) },
    { key: "olympic", name: "Olympic: doubles + 4 singles", rubbers: [D("Doubles", 5), S(1, 5), S(2, 5), S(3, 5), S(4, 5)] },
    { key: "corbillon", name: "Corbillon: 4 singles + 1 doubles", rubbers: [S(1, 5), S(2, 5), D("Doubles", 5), S(3, 5), S(4, 5)] },
  ],
  badminton: [
    { key: "thomas", name: "Thomas / Uber Cup: 3 singles + 2 doubles", rubbers: [S(1, 3), D("Doubles 1", 3), S(2, 3), D("Doubles 2", 3), S(3, 3)] },
    { key: "mixed_team", name: "Mixed team: MS, WS, MD, WD, XD", rubbers: [{ label: "Men's singles", kind: "singles", best_of: 3 }, { label: "Women's singles", kind: "singles", best_of: 3 }, D("Men's doubles", 3), D("Women's doubles", 3), D("Mixed doubles", 3)] },
  ],
  squash: [
    { key: "squash_3", name: "3 strings (singles)", rubbers: [1, 2, 3].map((n) => S(n, 5)) },
    { key: "squash_5", name: "5 strings (singles)", rubbers: [1, 2, 3, 4, 5].map((n) => S(n, 5)) },
  ],
};
export const formatsFor = (sport) => TIE_FORMATS[String(sport || "").trim().toLowerCase()] || [];

export const setsWon = (sets = []) => sets.reduce((o, s) => { if (Number(s.home) > Number(s.away)) o.home += 1; else if (Number(s.away) > Number(s.home)) o.away += 1; return o; }, { home: 0, away: 0 });

/** Per-player record across the tie: rubbers played / won / lost, sets and points (games) won and lost. */
export function tiePlayerRecords(feed) {
  const names = new Map((feed?.players || []).map((p) => [p.id, p]));
  const rec = new Map();
  const get = (id, side) => { if (!rec.has(id)) rec.set(id, { id, name: names.get(id)?.name || "Player", side, played: 0, won: 0, lost: 0, setsW: 0, setsL: 0, ptsW: 0, ptsL: 0 }); return rec.get(id); };
  for (const r of feed?.rubbers || []) {
    if (!["completed", "walkover"].includes(r.status)) continue;
    for (const side of ["home", "away"]) {
      const other = side === "home" ? "away" : "home";
      for (const id of r[`${side}_players`] || []) {
        const x = get(id, side); x.played += 1;
        if (r.winner_side === side) x.won += 1; else x.lost += 1;
        const sw = setsWon(r.sets); x.setsW += sw[side]; x.setsL += sw[other];
        for (const s of r.sets || []) { x.ptsW += Number(s[side]) || 0; x.ptsL += Number(s[other]) || 0; }
      }
    }
  }
  return [...rec.values()].sort((a, b) => b.won - a.won || (b.setsW - b.setsL) - (a.setsW - a.setsL));
}
