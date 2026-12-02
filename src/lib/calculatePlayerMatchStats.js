export function calculatePlayerMatchStats(records = [], tournamentId = null) {
  const rows = tournamentId ? records.filter(row => row.tournament_id === tournamentId) : records;
  const appearances = rows.filter(row => row.appearance_confirmed);
  const sum = key => rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  const totals = {
    appearances: new Set(appearances.map(row => row.match_id)).size,
    goals: sum('goals'), assists: sum('assists'), yellowCards: sum('yellow_cards'),
    redCards: sum('red_cards'), ownGoals: sum('own_goals'), saves: sum('goalkeeper_saves'),
    minutes: appearances.reduce((total, row) => total + (Number(row.minutes_played) || 0), 0),
  };
  for (const season of records.seasonStatistics || []) {
    if (season.statistics_source !== 'official_season_snapshot' || (tournamentId && season.tournament_id !== tournamentId)) continue;
    const covered = rows.filter(row => row.tournament_id === season.tournament_id && row.profile_id === season.profile_id);
    totals.appearances += Number(season.appearances) - new Set(covered.filter(row => row.appearance_confirmed).map(row => row.match_id)).size;
    for (const [field, key] of [['goals','goals'],['assists','assists'],['yellowCards','yellow_cards'],['redCards','red_cards']]) {
      totals[field] += Number(season[key]) - covered.reduce((sum, row) => sum + (Number(row[key]) || 0), 0);
    }
  }
  const ratings = appearances.filter(row=>row.rating != null && row.rating !== '').map(row=>Number(row.rating)).filter(Number.isFinite);
  totals.rating = ratings.length ? ratings.reduce((a,b)=>a+b,0)/ratings.length : null;
  return totals;
}

