import { test } from 'node:test';
import assert from 'node:assert/strict';
import { removeSponsorAndVerify } from '../../src/lib/sponsorRemoval.js';

test('a lost delete response is reconciled without repeating the delete', async () => {
  let deletes = 0;
  const entity = {
    delete: async () => { deletes++; throw new Error('Failed to fetch'); },
    filter: async () => [],
  };
  assert.deepEqual(await removeSponsorAndVerify('sponsor', entity), { success: true });
  assert.equal(deletes, 1);
});

test('failed removal leaves a clear retry message when the record remains', async () => {
  await assert.rejects(removeSponsorAndVerify('sponsor', {
    delete: async () => { throw new Error('Failed to fetch'); },
    filter: async () => [{ id: 'sponsor' }],
  }), /still listed.*connection/);
});

test('a silent denied deletion cannot display success', async () => {
  await assert.rejects(removeSponsorAndVerify('sponsor', {
    delete: async () => ({ success: true }),
    filter: async () => [{ id: 'sponsor' }],
  }), /permission/);
});

test('an unavailable verification read reports an uncertain outcome', async () => {
  await assert.rejects(removeSponsorAndVerify('sponsor', {
    delete: async () => ({ success: true }),
    filter: async () => { throw new Error('offline'); },
  }), /Could not confirm.*Refresh/);
});
