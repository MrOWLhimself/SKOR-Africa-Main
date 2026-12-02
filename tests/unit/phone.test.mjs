import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMobile, isValidMobile } from '../../src/lib/phone.js';
test('Nigerian and international mobiles are normalised', () => {
  assert.equal(normalizeMobile('0803 123 4567'), '+2348031234567');
  assert.equal(normalizeMobile('+234 803 123 4567'), '+2348031234567');
  assert.equal(normalizeMobile('2349131234567'), '+2349131234567');
  assert.equal(normalizeMobile('+44 7911 123456'), '+447911123456');
});
test('invalid numbers are rejected', () => {
  for (const v of ['', null, '0123456789', '08031234', '+234 123 456 7890', 'abc']) assert.equal(isValidMobile(v), false, String(v));
});
