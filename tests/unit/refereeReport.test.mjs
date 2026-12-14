import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMinute, halfTimeScore, shortCode } from '../../src/lib/refereeReportRules.js';

test('stoppage-time minutes', () => {
  assert.equal(formatMinute(46, 'FIRST_HALF', 45), "45+1'");
  assert.equal(formatMinute(48, 'FIRST_HALF', 45), "45+3'");
  assert.equal(formatMinute(48, 'SECOND_HALF', 45), "48'");
  assert.equal(formatMinute(93, 'SECOND_HALF', 45), "90+3'");
  assert.equal(formatMinute(32, 'FIRST_HALF', 30), "30+2'");
  assert.equal(formatMinute(null, 'FIRST_HALF'), '—');
});
test('half-time score from events', () => {
  const m = { home_team_id: 'h', away_team_id: 'a' };
  const ev = [{ event_type: 'goal', team_id: 'a', minute: 2, period: 'FIRST_HALF' }, { event_type: 'goal', team_id: 'h', minute: 5, period: 'FIRST_HALF' },
    { event_type: 'own_goal', team_id: 'a', minute: 46, period: 'FIRST_HALF' }, { event_type: 'goal', team_id: 'h', minute: 48, period: 'SECOND_HALF' }];
  assert.deepEqual(halfTimeScore(ev, m), { home: 2, away: 1 });
});
test('team codes', () => {
  assert.equal(shortCode('University for Development Studies'), 'UDS');
  assert.equal(shortCode('Geography'), 'GEOG');
});

test('a late correction for 20\' saved during the second half counts in the half-time score', () => {
  const m = { home_team_id: 'h', away_team_id: 'a' };
  const ev = [
    { event_type: 'goal', team_id: 'h', minute: 20, period: 'SECOND_HALF' },
    { event_type: 'goal', team_id: 'a', minute: 47, period: 'FIRST_HALF' },
    { event_type: 'goal', team_id: 'a', minute: 70, period: 'SECOND_HALF' },
  ];
  assert.deepEqual(halfTimeScore(ev, m), { home: 1, away: 1 });
});
