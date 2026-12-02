import test from 'node:test';
import assert from 'node:assert/strict';
import { squadLimits, squadSizeMessage } from '../../src/lib/competitionSquadRules.js';

test('squad limits and messages', () => {
  assert.deepEqual(squadLimits({ max_players_per_team: 25, min_players_per_team: 0 }), { max: 25, min: null });
  assert.equal(squadSizeMessage(27, { max: 25 }).tone, 'bad');
  assert.match(squadSizeMessage(27, { max: 25 }).text, /Remove 2 players/);
  assert.equal(squadSizeMessage(26, { max: 25 }).text.includes('Remove 1 player '), true);
  assert.equal(squadSizeMessage(8, { max: 25, min: 11 }).tone, 'warn');
  assert.equal(squadSizeMessage(18, { max: 25 }).text, '18 of 25 allowed');
});

import { playerReviewState } from '../../src/lib/competitionSquadRules.js';
test('player review state mirrors lineup eligibility', () => {
  assert.equal(playerReviewState({ status: 'active', registration_status: 'pending' }), 'pending');
  assert.equal(playerReviewState({ status: 'active', registration_status: 'approved' }), 'approved');
  assert.equal(playerReviewState({ status: 'active', registration_status: 'confirmed' }), 'approved');
  assert.equal(playerReviewState({ status: null, registration_status: null }), 'approved');
  assert.equal(playerReviewState({ status: 'rejected', registration_status: 'rejected' }), 'rejected');
  assert.equal(playerReviewState({ status: 'withdrawn', registration_status: 'withdrawn' }), 'withdrawn');
});
