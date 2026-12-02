export async function readClubFixtures(client, clubId, teamIds = []) {
  const scopes = [['home_club_id', clubId], ['away_club_id', clubId]];
  for (const id of new Set(teamIds.filter(Boolean))) {
    scopes.push(['home_team_id', id], ['away_team_id', id]);
  }
  const groups = await Promise.all(scopes.map(async ([column, id]) => {
    const rows = [];
    for (let start = 0; ; start += 500) {
      const {data, error} = await client.from('matches').select('*')
        .eq(column, id).order('id').range(start, start + 499);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < 500) return rows;
    }
  }));
  return [...new Map(groups.flat().map(row => [row.id, row])).values()];
}
