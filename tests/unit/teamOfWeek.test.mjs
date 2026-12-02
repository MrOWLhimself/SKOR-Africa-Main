import test from 'node:test';
import assert from 'node:assert/strict';
import { closesLabel, formationSlots, pitchRows, statLine, togglePick, voteProblems } from '../../src/lib/teamOfWeekRules.js';

test('formations', () => {
  assert.deepEqual(formationSlots('4-3-3'), { GK: 1, DEF: 4, MID: 3, FWD: 3 });
  assert.deepEqual(formationSlots('4-2-3-1'), { GK: 1, DEF: 4, MID: 5, FWD: 1 });
  assert.equal(formationSlots('4-4-3'), null);
  assert.equal(formationSlots('banana'), null);
});

test('picking respects places and clears POTW', () => {
  let p = {};
  p = togglePick(p, 'GK', 'g1', '4-3-3');
  p = togglePick(p, 'GK', 'g2', '4-3-3');
  assert.deepEqual(p.GK, ['g2']);
  for (const id of ['f1', 'f2', 'f3', 'f4']) p = togglePick(p, 'FWD', id, '4-3-3');
  assert.deepEqual(p.FWD, ['f1', 'f2', 'f3']);
  p.POTW = 'f2';
  p = togglePick(p, 'FWD', 'f2', '4-3-3');
  assert.equal(p.POTW, undefined);
  assert.deepEqual(voteProblems(p, '4-3-3'), ['Pick 4 defenders', 'Pick 3 midfielders', 'Pick 3 forwards (2 chosen)', 'Choose your Player of the Week']);
});

test('complete vote has no problems', () => {
  const p = { GK: ['g'], DEF: ['d1', 'd2', 'd3', 'd4'], MID: ['m1', 'm2', 'm3'], FWD: ['f1', 'f2', 'f3'], POTW: 'm2' };
  assert.deepEqual(voteProblems(p, '4-3-3'), []);
});

test('rows and labels', () => {
  const rows = pitchRows([{ id: 'a', slot: 'GK' }, { id: 'b', slot: 'FWD' }], '4-4-2');
  assert.deepEqual(rows.map((r) => [r.slot, r.places, r.players.length]), [['FWD', 2, 1], ['MID', 4, 0], ['DEF', 4, 0], ['GK', 1, 1]]);
  assert.equal(statLine({ goals: 2, assists: 1, motm: true, rating: 8.04 }), '2 goals · 1 assist · MOTM · 8.0');
  assert.equal(statLine({}), 'Played');
  assert.equal(closesLabel('2026-11-05T12:00:00Z', Date.parse('2026-11-03T10:00:00Z')), 'Voting closes in 2d 2h');
});
