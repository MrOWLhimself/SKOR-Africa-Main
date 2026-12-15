import test from 'node:test';
import assert from 'node:assert/strict';
import { FOOTBALL_FORMATS, mergeFormat, formatLabel, formatSummary, startersMessage, formatByCode } from '../../src/lib/footballFormatRules.js';
import { formationsFor, formationSlots } from '../../src/lib/teamOfWeekRules.js';

test('4-a-side defaults match the brief', () => {
  const r = mergeFormat('4s');
  assert.equal(r.players_on_field, 4);
  assert.equal(r.outfield_players, 3);
  assert.equal(r.goalkeeper_mode, 'required');
  assert.equal(r.default_subs, 2);
  assert.equal(r.squad_min, 4);
  assert.equal(r.squad_max, 6);
  assert.equal(r.squad_max_cap, 8);
  assert.equal(r.periods, 2);
  assert.equal(r.period_minutes, 10);
  assert.equal(r.halftime_minutes, 5);
  assert.equal(r.offside, false);
  assert.equal(r.sub_mode, 'rolling');
  assert.equal(r.reentry_allowed, true);
  assert.equal(formatLabel(r), '4-a-side · Rolling subs');
  assert.equal(formatSummary(r), '4 players · squad 4–6 · 2 × 10 min');
  assert.equal(startersMessage(r), 'Pick 4 starters including a goalkeeper');
});

test('formations count outfield players only', () => {
  for (const f of FOOTBALL_FORMATS) {
    if (f.code === 'custom') continue;
    const outfield = f.players_on_field - (f.goalkeeper_mode === 'none' ? 0 : 1);
    for (const shape of f.formations) {
      const sum = shape.split('-').reduce((a, x) => a + Number(x), 0);
      assert.equal(sum, outfield, `${f.code} ${shape}`);
    }
  }
  assert.ok(!formatByCode('4s').formations.includes('1-2-1'), '1-2-1 is a 5-a-side shape');
});

test('overrides win and rolling implies re-entry', () => {
  const r = mergeFormat('11s', { sub_mode: 'rolling', squad_max: 20 });
  assert.equal(r.reentry_allowed, true);
  assert.equal(r.squad_max, 20);
  assert.equal(formatLabel(mergeFormat('11s')), '11-a-side');
  const custom = mergeFormat('custom', { players_on_field: 10 });
  assert.equal(custom.players_on_field, 10);
  assert.equal(custom.squad_max, 21);
});

test('no-goalkeeper message and TOTW shapes from the format', () => {
  assert.equal(startersMessage(mergeFormat('3s')), 'Pick 3 starters');
  assert.deepEqual(formationsFor(4, ['2-1', '1-2', '1-1-1']), ['2-1', '1-2', '1-1-1']);
  assert.deepEqual(formationsFor(4, ['1-2-1']), ['2-1', '1-2', '1-1-1'], 'wrong-size shapes fall back');
  assert.deepEqual(formationSlots('2-1'), { GK: 1, DEF: 2, MID: 0, FWD: 1 });
  assert.equal(formationsFor(11)[0], '4-3-3');
});
