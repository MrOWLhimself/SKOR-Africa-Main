import test from 'node:test';
import assert from 'node:assert/strict';
import { clubTodos, entryState, formRecord, lineupHref, lineupState, resultLetter } from '../../src/lib/clubHubRules.js';

test('result letters and record', () => {
  assert.equal(resultLetter({ goals_for: 2, goals_against: 1 }), 'W');
  assert.equal(resultLetter({ goals_for: 0, goals_against: 0 }), 'D');
  assert.equal(resultLetter({ goals_for: null, goals_against: 1 }), '-');
  assert.deepEqual(formRecord([{ goals_for: 1, goals_against: 0 }, { goals_for: 1, goals_against: 3 }, { goals_for: 2, goals_against: 2 }]), { W: 1, D: 1, L: 1 });
});
test('states', () => {
  assert.equal(lineupState('SUBMITTED').done, true);
  assert.equal(lineupState('DRAFT').label, 'Lineup draft');
  assert.equal(lineupState(null).done, false);
  assert.equal(entryState({ registration_status: 'Completed' }).tone, 'good');
  assert.equal(entryState({ registration_status: 'pending' }).tone, 'warn');
  assert.equal(entryState({ registration_status: null }).tone, 'good');
});
test('todos put the missing lineup first', () => {
  const hub = { squad: [{ status: 'active', has_phone: false, jersey_number: null }], upcoming: [{ id: 'm1', team_id: 't1', tournament_id: 'x', opponent: 'Tonic' }],
    competitions: [{ team_id: 't1', tournament_name: 'Cup', squad_count: 0, tournament_status: 'active' }], open_competitions: [] };
  const t = clubTodos(hub);
  assert.equal(t[0].key, 'lineup');
  assert.equal(t[0].href, lineupHref(hub.upcoming[0]));
  assert.deepEqual(t.map((x) => x.key), ['lineup', 'squad', 'phone', 'numbers', 'reg-t1']);
  assert.deepEqual(clubTodos(null), []);
});
