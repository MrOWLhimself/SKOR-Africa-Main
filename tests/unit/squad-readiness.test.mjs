import test from 'node:test';
import assert from 'node:assert/strict';
import { teamsWithoutSquad } from '../../src/lib/squadReadiness.js';
import { similarSquadPlayers } from '../../src/lib/squadNameMatch.js';

const teams = [
  { id: 'a', name: 'Alpha FC', registration_status: 'Approved' },
  { id: 'b', name: 'Bravo FC', registration_status: 'confirmed' },
  { id: 'c', name: 'Charlie FC', registration_status: 'Pending' },
  { id: 'd', name: 'Delta FC', registration_status: 'Confirmed' },
];
const players = [
  { team_id: 'a', status: 'active' },
  { team_id: 'd', status: 'rejected' },
  { team_id: 'd', registration_status: 'withdrawn' },
];

test('approved teams with no active players are flagged', () => {
  assert.deepEqual(teamsWithoutSquad(teams, players).map((t) => t.id), ['b', 'd']);
});

test('pending teams are ignored for fixtures, but included when checking a match', () => {
  assert.deepEqual(teamsWithoutSquad(teams, players, { requireApproved: false }).map((t) => t.id), ['b', 'c', 'd']);
});

test('empty inputs are safe', () => {
  assert.deepEqual(teamsWithoutSquad(), []);
  assert.deepEqual(teamsWithoutSquad(null, null), []);
});

const squad = [
  { tournament_player_id: '1', display_name: 'Adebayo Olumide', jersey_number: 9 },
  { tournament_player_id: '2', display_name: 'Chukwu Emeka' },
  { tournament_player_id: '3', display_name: 'Ola Bisi' },
];

test('typed scorer names suggest close squad matches, exact part first', () => {
  assert.equal(similarSquadPlayers('Olumide', squad)[0].tournament_player_id, '1');
  assert.equal(similarSquadPlayers('adebay', squad)[0].tournament_player_id, '1');
  assert.equal(similarSquadPlayers('Emeka Chukwu', squad)[0].tournament_player_id, '2');
});

test('short or unknown names suggest nothing', () => {
  assert.deepEqual(similarSquadPlayers('Jo', squad), []);
  assert.deepEqual(similarSquadPlayers('Zimmerman', squad), []);
});
