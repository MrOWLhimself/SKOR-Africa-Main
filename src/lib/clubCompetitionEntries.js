export function clubCompetitionEntries(teams, registrations) {
 const entries = registrations.map(r => ({...r}));
 for (const team of teams.filter(t=>t.tournament_id)) {
   const exact = entries.find(r=>r.team_id===team.id && r.tournament_id===team.tournament_id);
   if (exact) continue;
   const candidates = entries.filter(r=>!r.team_id && r.tournament_id===team.tournament_id);
   const sameEditionTeams = teams.filter(t=>t.tournament_id===team.tournament_id);
   if (candidates.length===1 && sameEditionTeams.length===1) {
     candidates[0].team_id=team.id;
     continue;
   }
   entries.push({
     id: null, entry_key: 'team:'+team.id, team_id:team.id,
     club_id:team.club_id, tournament_id:team.tournament_id,
     competition_id:team.competition_id, season_id:team.season_id,
     team_name:team.name, registration_status:team.registration_status || 'status unavailable',
     payment_status:team.payment_status, source_team_entry:true,
   });
 }
 return entries;
}
