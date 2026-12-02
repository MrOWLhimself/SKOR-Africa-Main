const num = v => Number(v || 0);
export function aggregateCanonicalPlayerRecords(rows = []) {
  const map = new Map();
  for (const r of rows || []) {
    // Permanent profile identity must win over tournament registration identity.
    // A player can have a different tournament_player_id in every competition.
    const key = r.profile_id || r.tournament_player_id || r.player_name;
    if (!key) continue;
    const cur = map.get(key) || {
      id: key,
      player_id: r.profile_id || r.tournament_player_id || key,
      tournament_player_id: r.tournament_player_id || null,
      profile_id: r.profile_id || null,
      full_name: r.player_name || 'Unknown Player',
      name: r.player_name || 'Unknown Player',
      player_name: r.player_name || 'Unknown Player',
      team_id: r.team_id || null,
      tournament_id: r.tournament_id || null,
      competition_id: r.competition_id || null,
      season_id: r.season_id || null,
      appearances: 0, goals: 0, assists: 0, yellow_cards: 0, red_cards: 0,
      minutes: 0, saves: 0, clean_sheets: 0, own_goals: 0, mvp_awards: 0, rating_total: 0, rating_count: 0,
    };
    if (r.appearance || r.appearance_confirmed) cur.appearances += 1;
    cur.goals += num(r.goals); cur.assists += num(r.assists);
    cur.yellow_cards += num(r.yellow_cards); cur.red_cards += num(r.red_cards);
    cur.minutes += num(r.minutes || r.minutes_played); cur.saves += num(r.saves || r.goalkeeper_saves);
    cur.clean_sheets += num(r.clean_sheets || (r.clean_sheet ? 1 : 0));
    cur.own_goals += num(r.own_goals); cur.mvp_awards += r.player_of_match ? 1 : 0;
    if (r.rating != null) { cur.rating_total += num(r.rating); cur.rating_count += 1; }
    map.set(key, cur);
  }
  return [...map.values()].map(p => ({ ...p, avg_rating: p.rating_count ? p.rating_total / p.rating_count : 0 }));
}
