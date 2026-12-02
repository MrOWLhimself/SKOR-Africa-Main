// A team can have two standings rows: the overall table (no stage) and the table for its current stage.
// Since v330 both carry the same order. Keep one row per team (and group) so tables never list a team twice.
export function oneRowPerTeam(rows = []) {
  const best = new Map();
  for (const row of rows || []) {
    if (!row) continue;
    const key = `${row.team_id || row.team_name}|${row.group_name || ''}`;
    const prev = best.get(key);
    if (!prev || (prev.stage_id && !row.stage_id)) best.set(key, row);
  }
  return [...best.values()].sort((a, b) =>
    String(a.group_name || '').localeCompare(String(b.group_name || ''))
    || (a.rank_position ?? 999) - (b.rank_position ?? 999)
    || (b.points ?? 0) - (a.points ?? 0)
    || (b.goal_difference ?? 0) - (a.goal_difference ?? 0));
}
