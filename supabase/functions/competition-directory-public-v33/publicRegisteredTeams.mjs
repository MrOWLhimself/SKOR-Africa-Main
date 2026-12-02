// Registration decisions must not be presented as participating teams.
// Keep legacy blank statuses, and never merge distinct teams by their names.
const excluded = new Set(['rejected','declined','withdrawn','cancelled','canceled','removed']);
export function publicRegisteredTeams(teams = []) {
 return teams.filter(team => !excluded.has(String(team.registration_status || '').trim().toLowerCase().replace(/[\s-]+/g, '_')));
}

