import test from 'node:test';
import assert from 'node:assert/strict';
import { organizerQueue, scopeSeasonRows, competitionPhase, teamSquad, competitionWorkspaceLink } from '../../src/lib/organizerWorkspace.js';
import { selectCompetitionSeason } from '../../src/lib/competitionWorkspace.js';

test('the current edition opens ahead of an older completed season and a future draft',()=>{
  const seasons=[{id:'old',status:'Ended',start_date:'2025-01-01'},{id:'future',status:'Draft',start_date:'2027-01-01'},{id:'current',status:'Open',start_date:'2026-10-19'}];
  assert.equal(selectCompetitionSeason({},seasons).id,'current');
  assert.equal(selectCompetitionSeason({current_season_id:'old'},seasons).id,'old');
});
test('season scope excludes older editions, conflicting tournament IDs and unassigned rows by default',()=>{
  const season={id:'7',tournament_id:'t7'};
  const rows=[{id:'current',tournament_id:'t7'},{id:'old',tournament_id:'t5',season_id:'7'},{id:'season',season_id:'7'},{id:'unassigned'},{id:'old-season',season_id:'5'}];
  assert.deepEqual(scopeSeasonRows(rows,season).map(r=>r.id),['current','season']);
  assert.deepEqual(scopeSeasonRows(rows,season,{includeUnassigned:true}).map(r=>r.id),['current','season','unassigned']);
  assert.deepEqual(scopeSeasonRows(rows,null),[]);
});
test('today uses Lagos midnight; completed goalless games and cancelled matches need no result',()=>{
  const matches=[
    {id:'today',match_date:'2026-10-20',status:'Scheduled'},
    {id:'live',match_date:'2026-10-19',status:'Live'},
    {id:'done',match_date:'2026-10-19',status:'FULL_TIME',home_score:0,away_score:0},
    {id:'late',match_date:'2026-10-19',status:'Scheduled'},
    {id:'cancelled',match_date:'2026-10-19',status:'Cancelled'},
    {id:'postponed',match_date:'2026-10-19',status:'Postponed'},
    {id:'future',match_date:'2026-10-21',status:'Scheduled'},
    {id:'no-date',status:'Scheduled'},
  ];
  const queue=organizerQueue(matches,[{id:'a',status:'pending'},{id:'b',status:'Approved'}],new Date('2026-10-19T23:20:00Z'));
  assert.deepEqual(queue.today.map(m=>m.id),['today']);
  assert.deepEqual(queue.live.map(m=>m.id),['live']);
  assert.deepEqual(queue.needsResult.map(m=>m.id),['late']);
  assert.deepEqual(queue.upcoming.map(m=>m.id),['future']);
  assert.deepEqual(queue.pending.map(m=>m.id),['a']);
});
test('completion of a group round does not imply that the final has been played',()=>{
  assert.equal(competitionPhase({status:'Open'},[]),'before');
  assert.equal(competitionPhase({status:'Open'},[{status:'Completed',round_name:'Group A'}]),'during');
  assert.equal(competitionPhase({},[{status:'Completed',round_name:'Semi-final'}]),'during');
  assert.equal(competitionPhase({},[{status:'Completed',round_name:'Final'}]),'after');
  assert.equal(competitionPhase({status:'Ended'},[]),'after');
});
test('team squads and deep links retain the selected edition',()=>{
  const players=[{id:'current',team_id:'t7'},{id:'old',team_id:'t5',club_id:'same-club'},{id:'registration',team_registration_id:'r7'}];
  assert.deepEqual(teamSquad(players,{id:'t7',club_id:'same-club'},{id:'r7'}).map(p=>p.id),['current','registration']);
  assert.equal(competitionWorkspaceLink('cup','people','7','t7'),'/organizer/competition?id=cup&section=people&season=7&team=t7');
});
