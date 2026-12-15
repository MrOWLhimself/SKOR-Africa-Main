import test from 'node:test';
import assert from 'node:assert/strict';
import { formationLabel, formationSlots, formationsFor, pitchRows, voteProblems } from '../../src/lib/teamOfWeekRules.js';
import { placeStarters } from '../../src/lib/lineupPitch.js';
import { mergeFormat, playsWithoutKeeper } from '../../src/lib/footballFormatRules.js';

const P = (id, extra = {}) => ({ tournament_player_id: id, display_name: `Player ${id}`, is_starting: true, is_goalkeeper: false, position_x: null, position_y: null, ...extra });

test('no-keeper TOTW shapes carry a leading 0 and have no goalkeeper place', () => {
  assert.deepEqual(formationSlots('0-1-1-1'), { GK: 0, DEF: 1, MID: 1, FWD: 1 });
  assert.deepEqual(formationSlots('2-1'), { GK: 1, DEF: 2, MID: 0, FWD: 1 });
  assert.equal(formationSlots('0-2'), null);
  assert.equal(formationLabel('0-1-1-1'), '1-1-1 · no keeper');
  assert.equal(formationLabel('4-3-3'), '4-3-3');
});

test('3-a-side without a keeper offers outfield shapes for three players', () => {
  assert.deepEqual(formationsFor(3, ['1-1-1', '2-1', '1-2'], false), ['0-1-1-1', '0-2-1', '0-1-2']);
  assert.deepEqual(formationsFor(4, null, false)[0], '0-2-1-1');
  // With a keeper nothing changes.
  assert.deepEqual(formationsFor(4, ['2-1', '1-2', '1-1-1']), ['2-1', '1-2', '1-1-1']);
});

test('the pitch and the fan vote have no goalkeeper row', () => {
  const rows = pitchRows([], '0-1-1-1');
  assert.deepEqual(rows.map((r) => r.slot), ['FWD', 'MID', 'DEF']);
  const picks = { DEF: ['a'], MID: ['b'], FWD: ['c'], POTW: 'a' };
  assert.deepEqual(voteProblems(picks, '0-1-1-1'), []);
});

test('a player flagged as goalkeeper plays outfield when there is no keeper slot', () => {
  const placed = placeStarters([P(1, { is_goalkeeper: true }), P(2), P(3)], '1-1-1', false);
  assert.equal(placed.slots.length, 3);
  assert.equal(placed.waiting.length, 0);
  assert.ok(placed.slots.every((s) => s.player && !s.gk));
});

test('3-a-side plays without a keeper unless the competition is legacy', () => {
  const r = mergeFormat('3s');
  assert.equal(r.keeper, false);
  assert.equal(r.outfield_players, 3);
  assert.equal(playsWithoutKeeper(r), true);
  assert.equal(playsWithoutKeeper({ ...r, legacy: true }), false);
  assert.equal(playsWithoutKeeper(mergeFormat('4s')), false);
  assert.equal(playsWithoutKeeper(mergeFormat('4s', { goalkeeper_mode: 'none' })), true);
});
