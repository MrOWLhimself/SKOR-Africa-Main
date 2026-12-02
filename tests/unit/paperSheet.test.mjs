import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_METRICS, metricLabel, validateEntry } from '../../src/lib/paperSheetRules.js';

test('sheet metrics match the printed sheet', () => {
  assert.equal(ALL_METRICS.length, 25);
  assert.equal(metricLabel('SHOT_ATTEMPT'), 'Shot / attempt');
  assert.equal(metricLabel('AERIAL_DUEL_WON'), 'Aerial duel won');
});
test('entry validation', () => {
  assert.equal(validateEntry({ metric: 'SUCCESSFUL_TACKLE', team_id: 'h', shirt: '6', minute: '23' }), null);
  assert.match(validateEntry({ metric: 'SUCCESSFUL_TACKLE', team_id: 'h', shirt: '', minute: '23' }), /shirt/);
  assert.equal(validateEntry({ metric: 'CORNER', team_id: 'h', shirt: '', minute: '40' }), null);
  assert.match(validateEntry({ metric: 'GOAL', team_id: 'h', shirt: '9', minute: '200' }), /Minute/);
  assert.match(validateEntry({ metric: 'GOAL', team_id: null, shirt: '9', minute: '20' }), /team/);
});
