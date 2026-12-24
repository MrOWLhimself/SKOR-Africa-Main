import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCompetitionWhatsApp } from '../../src/lib/competitionContact.js';

test('local Nigerian numbers are accepted and stored with +234', () => {
  assert.equal(normalizeCompetitionWhatsApp('0803 123 4567'), '+2348031234567');
  assert.equal(normalizeCompetitionWhatsApp('08031234567'), '+2348031234567');
  assert.equal(normalizeCompetitionWhatsApp('+234 803 123 4567'), '+2348031234567');
  assert.equal(normalizeCompetitionWhatsApp('2348031234567'), '+2348031234567');
});

test('other countries with a country code are accepted', () => {
  assert.equal(normalizeCompetitionWhatsApp('+44 7700 900123'), '+447700900123');
});

test('empty or invalid numbers are refused with a helpful message', () => {
  for (const bad of ['', '12345', '0803', 'abc']) assert.throws(() => normalizeCompetitionWhatsApp(bad), /0803 123 4567/);
});
