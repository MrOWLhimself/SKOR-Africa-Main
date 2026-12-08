import test from 'node:test'; import assert from 'node:assert';
import { friendlyErrorMessage, isNetworkError, installFriendlyToasts } from '../../src/lib/friendlyError.js';
test('network and server errors become plain sentences', () => {
  assert.match(friendlyErrorMessage(new TypeError('Failed to fetch'), { offline: false }), /Connection problem/);
  assert.match(friendlyErrorMessage('TypeError: Load failed', { offline: false }), /Connection problem/);
  assert.match(friendlyErrorMessage('upstream request timeout', { offline: false }), /too long/);
  assert.match(friendlyErrorMessage('504 Gateway Timeout', { offline: false }), /too long|busy/);
  assert.match(friendlyErrorMessage('JWT expired', { offline: false }), /sign in again/);
  assert.match(friendlyErrorMessage('Failed to fetch', { offline: true }), /offline/);
  assert.match(friendlyErrorMessage("TypeError: Cannot read properties of undefined (reading 'id')", { offline: false }), /Something went wrong/);
});
test('app messages stay as they are', () => {
  assert.equal(friendlyErrorMessage('Squad is locked for this match', { offline: false }), 'Squad is locked for this match');
  assert.equal(isNetworkError(new TypeError('Failed to fetch')), true);
  assert.equal(isNetworkError(new Error('Not allowed')), false);
});
test('toast.error is wrapped once', () => {
  const seen = []; const toast = { error: (m) => seen.push(m) };
  installFriendlyToasts(toast); installFriendlyToasts(toast);
  toast.error(new TypeError('Failed to fetch')); toast.error('Saved draft');
  assert.match(seen[0], /Connection problem|offline/); assert.equal(seen[1], 'Saved draft');
});
