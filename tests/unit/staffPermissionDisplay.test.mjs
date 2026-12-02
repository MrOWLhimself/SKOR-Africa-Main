import { test } from 'node:test';
import assert from 'node:assert/strict';
import { staffPermissionLabels } from '../../src/lib/staffPermissionDisplay.js';

test('renders list and legacy serialized permissions', () => {
  assert.deepEqual(staffPermissionLabels(['manage_staff', 'manage_staff', null]), ['manage_staff']);
  assert.deepEqual(staffPermissionLabels('["manage_matches"]'), ['manage_matches']);
});
test('renders boolean maps without showing denied or truthy string permissions', () => {
  assert.deepEqual(staffPermissionLabels({ manage_matches: true, manage_staff: false, admin: 'false' }), ['manage_matches']);
  assert.deepEqual(staffPermissionLabels('{"manage_matches":true}'), ['manage_matches']);
});
test('invalid data uses role labels safely and explicit empty lists remain empty', () => {
  for (const value of [null, undefined, 1, true, 'invalid', 'null']) {
    assert.deepEqual(staffPermissionLabels(value, ['view']), ['view']);
  }
  assert.deepEqual(staffPermissionLabels([], ['view']), []);
  assert.deepEqual(staffPermissionLabels({}, ['view']), []);
  assert.deepEqual(staffPermissionLabels(null), []);
});
