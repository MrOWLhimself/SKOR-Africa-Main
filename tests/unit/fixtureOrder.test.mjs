import test from 'node:test';
import assert from 'node:assert/strict';
import { sortFixtures } from '../../src/lib/fixtureOrder.js';

test('dated fixtures come before undated ones', () => {
  const out = sortFixtures([
    { id: 'lss', round_number: 2, match_date: null },
    { id: 'finsa', round_number: 1, match_date: '2026-11-04', match_time: '14:45' },
    { id: 'early', round_number: 1, match_date: '2026-11-04', match_time: '9:00' },
    { id: 'r1nodate', round_number: 1, match_date: null },
  ]).map((m) => m.id);
  assert.deepEqual(out, ['early', 'finsa', 'r1nodate', 'lss']);
});
