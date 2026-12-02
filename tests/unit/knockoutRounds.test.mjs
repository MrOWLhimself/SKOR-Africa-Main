import test from 'node:test';
import assert from 'node:assert/strict';
import {knockoutLabels, fixtureRoundLabel, sortRoundGroups, canonicalKnockoutName, isKnockoutMatch} from '../../src/lib/knockoutRounds.js';

const done = (id, date, time, h, a, hs, as, extra = {}) => ({id, match_date: date, match_time: time, home_team_id: h, away_team_id: a, home_score: hs, away_score: as, status: 'Completed', stage: 'Knockout', ...extra});

test('stored names are normalised', () => {
  assert.equal(canonicalKnockoutName('third_place'), 'Third-place match');
  assert.equal(canonicalKnockoutName('3rd Place Playoff'), 'Third-place match');
  assert.equal(canonicalKnockoutName('semifinal'), 'Semi-finals');
  assert.equal(canonicalKnockoutName('Quarter-final 3'), 'Quarter-finals');
  assert.equal(canonicalKnockoutName('Round of 16'), 'Round of 16');
  assert.equal(canonicalKnockoutName('Final'), 'Final');
  assert.equal(canonicalKnockoutName('Round of'), null);
  assert.equal(canonicalKnockoutName('Round 2'), null);
});

test('group and league rounds are not knockout', () => {
  assert.equal(isKnockoutMatch({round_name: 'Round 3', stage: 'Group Stage'}), false);
  assert.equal(isKnockoutMatch({round_name: 'Round 1', stage: 'league'}), false);
  assert.equal(isKnockoutMatch({round_name: 'Quarter-finals', stage: 'knockout', round_number: 2}), true);
});

test('knockout fixture with a round number shows its stage name, not "Round N"', () => {
  const ms = [{id: 'q', round_name: 'Quarter-finals', round_number: 2, stage: 'knockout'}, {id: 'g', round_name: 'Round 2', round_number: 2, stage: 'Group Stage'}];
  const labels = knockoutLabels(ms);
  assert.equal(fixtureRoundLabel(ms[0], labels), 'Quarter-finals');
  assert.equal(fixtureRoundLabel(ms[1], labels), 'Round 2');
});

test('unnamed knockout rounds are inferred from the bracket (1xCup shape)', () => {
  const r16 = Array.from({length: 8}, (_, i) => done(`r${i}`, '2026-10-13', `1${i}:00`, `T${2 * i}`, `T${2 * i + 1}`, 1, 0, {round_name: 'Round of'}));
  const qf = [0, 1, 2, 3].map(i => done(`q${i}`, '2026-10-20', `1${i}:00`, `T${4 * i}`, `T${4 * i + 2}`, 2, 1));
  const sf = [done('s0', '2026-10-27', '11:00', 'T0', 'T4', 1, 0), done('s1', '2026-10-27', '13:00', 'T8', 'T12', 0, 0, {home_score_pens: 4, away_score_pens: 3})];
  const fin = done('f', '2026-10-31', '11:00', 'T0', 'T8', 2, 2);
  const third = done('t', '2026-10-31', '14:00', 'T4', 'T12', 1, 0);
  const ms = [...r16, ...qf, ...sf, third, fin];
  const labels = knockoutLabels(ms);
  assert.equal(labels.get('r0'), 'Round of 16');
  assert.equal(labels.get('q3'), 'Quarter-finals');
  assert.equal(labels.get('s1'), 'Semi-finals');
  assert.equal(labels.get('f'), 'Final');
  assert.equal(labels.get('t'), 'Third-place match');
});

test('round groups: league rounds first, then knockout in order with third place before the final', () => {
  const ms = [
    {id: 'a', round_name: 'Final', stage: 'knockout', round_number: 4},
    {id: 'b', round_name: 'third_place', stage: 'knockout', round_number: 5},
    {id: 'c', round_name: 'Semi-finals', stage: 'knockout', round_number: 3},
    {id: 'd', round_name: 'Round of 16', stage: 'knockout', round_number: 1},
    {id: 'e', round_name: 'Quarter-finals', stage: 'knockout', round_number: 2},
    {id: 'g10', round_name: 'Round 10', round_number: 10, stage: 'group'},
    {id: 'g2', round_name: 'Round 2', round_number: 2, stage: 'group'},
  ];
  const labels = knockoutLabels(ms);
  const groups = Object.entries(ms.reduce((o, m) => ((o[fixtureRoundLabel(m, labels)] ??= []).push(m), o), {}));
  assert.deepEqual(sortRoundGroups(groups, labels).map(g => g[0]),
    ['Round 2', 'Round 10', 'Round of 16', 'Quarter-finals', 'Semi-finals', 'Third-place match', 'Final']);
});
