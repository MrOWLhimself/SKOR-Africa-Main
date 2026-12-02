// Pure rules for the My Club hub (no network). Tested in tests/unit/clubHub.test.mjs.
const DONE = new Set(['approved', 'confirmed', 'active', 'completed', 'registered', 'accepted']);
const LINEUP_DONE = new Set(['submitted', 'approved', 'finalized', 'locked']);

export const isActivePlayer = (p) => !['released', 'inactive', 'left', 'withdrawn'].includes(String(p?.status || 'active').toLowerCase());
export const entryState = (c) => {
  const s = String(c?.registration_status || '').toLowerCase();
  if (['rejected', 'withdrawn', 'cancelled'].includes(s)) return { label: 'Not accepted', tone: 'bad' };
  if (DONE.has(s) || !s) return { label: 'Entered', tone: 'good' };
  return { label: 'Awaiting organiser', tone: 'warn' };
};
export const lineupState = (status) => {
  const s = String(status || '').toLowerCase();
  if (LINEUP_DONE.has(s)) return { label: 'Lineup sent', tone: 'good', done: true };
  if (s === 'draft') return { label: 'Lineup draft', tone: 'warn', done: false };
  return { label: 'No lineup yet', tone: 'bad', done: false };
};
export const resultLetter = (r) => {
  if (r?.goals_for == null || r?.goals_against == null) return '-';
  const f = Number(r.goals_for), a = Number(r.goals_against);
  if (!Number.isFinite(f) || !Number.isFinite(a)) return '-';
  return f > a ? 'W' : f < a ? 'L' : 'D';
};
export const formRecord = (results = []) => results.reduce((acc, r) => {
  const l = resultLetter(r); if (l !== '-') acc[l] += 1; return acc;
}, { W: 0, D: 0, L: 0 });
export const lineupHref = (m) => `/squad?match=${encodeURIComponent(m.id)}&team=${encodeURIComponent(m.team_id)}&tournament=${encodeURIComponent(m.tournament_id || '')}`;
export const registerHref = (c) => `/competition/${encodeURIComponent(c.slug || c.id)}/register`;

/** Ordered to-do list for the club home screen. */
export function clubTodos(hub) {
  if (!hub) return [];
  const todos = [];
  const squad = (hub.squad || []).filter(isActivePlayer);
  const next = (hub.upcoming || [])[0];
  if (next && !lineupState(next.lineup_status).done) todos.push({ key: 'lineup', tab: 'matches', tone: 'bad', title: `Send your lineup v ${next.opponent || 'opponent'}`, href: lineupHref(next) });
  if (squad.length < 11) todos.push({ key: 'squad', tab: 'squad', tone: 'warn', title: squad.length ? `Add ${11 - squad.length} more player${11 - squad.length === 1 ? '' : 's'} to reach 11` : 'Add your first players' });
  const noPhone = squad.filter((p) => !p.has_phone).length;
  if (noPhone) todos.push({ key: 'phone', tab: 'squad', tone: 'warn', title: `${noPhone} player${noPhone === 1 ? ' has' : 's have'} no WhatsApp number` });
  const noNumber = squad.filter((p) => p.jersey_number == null).length;
  if (noNumber) todos.push({ key: 'numbers', tab: 'squad', tone: 'info', title: `${noNumber} player${noNumber === 1 ? ' needs' : 's need'} a shirt number` });
  for (const c of hub.competitions || []) {
    const live = !['ended', 'completed', 'archived', 'cancelled'].includes(String(c.tournament_status || '').toLowerCase());
    if (live && entryState(c).tone !== 'bad' && !Number(c.squad_count)) todos.push({ key: `reg-${c.team_id}`, tab: 'competitions', tone: 'warn', title: `Register players for ${c.tournament_name || 'your competition'}` });
  }
  if (!(hub.competitions || []).length && (hub.open_competitions || []).length) todos.push({ key: 'join', tab: 'competitions', tone: 'info', title: `${hub.open_competitions.length} competitions are open for entry` });
  return todos;
}
