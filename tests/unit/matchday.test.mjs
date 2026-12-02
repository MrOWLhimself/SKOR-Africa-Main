import test from 'node:test';
import assert from 'node:assert/strict';
import { attendanceBadge, fanCheckinFrom, fanCheckinUrl, gateCounts, motmShares, passCodeFrom, passUrl } from '../../src/lib/matchdayRules.js';

test('pass codes from scans', () => {
  assert.equal(passCodeFrom('https://skor.africa/pass/ab12CD34ef'), 'AB12CD34EF');
  assert.equal(passCodeFrom(' 7F3A9C1B2D '), '7F3A9C1B2D');
  assert.equal(passCodeFrom('{"player_id":"x"}'), null);
  assert.equal(passUrl('https://skor.africa', 'AB12'), 'https://skor.africa/pass/AB12');
});

test('fan check-in links', () => {
  const url = fanCheckinUrl('https://skor.africa', 'match 1', 'K3Y9');
  assert.equal(url, 'https://skor.africa/checkin/match%201?k=K3Y9');
  assert.deepEqual(fanCheckinFrom(url), { matchId: 'match 1', key: 'K3Y9' });
  assert.equal(fanCheckinFrom('https://skor.africa/pass/ABCDEF12'), null);
});

test('gate counts and badges', () => {
  const c = gateCounts([{ side: 'home', entry: { status: 'entered' } }, { side: 'home', eligibility: { verdict: 'deny' }, entry: { status: 'denied' } }, { side: 'away' }]);
  assert.deepEqual(c.home, { entered: 1, denied: 1, total: 2, blocked: 1 });
  assert.equal(c.away.total, 1);
  assert.deepEqual(attendanceBadge(0), { label: null, next: { at: 1, label: 'I was there', left: 1 } });
  assert.equal(attendanceBadge(6).label, 'Loyal fan');
  assert.equal(attendanceBadge(6).next.left, 4);
});

test('motm shares sort by votes', () => {
  const r = motmShares([{ id: 'a', votes: 2 }, { id: 'b', votes: 6 }], 8);
  assert.deepEqual(r.map((x) => [x.id, x.share]), [['b', 75], ['a', 25]]);
});
