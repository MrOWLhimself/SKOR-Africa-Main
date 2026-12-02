import test from 'node:test';
import assert from 'node:assert/strict';
import { scorePick, slipRange, kickoffAt, closesIn, predictionStatus } from '../../src/lib/predictionRules.js';

test('exact score with max confidence and side picks', () => {
  const r = scorePick({ home: 2, away: 1, confidence: 'max', extras: { btts: 'Yes', over_under: 'Over' } }, { home: 2, away: 1 });
  assert.equal(r.points, 23); // (3+4)*3 + 1 + 1
  assert.deepEqual(r.items.map((i) => i.key), ['outcome', 'exact', 'boost', 'btts', 'over_under']);
});
test('wrong result with high confidence costs 2', () => {
  const r = scorePick({ home: 2, away: 1, confidence: 'high', extras: { btts: 'Yes' } }, { home: 0, away: 1 });
  assert.equal(r.points, -2);
  assert.equal(r.outcome, 'away');
});
test('result only, first scorer and motm match case-insensitively', () => {
  const r = scorePick({ home: 1, away: 0, confidence: 'normal', extras: { first_scorer: 'Usman Nasiru', motm: 'usman nasiru' } },
    { home: 3, away: 1, firstScorer: 'usman nasiru ', motm: 'Usman Nasiru' });
  assert.equal(r.points, 8); // 3 + 3 + 2
});
test('slip range', () => {
  assert.equal(slipRange({ home: '', away: '1' }), null);
  assert.deepEqual(slipRange({ home: '1', away: '1', confidence: 'max', extras: { motm: 'A', btts: 'No' } }), { best: 24, worst: -5, side: 3 });
});
test('kickoff is Lagos time', () => {
  assert.equal(kickoffAt({ match_date: '2026-11-04', match_time: '16:00' }).toISOString(), '2026-11-04T15:00:00.000Z');
  assert.equal(kickoffAt({ match_date: '2026-11-04', match_time: '9:30 AM' }).toISOString(), '2026-11-04T08:30:00.000Z');
  assert.equal(kickoffAt({}), null);
  assert.equal(closesIn({ match_date: '2026-11-04', match_time: '16:00' }, Date.parse('2026-11-04T13:30:00Z')), 'Closes in 1h 30m');
  assert.equal(closesIn({ match_date: '2026-11-04', match_time: '16:00' }, Date.parse('2026-11-04T15:00:00Z')), 'Closed');
});
test('status labels', () => {
  assert.equal(predictionStatus({ is_settled: false }).label, 'Awaiting result');
  assert.equal(predictionStatus({ is_settled: true, actual_outcome: 'void' }).tone, 'void');
  assert.equal(predictionStatus({ is_settled: true, actual_outcome: 'home', predicted_outcome: 'home', points_awarded: 7, actual_payload: { items: [{ key: 'exact' }] } }).label, 'Exact score · +7 pts');
  assert.equal(predictionStatus({ is_settled: true, actual_outcome: 'away', predicted_outcome: 'home', points_awarded: -5 }).label, '-5 pts');
});
