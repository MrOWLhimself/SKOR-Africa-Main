import test from 'node:test';
import assert from 'node:assert/strict';
import { banterProblem, canAdd, formationOf, squadProblems, timeAgo } from '../../src/lib/fanEngagementRules.js';

const P = (id, slot, team = `t${id}`) => ({ id: String(id), slot, team_id: team });

test('banter validation', () => {
  assert.equal(banterProblem('Chemistry go fall today'), null);
  assert.match(banterProblem('  '), /Write/);
  assert.match(banterProblem('x'.repeat(281)), /280/);
  assert.match(banterProblem('join wa.me/123'), /Links/);
  assert.equal(timeAgo('2026-11-03T10:00:00Z', Date.parse('2026-11-03T10:05:00Z')), '5m');
});

test('fantasy add rules', () => {
  const squad = [P(1, 'GK', 'a')];
  assert.match(canAdd(squad, P(2, 'GK')), /Maximum 1 goalkeeper/);
  assert.equal(canAdd(squad, P(3, 'DEF', 'a')), null);
  const three = [P(1, 'GK', 'a'), P(2, 'DEF', 'a'), P(3, 'MID', 'a')];
  assert.match(canAdd(three, P(4, 'FWD', 'a')), /3 from one team/);
  // 1 GK + 5 MID + 4 DEF = 10; adding a 5th DEF would leave no room for a forward.
  const ten = [P(1, 'GK'), ...[2, 3, 4, 5, 6].map((i) => P(i, 'MID')), ...[7, 8, 9, 10].map((i) => P(i, 'DEF'))];
  assert.match(canAdd(ten, P(11, 'DEF')), /other positions/);
  assert.equal(canAdd(ten, P(12, 'FWD')), null);
});

test('fantasy save rules', () => {
  const squad = [P(1, 'GK'), ...[2, 3, 4, 5].map((i) => P(i, 'DEF')), ...[6, 7, 8, 9].map((i) => P(i, 'MID')), P(10, 'FWD'), P(11, 'FWD')];
  assert.deepEqual(squadProblems(squad, '10', '6', 'Hostel FC'), []);
  assert.equal(formationOf(squad), '4-4-2');
  assert.deepEqual(squadProblems(squad, '10', '10', 'Hostel FC'), ['Choose a different vice-captain']);
  assert.match(squadProblems(squad.slice(0, 9), '1', '2', 'X')[0], /Pick 2 more players/);
});
