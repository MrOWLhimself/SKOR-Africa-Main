import test from 'node:test';
import assert from 'node:assert/strict';
import {selectCompetitionSeason,tournamentWorkspaceUrl,readWorkspaceRows,completedMatch} from '../../src/lib/competitionWorkspace.js';
import {commercialIsDeliverable} from '../../src/lib/commercialEligibility.js';
test('configured current season wins over later draft and routes to tournament operations',()=>{
  const seasons=[{id:'future',start_date:'2027-01-01',tournament_id:'new'},{id:'active',start_date:'2026-01-01',tournament_id:'current'}];
  const selected=selectCompetitionSeason({current_season_id:'active'},seasons);
  assert.equal(selected.id,'active');assert.equal(tournamentWorkspaceUrl(selected),'/organizer/tournament?id=current');
  assert.equal(tournamentWorkspaceUrl(selected,'fixtures'),'/settings?tournament=current#tournament-setup');
  assert.equal(tournamentWorkspaceUrl({id:'setup'}),'/season?id=setup');
  assert.equal(completedMatch({status:'FULL_TIME'}),true);
});
test('workspace reads every page and propagates query failures',async()=>{
  const rows=Array.from({length:2477},(_,id)=>({id}));
  const result=await readWorkspaceRows(()=>({range:async(a,b)=>({data:rows.slice(a,b+1)})}));
  assert.equal(result.length,2477);
  await assert.rejects(()=>readWorkspaceRows(()=>({range:async()=>({error:new Error('denied')})})),/denied/);
});
const assignment=(targeting={})=>({status:'active',commercial_campaigns:{id:'c',status:'live',approval_status:'live',targeting},commercial_creatives:{campaign_id:'c',status:'approved'}});
test('institution and sport targeting cannot leak to another page or a missing context',()=>{
  const row=assignment({institution_id:'a',sport_slug:'volleyball'});
  assert.equal(commercialIsDeliverable(row,{institution_id:'a',sport_slug:'volleyball'}),true);
  assert.equal(commercialIsDeliverable(row,{institution_id:'b',sport_slug:'volleyball'}),false);
  assert.equal(commercialIsDeliverable(row,{institution_id:'a'}),false);
  assert.equal(commercialIsDeliverable(row,{}),false);
});
test('approval, assignment, scope, dates and creative ownership all gate ads',()=>{
  const now=Date.parse('2026-09-30T12:00:00Z');
  const row=assignment();assert.equal(commercialIsDeliverable(row,{},now),true);
  row.commercial_campaigns.ends_at='2026-09-30T12:00:00Z';assert.equal(commercialIsDeliverable(row,{},now),false);
  delete row.commercial_campaigns.ends_at;
  row.commercial_campaigns.approval_status='pending';assert.equal(commercialIsDeliverable(row,{},now),false);
  row.commercial_campaigns.approval_status='live';row.commercial_creatives.campaign_id='other';assert.equal(commercialIsDeliverable(row,{},now),false);
  row.commercial_creatives.campaign_id='c';row.competition_id='cup';assert.equal(commercialIsDeliverable(row,{},now),false);
  assert.equal(commercialIsDeliverable(row,{competition_id:'cup'},now),true);
});
