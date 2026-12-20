import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bannerKind, freshBanners, castOptions, basketballClock, basketballPeriod, fmtGameClock, BANNER_MS } from '../../src/lib/castOverlay.js';

const P = (q) => new URLSearchParams(q);

test('banner kinds: goal 9s; yellow, red and substitution 6s; others none', () => {
  assert.equal(bannerKind('penalty_goal'), 'goal');
  assert.equal(bannerKind('YELLOW_CARD'), 'yellow');
  assert.equal(bannerKind('second_yellow'), 'red');
  assert.equal(bannerKind('substitution'), 'sub');
  assert.equal(bannerKind('corner'), null);
  assert.equal(BANNER_MS.goal, 9000);
  assert.equal(BANNER_MS.sub, 6000);
});

test('first snapshot shows no old banners; later events queue in order, capped at 3', () => {
  const ev = [{ id: 1, type: 'goal' }, { id: 2, type: 'corner' }];
  const a = freshBanners(ev, null);
  assert.deepEqual(a.fresh, []);
  const b = freshBanners([...ev, { id: 3, type: 'yellow_card' }, { id: 4, type: 'substitution' }], a.seen);
  assert.deepEqual(b.fresh.map((e) => [e.id, e.kind]), [[3, 'yellow'], [4, 'sub']]);
  const c = freshBanners([...ev, { id: 3, type: 'yellow_card' }, { id: 4, type: 'substitution' }], b.seen);
  assert.deepEqual(c.fresh, []);
  const burst = Array.from({ length: 6 }, (_, i) => ({ id: 10 + i, type: 'goal' }));
  assert.deepEqual(freshBanners(burst, new Set()).fresh.map((e) => e.id), [13, 14, 15]);
});

test('link options override organiser settings; bad values fall back', () => {
  const snap = { sport: 'football', settings: { scorebug_position: 'bottom-right', accent_color: '#112233' } };
  assert.deepEqual(castOptions(P(''), snap), { layout: 'bottom-right', template: 'football', theme: 'dark', accent: '#112233' });
  assert.deepEqual(castOptions(P('layout=top&theme=light&accent=ff8a3b'), snap), { layout: 'top-center', template: 'football', theme: 'light', accent: '#ff8a3b' });
  assert.equal(castOptions(P('layout=middle&accent=red'), snap).layout, 'bottom-right');
  assert.equal(castOptions(P('accent=red'), snap).accent, '#112233');
  assert.equal(castOptions(P(''), { sport: 'basketball', basketball: { quarter: 1 } }).template, 'basketball');
  assert.equal(castOptions(P('template=football'), { sport: 'basketball', basketball: {} }).template, 'football');
  assert.equal(castOptions(P(''), { sport: 'basketball' }).template, 'football');
});

test('basketball clock counts down from the snapshot and stops at zero', () => {
  const t0 = Date.parse('2026-12-20T10:00:00Z');
  const snapAt = new Date(t0).toISOString();
  assert.equal(basketballClock({ clock_seconds: 300, clock_running: true }, snapAt, t0 + 10500), 290);
  assert.equal(basketballClock({ clock_seconds: 300, clock_running: false }, snapAt, t0 + 60000), 300);
  assert.equal(basketballClock({ clock_seconds: 5, clock_running: true }, snapAt, t0 + 60000), 0);
  assert.equal(basketballClock(null, snapAt, t0), null);
  assert.equal(basketballPeriod(3, 4), 'Q3');
  assert.equal(basketballPeriod(5, 4), 'OT');
  assert.equal(basketballPeriod(6, 4), 'OT2');
  assert.equal(fmtGameClock(372), '6:12');
});
