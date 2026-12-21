import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADMIN_GROUPS, ALL_PANELS, ALL_TOOLS, resolveAdminTab, searchAdmin } from '../../src/lib/adminNav.js';

const app = readFileSync(new URL('../../src/App.jsx', import.meta.url), 'utf8');
const adminPage = readFileSync(new URL('../../src/pages/Admin.jsx', import.meta.url), 'utf8');
const routes = [...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1]);
const routeRe = routes.map((r) => new RegExp(`^${r.replace(/:[^/]+/g, '[^/]+').replace(/\*/g, '.*')}/?$`));

test('every admin panel id is unique and has a lazy component', () => {
  const ids = ALL_PANELS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(adminPage, new RegExp(`\\b${id}: React\\.lazy\\(`), `panel ${id} has no component`);
});

test('every admin tool link points at a real route', () => {
  for (const t of ALL_TOOLS) assert.ok(routeRe.some((re) => re.test(t.to)), `no route for ${t.to}`);
});

test('old tab names still open the right panel', () => {
  assert.equal(resolveAdminTab('command'), 'overview');
  assert.equal(resolveAdminTab('events'), 'tournaments');
  assert.equal(resolveAdminTab('blog'), 'newsroom');
  assert.equal(resolveAdminTab('seo'), 'seo');
  assert.equal(resolveAdminTab('nope'), 'overview');
  assert.equal(resolveAdminTab(null), 'overview');
});

test('admin search finds panels and tools', () => {
  assert.equal(searchAdmin('')[0], undefined);
  assert.ok(searchAdmin('paystack').some((r) => r.id === 'paystack'));
  assert.ok(searchAdmin('transfers').some((r) => r.to === '/admin/player-movement-verification'));
  assert.ok(ADMIN_GROUPS.length >= 6);
});
