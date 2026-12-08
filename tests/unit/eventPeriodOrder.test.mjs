import test from 'node:test'; import assert from 'node:assert';
import { matchEventHalf, compareMatchEvents } from '../../src/lib/matchEventPeriods.js';
test('late correction 20 during second half is first half', () => {
  assert.equal(matchEventHalf({ minute: 20, period: 'SECOND_HALF', event_type: 'yellow_card' }), 'first');
  const evs = [{ id: 'b', minute: 46, period: 'SECOND_HALF' }, { id: 'c', minute: 70, period: 'SECOND_HALF' }, { id: 'a', minute: 48, period: 'FIRST_HALF' }, { id: 'z', minute: 20, period: 'SECOND_HALF' }];
  assert.deepEqual(evs.sort(compareMatchEvents({})).map(e => e.id), ['z', 'a', 'b', 'c']);
});
