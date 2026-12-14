import test from 'node:test';
import assert from 'node:assert/strict';
import { awardLabel, footballGoalSummary, isAwardedResult, isWalkover } from '../../src/lib/footballResults.js';

const played = { status: 'Completed', home_score: 2, away_score: 1 };
const awarded = { status: 'Completed', home_score: 3, away_score: 0, result_type: 'awarded', awarded_decision: { original_home_score: 0, original_away_score: 1 } };
const walkover = { status: 'Completed', home_score: 3, away_score: 0, result_type: 'walkover' };

test('awarded and walkover results are recognised and labelled', () => {
  assert.equal(isWalkover(walkover), true);
  assert.equal(isAwardedResult(awarded), true);
  assert.equal(isAwardedResult(played), false);
  assert.equal(awardLabel(awarded), 'Awarded result · Played 0–1');
  assert.equal(awardLabel(walkover), 'Awarded walkover · Match not played');
});

test('goal totals count goals actually scored, not awarded scorelines', () => {
  const s = footballGoalSummary([played, awarded, walkover, { status: 'Scheduled', home_score: 0, away_score: 0 }]);
  assert.deepEqual(s, { playedGoals: 4, awardedGoals: 6, playedMatches: 2, awardedMatches: 2 });
});
