import assert from 'node:assert/strict';
import test from 'node:test';
import { projectPublicTournament, mergePlayerSeasonStatistics } from '../../src/lib/publicTournamentProjection.js';

const base = {
  current_stage: { id: 'stage-league' },
  players: [
    { id: 'registration-a', tournament_id: 'league', team_id: 'club-a', profile_id: 'profile-a', display_name: 'A Player', goals: 0 },
    { id: 'registration-b', tournament_id: 'league', team_id: 'club-a', profile_id: 'profile-b', display_name: 'B Player', goals: 0 },
  ],
  standings: [
    { id: 'overall-a', tournament_id: 'league', team_id: 'club-a', season_id: 'season', stage_id: null, points: 3 },
    { id: 'league-a', tournament_id: 'league', team_id: 'club-a', season_id: 'season', stage_id: 'stage-league', points: 3, updated_at: '2026-02-01' },
    { id: 'league-a-old', tournament_id: 'league', team_id: 'club-a', season_id: 'season', stage_id: 'stage-league', points: 0, updated_at: '2026-01-01' },
  ],
};

test('profile and registration aliases produce one public row and one scorer entry', () => {
  const rows=[{team_id:'club-a',player_id:'profile-a',goals:1},{team_id:'club-a',player_id:'registration-a',goals:1}];
  const result=projectPublicTournament(base,[],rows,[]);
  assert.equal(result.players.filter(p=>p.id==='registration-a').length,1);
  assert.equal(result.top_scorers.length,1);
  assert.equal(result.top_scorers[0].goals,1);
});

test('the current stage is one public table and older stages remain accessible', () => {
  const result = projectPublicTournament(base, [], [], []);
  assert.equal(result.standings.length, 1);
  assert.equal(result.standings[0].id, 'league-a');
  assert.equal(result.all_standings.length, 2);
});

test('completed match statistics apply to registered players without hiding unused squad members', () => {
  const result = projectPublicTournament(base, [{ id: 'match', status: 'Completed', home_score: 1 }],
    [{ tournament_id: 'league', team_id: 'club-a', player_id: 'profile-a', player_name: 'A Player', goals: 1, appearances: 1 }],
    [{ tournament_player_id: 'registration-a', final_rating: 7.5 }]);
  assert.equal(result.players.length, 2);
  assert.equal(result.players.find(p => p.profile_id === 'profile-a').goals, 1);
  assert.equal(result.players.find(p => p.profile_id === 'profile-a').avg_rating, 7.5);
  assert.equal(result.top_scorers[0].id, 'registration-a');
  assert.equal(result.players.find(p => p.profile_id === 'profile-b').goals, 0);
  assert.equal(result.results[0].id, 'match');
});


test('official player totals replace registration and legacy name aliases without duplicate cards', () => {
  const registrations = [{ id: 'registration', profile_id: 'profile', team_id: 'team', display_name: 'Ezeji Ikenna' }];
  const canonical = [
    { player_id: 'registration', team_id: 'team', player_name: 'Ezeji Ikenna', goals: 2 },
    { player_id: 'name:team:ezeji ikenna', team_id: 'team', player_name: 'Ezeji Ikenna', goals: 2 },
  ];
  const official = [{ profile_id: 'profile', tournament_player_id: 'registration', team_id: 'team', display_name: 'Ezeji Ikenna', goals: 7, statistics_source: 'official_season_snapshot' }];
  const merged = mergePlayerSeasonStatistics(canonical, official, registrations);
  const result = projectPublicTournament({ players: registrations }, [], merged, []);
  assert.equal(result.players.length, 1);
  assert.equal(result.top_scorers.length, 1);
  assert.equal(result.top_scorers[0].goals, 7);
});

test('confirmed projected groups display before the first result without legacy stage rows',()=>{
 const rows=[{id:'a',team_id:'oau',team_name:'OAU',group_name:'Group A',played:0,points:0},{id:'b',team_id:'uenr',team_name:'UENR',group_name:'Group A',played:0,points:0},{id:'c',team_id:'uds',team_name:'UDS',group_name:'Group B',played:0,points:0}];
 const result=projectPublicTournament({standings:rows,current_stage:{id:'legacy-stage'}},[],[],[]);
 assert.equal(result.standings.length,3);assert.deepEqual([...new Set(result.standings.map(r=>r.group_name))],['Group A','Group B']);
});
