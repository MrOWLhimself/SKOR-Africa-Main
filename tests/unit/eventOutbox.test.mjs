import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { queueEvent, readOutbox, flushOutbox, dropQueued, outboxCount, shouldQueue, outboxRpcParams } = await import('../../src/lib/eventOutbox.js');

const ev = (id, extra = {}) => ({ match_id: 'm1', team_id: 't1', event_type: 'goal', minute: 20, event_second: 5, mutation_id: id, metadata: { client_source: 'SKOR_MATCH_DESK' }, ...extra });

test('network failures are queued, server rejections are not', () => {
  assert.equal(shouldQueue(new TypeError('Failed to fetch')), true);
  assert.equal(shouldQueue({ message: 'The request timed out' }), true);
  assert.equal(shouldQueue({ message: 'Match is not live' }), false);
});

test('queue keeps one copy per mutation id and can drop an entry', () => {
  store.clear();
  queueEvent(ev('a')); queueEvent(ev('a')); queueEvent(ev('b'));
  assert.equal(outboxCount('m1'), 2);
  assert.equal(dropQueued('a'), true);
  assert.deepEqual(readOutbox().map((p) => p.mutation_id), ['b']);
});

test('flush sends in order, removes rejected entries and stops on a network failure', async () => {
  store.clear();
  ['a', 'b', 'c', 'd'].forEach((id) => queueEvent(ev(id)));
  const sent = [];
  const r = await flushOutbox(async (p) => {
    if (p.mutation_id === 'b') throw new Error('Player is suspended');
    if (p.mutation_id === 'c') throw new TypeError('Failed to fetch');
    sent.push(p.mutation_id);
  });
  assert.deepEqual(sent, ['a']);
  assert.equal(r.sent, 1);
  assert.deepEqual(r.rejected.map((x) => x.mutation_id), ['b']);
  assert.deepEqual(readOutbox().map((p) => p.mutation_id), ['c', 'd']);
});

test('the same mutation id is sent again, so a retry cannot duplicate the event', () => {
  const p = outboxRpcParams(ev('z'));
  assert.equal(p.p_mutation_id, 'z');
  assert.equal(p.p_minute, 20);
  assert.equal(p.p_metadata.client_source, 'SKOR_MATCH_DESK_OFFLINE_SYNC');
});
