import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeSlots, usableShapes, placeStarters, slotPositions, moveBetweenSlots } from '../../src/lib/lineupPitch.js';

const P = (id, extra = {}) => ({ tournament_player_id: id, display_name: `Player ${id}`, is_starting: true, is_goalkeeper: false, position_x: null, position_y: null, ...extra });

test('4-a-side shapes fit three outfield players', () => {
  assert.deepEqual(usableShapes(['2-1', '1-2', '1-1-1', '2-2', 'bad'], 3), ['2-1', '1-2', '1-1-1']);
  const slots = shapeSlots('2-1', true);
  assert.equal(slots.length, 4);
  assert.equal(slots[0].gk, true);
  assert.equal(slots.filter((s) => !s.gk).length, 3);
  assert.equal(shapeSlots('1-1-1', false).length, 3);
});

test('goalkeeper goes in goal, others fill outfield slots', () => {
  const placed = placeStarters([P('a'), P('k', { is_goalkeeper: true }), P('b'), P('c')], '2-1');
  assert.equal(placed.slots[0].player.tournament_player_id, 'k');
  assert.deepEqual(placed.slots.slice(1).map((s) => s.player.tournament_player_id), ['a', 'b', 'c']);
  assert.equal(placed.waiting.length, 0);
  assert.equal(slotPositions(placed).size, 4);
});

test('saved positions are kept', () => {
  const slots = shapeSlots('2-1');
  const fwd = slots[3];
  const placed = placeStarters([P('a', { position_x: fwd.x, position_y: fwd.y }), P('b'), P('c'), P('k', { is_goalkeeper: true })], '2-1');
  assert.equal(placed.slots[3].player.tournament_player_id, 'a');
});

test('no goalkeeper marked: one starter waits, and dropping them in goal makes them keeper', () => {
  const placed = placeStarters([P('a'), P('b'), P('c'), P('d')], '1-2');
  assert.equal(placed.slots[0].player, null);
  assert.equal(placed.waiting.length, 1);
  const changes = moveBetweenSlots(placed, placed.waiting[0].key, 'gk');
  assert.equal(changes.length, 1);
  assert.equal(changes[0].changes.is_goalkeeper, true);
});

test('swapping outfield with goalkeeper moves the goalkeeper role', () => {
  const placed = placeStarters([P('k', { is_goalkeeper: true }), P('a'), P('b'), P('c')], '2-1');
  const out = moveBetweenSlots(placed, placed.slots[1].key, 'gk');
  const a = out.find((c) => c.id === 'a'), k = out.find((c) => c.id === 'k');
  assert.equal(a.changes.is_goalkeeper, true);
  assert.equal(k.changes.is_goalkeeper, false);
  assert.equal(k.changes.position_x, placed.slots[1].x);
});
