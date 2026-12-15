import test from 'node:test';
import assert from 'node:assert/strict';
import { rateFor, formatLine, formatsIn, matchMinutes, formatName } from '../../src/lib/statsByFormat.js';

test('format line reads like "4-a-side · 6 apps · 9 goals"', () => {
  assert.equal(formatLine({ code: '4s', name: '4-a-side', apps: 6, g: 9 }), '4-a-side · 6 apps · 9 goals');
  assert.equal(formatLine({ code: '11s', apps: 1, g: 1 }), '11-a-side · 1 app · 1 goal');
  assert.equal(formatName('zz'), 'Other');
});

test('rolling formats use goals per 20 minutes; others per game', () => {
  const r = rateFor({ rolling: true, g: 3, mins: 60, apps: 6 });
  assert.equal(r.label, 'per 20 min');
  assert.equal(r.value, 1);
  const l = rateFor({ rolling: false, g: 5, apps: 10, mins: 900 });
  assert.equal(l.label, 'per game');
  assert.equal(l.value, 0.5);
  assert.equal(rateFor({ rolling: true, g: 2, mins: 0 }), null);
});

test('exact seconds are used when recorded', () => {
  assert.equal(matchMinutes({ secs: 900, mins: 20 }), 15);
  assert.equal(matchMinutes({ mins: 20 }), 20);
  assert.deepEqual(formatsIn([{ format: '4s' }, { format: '11s' }, { format: '4s' }]), ['4s', '11s']);
});

test('career totals never give a goals-per-game across formats', async () => {
  const { totalsOf } = await import('../../src/lib/athlete.js');
  const one = totalsOf([{ format: '11s', g: 2, mins: 90 }, { format: '11s', g: 0, mins: 90 }]);
  assert.equal(one.goalsPerGame, 1);
  const mixed = totalsOf([{ format: '11s', g: 2, mins: 90 }, { format: '4s', g: 3, secs: 900 }]);
  assert.equal(mixed.mixedFormats, true);
  assert.equal(mixed.goalsPerGame, null);
  assert.equal(mixed.minsPerGoal, null);
  assert.equal(mixed.mins, 105);
});
