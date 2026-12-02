// Pure rules for banter and SKOR Fantasy (mirrors the database checks so the UI can guide fans).

export const REACTIONS = [
  { key: 'fire', emoji: '🔥', label: 'Fire' },
  { key: 'laugh', emoji: '😂', label: 'Funny' },
  { key: 'clap', emoji: '👏', label: 'Respect' },
  { key: 'shock', emoji: '😮', label: 'Shock' },
  { key: 'cry', emoji: '💔', label: 'Pain' },
];
export const BANTER_MAX = 280;

export function timeAgo(iso, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'now';
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

export function banterProblem(text) {
  const t = String(text || '').trim();
  if (!t) return 'Write something first';
  if (t.length > BANTER_MAX) return `Keep it under ${BANTER_MAX} characters`;
  if (/(https?:\/\/|www\.|wa\.me|t\.me)/i.test(t)) return 'Links are not allowed in banter';
  return null;
}

export const FANTASY_RULES = { squad: 11, GK: [1, 1], DEF: [3, 5], MID: [2, 5], FWD: [1, 3], perTeam: 3 };
/** Rules sent by the server for this competition's team size (7-a-side = 7 players); falls back to 11-a-side. */
export const rulesFrom = (r) => (r?.squad ? { squad: Number(r.squad), GK: r.GK, DEF: r.DEF, MID: r.MID, FWD: r.FWD, perTeam: Number(r.per_team ?? r.perTeam ?? 3) } : FANTASY_RULES);
export const rulesText = (r) => `${r.GK[0]} GK · ${r.DEF[0]}–${r.DEF[1]} DEF · ${r.MID[0]}–${r.MID[1]} MID · ${r.FWD[0]}–${r.FWD[1]} FWD · max ${r.perTeam} per team`;
export const SLOTS = ['GK', 'DEF', 'MID', 'FWD'];
export const SLOT_LABEL = { GK: 'Goalkeeper', DEF: 'Defenders', MID: 'Midfielders', FWD: 'Forwards' };

/** Counts per slot and per team for a list of picked players ({ slot, team_id }). */
export function squadCounts(players) {
  const slots = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  const teams = {};
  for (const p of players) { slots[p.slot] = (slots[p.slot] || 0) + 1; teams[p.team_id] = (teams[p.team_id] || 0) + 1; }
  return { slots, teams, total: players.length };
}

/** Can this player join the current squad? Returns null, or the reason they cannot. */
export function canAdd(players, player, rules = FANTASY_RULES) {
  if (players.some((p) => p.id === player.id)) return 'Already in your team';
  const { slots, teams, total } = squadCounts(players);
  if (total >= rules.squad) return 'Your team is full';
  if (slots[player.slot] >= rules[player.slot][1]) return `Maximum ${rules[player.slot][1]} ${SLOT_LABEL[player.slot].toLowerCase()}`;
  if ((teams[player.team_id] || 0) >= rules.perTeam) return `Maximum ${rules.perTeam} from one team`;
  // Leave room for the minimum of every other position.
  const after = { ...slots, [player.slot]: slots[player.slot] + 1 };
  const stillNeeded = SLOTS.reduce((n, s) => n + Math.max(0, rules[s][0] - after[s]), 0);
  if (total + 1 + stillNeeded > rules.squad) return 'Fill the other positions first';
  return null;
}

/** Problems blocking save, in order; empty when the squad is valid. */
export function squadProblems(players, captainId, viceId, name, rules = FANTASY_RULES) {
  const out = [];
  const { slots, teams, total } = squadCounts(players);
  if (total !== rules.squad) out.push(`Pick ${rules.squad - total} more player${rules.squad - total === 1 ? '' : 's'}`);
  for (const s of SLOTS) {
    const [min, max] = rules[s];
    if (slots[s] < min || slots[s] > max) out.push(min === max ? `Pick exactly ${min} ${SLOT_LABEL[s].toLowerCase().replace(/s$/, '')}` : `Pick ${min} to ${max} ${SLOT_LABEL[s].toLowerCase()}`);
  }
  if (Object.values(teams).some((n) => n > rules.perTeam)) out.push(`No more than ${rules.perTeam} players from one team`);
  if (!captainId || !players.some((p) => p.id === captainId)) out.push('Choose a captain');
  if (!viceId || viceId === captainId || !players.some((p) => p.id === viceId)) out.push('Choose a different vice-captain');
  if (String(name || '').trim().length < 2) out.push('Name your team');
  return out;
}

export const formationOf = (players) => { const { slots } = squadCounts(players); return `${slots.DEF}-${slots.MID}-${slots.FWD}`; };
