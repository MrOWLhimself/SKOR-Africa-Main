import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalMatchPeriod } from '../../src/lib/canonicalMatchPeriod.js';
test('operator labels use the shared match state vocabulary', () => {
  for (const [input, output] of [
    ['1st Half', 'FIRST_HALF'], ['First Half', 'FIRST_HALF'],
    ['FIRST_HALF', 'FIRST_HALF'], ['2nd Half', 'SECOND_HALF'],
    ['Half Time', 'HALF_TIME'], ['Penalties', 'PENALTY_SHOOTOUT'],
    ['Extra Time', 'EXTRA_TIME_FIRST_HALF'], ['Full Time', 'FULL_TIME'],
  ]) assert.equal(canonicalMatchPeriod(input), output);
});
