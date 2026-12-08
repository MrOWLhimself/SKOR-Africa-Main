import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// coach.js imports the Supabase client through an alias, so load only the pure helpers from its source.
const src = readFileSync(new URL('../../src/lib/coach.js', import.meta.url), 'utf8');
const helpers = src.slice(src.indexOf('export const AVAILABILITY')).replace(/export /g, '');
const { availabilityCounts, kickoffAt, countdown } = new Function(`${helpers}; return { availabilityCounts, kickoffAt, countdown };`)();

test('suspension wins over availability in the counts', () => {
  const c = availabilityCounts([{ status: 'available' }, { status: 'doubtful' }, { status: 'injured' }, { status: 'unavailable' }, { status: 'available', suspended: true }]);
  assert.deepEqual(c, { available: 1, doubtful: 1, out: 2, suspended: 1 });
});

test('kick-off and countdown', () => {
  const k = kickoffAt('2026-12-11', '16:00');
  assert.equal(k.timed, true);
  assert.equal(countdown(k.at, k.at.getTime() - 3 * 86400000), 'in 3 days');
  assert.equal(countdown(k.at, k.at.getTime() - (5 * 60 + 20) * 60000), 'in 5 h 20 min');
  assert.equal(countdown(k.at, k.at.getTime() + 1), 'started');
  assert.equal(kickoffAt(null), null);
});
