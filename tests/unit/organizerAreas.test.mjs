import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORGANIZER_AREAS, areaForTab, visibleAreas } from '../../src/lib/organizerAreas.js';

const source = readFileSync(new URL('../../src/pages/CompetitionDashboard.jsx', import.meta.url), 'utf8');
const tabIds = [...source.matchAll(/\{ id: '([\w-]+)', label:/g)].map(m => m[1]);

test('every workspace tab belongs to exactly one area', () => {
  assert.ok(tabIds.length >= 26);
  for (const id of tabIds) assert.equal(ORGANIZER_AREAS.filter(a => a.tabs.includes(id)).length, 1, id);
});

test('fan features are hidden until switched on', () => {
  assert.ok(!visibleAreas(false).some(a => a.id === 'fans'));
  assert.ok(visibleAreas(true).some(a => a.id === 'fans'));
  assert.equal(areaForTab('fantasy').id, 'fans');
  assert.equal(areaForTab('unknown').id, 'today');
});
