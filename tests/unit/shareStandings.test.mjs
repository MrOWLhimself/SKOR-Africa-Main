import test from 'node:test'; import assert from 'node:assert';
import { readFileSync } from 'node:fs';
// shareTableRows is pure; load it without the supabase import.
const src = readFileSync(new URL('../../src/lib/shareStandings.js', import.meta.url), 'utf8').replace(/^import .*$/m, '');
const { shareTableRows } = await import('data:text/javascript,' + encodeURIComponent(src));
test('group stage rows are labelled by group from the current stage', () => {
  const rows = shareTableRows({
    stages: [{ id: 's1', stage_type: 'group', is_current: true }],
    standings: [{ team_id: 'a', team_name: 'A', stage_id: 's1', points: 3 }, { team_id: 'b', team_name: 'B', stage_id: 's1', points: 1 }, { team_id: 'c', team_name: 'C', stage_id: null, points: 9 }],
    groups: [{ id: 'g1', group_name: 'Group A' }, { id: 'g2', group_name: 'Group B' }],
    groupTeams: [{ group_id: 'g1', team_id: 'a' }, { group_id: 'g2', team_id: 'b' }],
  });
  assert.deepEqual(rows.map((r) => [r.team, r.group]), [['A', 'Group A'], ['B', 'Group B']]);
});
test('league without stages uses legacy rows', () => {
  const rows = shareTableRows({ standings: [{ team_id: 'a', team_name: 'A', points: 1 }, { team_id: 'b', team_name: 'B', points: 4 }] });
  assert.deepEqual(rows.map((r) => r.team), ['B', 'A']);
});
