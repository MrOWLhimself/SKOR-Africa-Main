import test from 'node:test';
import assert from 'node:assert/strict';
import { stintTotals, spellsLabel, pairLineChange, pitchCount, collapseRollingSubs, minsLabel, isRollingSwap } from '../../src/lib/rollingSubs.js';
import { rollingSubs } from '../../supabase/functions/publish-match-report-v2/report.mjs';

// Same 4-a-side match as the database test: B goes off and comes back three times, then goes in goal.
const stints = [
  { player_id: 'A', role: 'GK', on_second: 0, off_second: 800, ended_by: 'role_change' },
  { player_id: 'A', role: 'OUT', on_second: 800, off_second: 1200, ended_by: 'full_time', continues_previous: true },
  { player_id: 'B', role: 'OUT', on_second: 0, off_second: 120, ended_by: 'substitution' },
  { player_id: 'B', role: 'OUT', on_second: 300, off_second: 500, ended_by: 'substitution' },
  { player_id: 'B', role: 'OUT', on_second: 700, off_second: 800, ended_by: 'role_change' },
  { player_id: 'B', role: 'GK', on_second: 800, off_second: 1200, ended_by: 'full_time', continues_previous: true },
  { player_id: 'C', role: 'OUT', on_second: 0, off_second: 300, ended_by: 'substitution' },
  { player_id: 'C', role: 'OUT', on_second: 400, off_second: 1000, ended_by: 'red_card' },
  { player_id: 'E', role: 'OUT', on_second: 500, off_second: null },
];

test('stint totals add seconds, spells and keeper time', () => {
  const t = stintTotals(stints, 1100);
  assert.equal(t.get('A').secs, 1200);
  assert.equal(t.get('A').spells, 1);
  assert.equal(t.get('A').gkSecs, 800);
  assert.equal(t.get('B').secs, 820);
  assert.equal(t.get('B').spells, 3);
  assert.equal(t.get('B').gkSecs, 400);
  assert.equal(t.get('C').secs, 900);
  assert.equal(t.get('C').sentOff, true);
  assert.equal(t.get('E').secs, 600);
  assert.equal(t.get('E').onNow, true);
  assert.equal(minsLabel(t.get('B').secs), '13′');
});

test('spells label joins a goalkeeper role swap into one spell', () => {
  const t = stintTotals(stints, 1200);
  assert.equal(spellsLabel(t.get('B').list, true), '0′–2′, 5′–8′, 11′–20′');
  assert.equal(spellsLabel(t.get('E').list, false), '8′–now');
});

test('line change pairs only equal counts', () => {
  assert.equal(pairLineChange([], []), null);
  assert.equal(pairLineChange([{ id: 1 }], [{ id: 2 }, { id: 3 }]), null);
  assert.deepEqual(pairLineChange([{ id: 1 }, { id: 4 }], [{ id: 2 }, { id: 3 }]), [{ off: { id: 1 }, on: { id: 2 } }, { off: { id: 4 }, on: { id: 3 } }]);
});

test('playing short banner counts players on the pitch who were not sent off', () => {
  const players = [{ onPitch: true }, { onPitch: true }, { onPitch: true }, { onPitch: true, state: 'SENT_OFF' }, { onPitch: false }];
  assert.deepEqual(pitchCount(players, 4), { on: 3, size: 4, short: true });
});

test('timeline folds rolling swaps into one row per team', () => {
  const events = [
    { id: 'g', event_type: 'goal', team_id: 'H', minute: 3 },
    { id: 's1', event_type: 'substitution', team_id: 'H', minute: 2, event_second: 0 },
    { id: 's2', event_type: 'substitution', team_id: 'H', minute: 9, event_second: 10 },
    { id: 's3', event_type: 'substitution', team_id: 'A', minute: 4 },
    { id: 'k', event_type: 'goalkeeper_change', team_id: 'H', minute: 13 },
  ];
  const out = collapseRollingSubs(events);
  assert.equal(out.length, 3);
  const home = out.find((e) => e.id === 'subs-H');
  assert.equal(home.summary_count, 2);
  assert.equal(home.minute, 13);
  assert.equal(out.find((e) => e.id === 'subs-A').summary_count, 1);
  assert.equal(isRollingSwap({ event_type: 'substitution' }, true), true);
  assert.equal(isRollingSwap({ event_type: 'substitution' }, false), false);
});

test('reports skip substitution sentences only for rolling formats', () => {
  assert.equal(rollingSubs({ football_format_code: '4s', format_overrides: {} }), true);
  assert.equal(rollingSubs({ football_format_code: '5s', format_overrides: { legacy: true, sub_mode: 'limited' } }), false);
  assert.equal(rollingSubs({ football_format_code: '11s', format_overrides: {} }), false);
  assert.equal(rollingSubs({ football_format_code: 'custom', format_overrides: { sub_mode: 'rolling' } }), true);
  assert.equal(rollingSubs({}), false);
});
