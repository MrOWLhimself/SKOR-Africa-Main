export const completedMatch = match => ['completed','finished','ended','ft','full time','full_time'].includes(String(match?.status || '').toLowerCase());
export function selectCompetitionSeason(competition, seasons = []) {
  const sorted=[...seasons].sort((a,b) => String(b.start_date || '').localeCompare(String(a.start_date || '')));
  return seasons.find(s => s.id === competition?.current_season_id)
    || sorted.find(s=>['live','ongoing','in_progress'].includes(String(s.status||'').toLowerCase()))
    || sorted.find(s=>['active','current','open','registration'].includes(String(s.status||'').toLowerCase()))
    || sorted.find(s=>!['draft','cancelled'].includes(String(s.status||'').toLowerCase()))
    || sorted[0] || null;
}
export function tournamentWorkspaceUrl(season, section = '') {
  if (!season?.tournament_id) return season?.id ? `/season?id=${encodeURIComponent(season.id)}` : '/dashboard';
  if (section === 'analytics') return `/analytics?tournament=${encodeURIComponent(season.tournament_id)}`;
  if (section === 'fixtures') return `/settings?tournament=${encodeURIComponent(season.tournament_id)}#tournament-setup`;
  if (season.competition_id) return `/organizer/competition?id=${encodeURIComponent(season.competition_id)}&season=${encodeURIComponent(season.id)}${section ? `&section=${encodeURIComponent(section)}` : ''}`;
  return `/organizer/tournament?id=${encodeURIComponent(season.tournament_id)}`;
}
export async function readWorkspaceRows(makeQuery) {
  const result = [];
  for (let offset = 0; offset < 100000; offset += 1000) {
    const { data, error } = await makeQuery().range(offset, offset + 999);
    if (error) throw error;
    result.push(...(data || []));
    if (!data || data.length < 1000) return result;
  }
  throw new Error('This workspace exceeds the supported query size. Select a season.');
}
export async function readTournamentWorkspaceRows(db, table, tournamentIds) {
  const rows=[];
  const ids=[...new Set(tournamentIds.filter(Boolean))];
  for(let start=0;start<ids.length;start+=100) {
    rows.push(...await readWorkspaceRows(()=>db.from(table).select('*').in('tournament_id',ids.slice(start,start+100)).order('id')));
  }
  return rows;
}
