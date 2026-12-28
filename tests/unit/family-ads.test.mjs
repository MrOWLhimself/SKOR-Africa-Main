import test from 'node:test';
import assert from 'node:assert/strict';
import { FAMILY_BRANDS, FAMILY_ORDER, familyFormatForPlacement, pickFamilyAd, familyHref } from '../../src/lib/familyAds.js';

test('every placement maps to one of the ad shapes', () => {
  assert.equal(familyFormatForPlacement('competition_hero'), 'billboard');
  assert.equal(familyFormatForPlacement('match_lineup_inline'), 'leaderboard');
  assert.equal(familyFormatForPlacement('player_profile_inline'), 'inline');
});

test('slots on the same page show different brands', () => {
  const seen = new Set([0, 1, 2, 3].map((i) => pickFamilyAd({ slot: `s${i}`, page: '/test-page' }).id));
  assert.equal(seen.size, 4);
});

test('every brand has complete copy, including short phone versions', () => {
  for (const id of FAMILY_ORDER) for (const m of FAMILY_BRANDS[id].messages) {
    for (const k of ['eyebrow', 'headline', 'line', 'cta', 'ctaShort', 'headShort', 'url']) assert.ok(m[k], `${id} ${k}`);
    assert.ok(m.ctaShort.length <= 12, `${id} short CTA fits a phone banner`);
  }
});

test('outside links carry campaign tags; SKOR links stay internal', () => {
  const tp = familyHref(FAMILY_BRANDS.ticketpass.messages[0], 'ticketpass', 'match_centre_hero');
  assert.match(tp, /^https:\/\/ticketpass\.ng\/\?utm_source=skor\.africa&utm_medium=house_ad&utm_campaign=skor_family&utm_content=match_centre_hero$/);
  assert.equal(familyHref(FAMILY_BRANDS.skor.messages[0], 'skor', 'x'), '/create/competition');
});
