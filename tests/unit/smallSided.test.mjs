import test from 'node:test';
import assert from 'node:assert/strict';
import { formationSlots, formationsFor } from '../../src/lib/teamOfWeekRules.js';
import { canAdd, rulesFrom, squadProblems } from '../../src/lib/fanEngagementRules.js';

test('7-a-side Team of the Week formations', () => {
  assert.equal(formationsFor(7)[0], '2-3-1');
  assert.deepEqual(formationSlots('2-3-1'), { GK: 1, DEF: 2, MID: 3, FWD: 1 });
  assert.deepEqual(formationSlots('3-3'), { GK: 1, DEF: 3, MID: 0, FWD: 3 });
  assert.equal(formationSlots('4-3-3').DEF, 4);
  assert.equal(formationSlots('9-9'), null);
  assert.equal(formationsFor(11)[0], '4-3-3');
});

test('7-a-side fantasy rules from the server', () => {
  const r = rulesFrom({ squad: 7, GK: [1, 1], DEF: [1, 3], MID: [1, 3], FWD: [1, 2], per_team: 2 });
  assert.equal(r.squad, 7); assert.equal(r.perTeam, 2);
  const p = (id, slot, team) => ({ id, slot, team_id: team });
  const team = [p('1', 'GK', 'a'), p('2', 'DEF', 'b'), p('3', 'DEF', 'c'), p('4', 'MID', 'd'), p('5', 'MID', 'e'), p('6', 'MID', 'f'), p('7', 'FWD', 'g')];
  assert.deepEqual(squadProblems(team, '1', '2', 'Hall Stars', r), []);
  assert.equal(canAdd(team, p('8', 'FWD', 'h'), r), 'Your team is full');
  assert.equal(canAdd([p('1', 'GK', 'a'), p('2', 'DEF', 'a')], p('3', 'MID', 'a'), r), 'Maximum 2 from one team');
  assert.equal(rulesFrom(null).squad, 11);
});
