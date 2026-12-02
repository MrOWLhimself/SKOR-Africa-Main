import test from 'node:test';
import assert from 'node:assert/strict';
import {readCompetition,resolveScope,dedupeStandings,aggregatePlayers,fields} from '../../supabase/functions/skor-plugin-mcp/reads.mjs';
function database(overrides={},assigned=false) {
  const tables={competitions:[{id:'c',slug:'cup',name:'Cup',sport:'volleyball',is_public:true,current_season_id:'s'}],tournaments:[{id:'t',competition_id:'c',season_id:'s',is_public:true,status:'live'}],...overrides};
  return {rpc:async()=>({data:assigned?{id:'c'}:null}),from(table){
    let rows=[...(tables[table]||[])],columns=null;
    const q={select(c){columns=c.split(',');return q},eq(k,v){rows=rows.filter(r=>r[k]===v);return q},in(k,v){rows=rows.filter(r=>v.includes(r[k]));return q},not(k,op,v){rows=rows.filter(r=>!v.slice(1,-1).split(',').includes(r[k]));return q},gt(k,v){rows=rows.filter(r=>r[k]>v);return q},order(){return q},limit(n){rows=rows.slice(0,n);return q},range(a,b){rows=rows.slice(a,b+1);return q},then(resolve){return Promise.resolve({data:rows.map(r=>Object.fromEntries(columns.map(k=>[k,r[k]])))}).then(resolve)}};return q;
  }};
}
test('private competition and out-of-scope match are rejected',async()=>{
  await assert.rejects(()=>resolveScope(database({competitions:[{id:'c',is_public:false}]}),{competition_id:'c'}),/access denied/);
  await assert.rejects(()=>readCompetition(database({matches:[{id:'other',tournament_id:'private'}]}),'events',{competition_id:'c',match_id:'other'}),/not found/);
});
test('current season excludes older editions and uppercase results are recognised',async()=>{
  const db=database({tournaments:[{id:'t',competition_id:'c',season_id:'s',is_public:true},{id:'old',competition_id:'c',season_id:'old',is_public:true}],matches:[{id:'m',tournament_id:'t',status:'COMPLETED',match_date:'2026-09-29'},{id:'old-m',tournament_id:'old',status:'completed'},{id:'hidden',tournament_id:'t',status:'completed',publication_status:'hidden'}]});
  const result=await readCompetition(db,'results',{competition_id:'c'});
  assert.deepEqual(result.items.map(r=>r.id),['m']);assert.equal(result.season_id,'s');
});
test('missing current season requires explicit historical scope',async()=>{
  const db=database({competitions:[{id:'c',is_public:true}],tournaments:[{id:'t',competition_id:'c',season_id:'a',is_public:true},{id:'old',competition_id:'c',season_id:'b',is_public:true}]});
  await assert.rejects(()=>resolveScope(db,{competition_id:'c'}),/Specify season_id/);
});
test('public events include uppercase confirmed but exclude rejected and official-only records',async()=>{
  const db=database({matches:[{id:'m',tournament_id:'t'}],match_events:[{id:'yes',match_id:'m',official_visibility:'PUBLIC',status:'CONFIRMED'},{id:'no',match_id:'m',official_visibility:'PUBLIC',status:'rejected'},{id:'private',match_id:'m',official_visibility:'official',status:'approved'}]});
  const result=await readCompetition(db,'events',{competition_id:'c',match_id:'m'});assert.deepEqual(result.items.map(r=>r.id),['yes']);
});
test('standings replaces stale duplicate but preserves groups and stages',()=>{
  const rows=dedupeStandings([{team_id:'a',group_name:'A',points:1,updated_at:'2026-01-01'},{team_id:'a',group_name:'A',points:3,updated_at:'2026-02-01'},{team_id:'a',group_name:'B',points:2}]);
  assert.equal(rows.length,2);assert.equal(rows.find(r=>r.group_name==='A').points,3);
});
test('pagination and allowlists do not expose contacts or payment fields',async()=>{
  const db=database({teams:[{id:'a',tournament_id:'t',name:'A',manager_email:'private'},{id:'b',tournament_id:'t',name:'B'}]});
  const result=await readCompetition(db,'clubs',{competition_id:'c',limit:1});assert.equal(result.has_more,true);assert.equal(result.items.length,1);assert.equal('manager_email' in result.items[0],false);
  for(const value of Object.values(fields))assert.doesNotMatch(value,/email|phone|payment|created_by|report|whatsapp/);
});
test('season leaderboard uses one canonical identity across tournaments',()=>{
  const rows=aggregatePlayers([{profile_id:'p',tournament_id:'a',team_id:'x',goals:2},{profile_id:'p',tournament_id:'b',team_id:'y',goals:3}]);
  assert.equal(rows.length,1);assert.equal(rows[0].goals,5);assert.deepEqual(rows[0].team_ids,['x','y']);
});
test('sport engine returns recorded sets and hides unverified public results',async()=>{
  const db=database({sport_engine_bindings:[{id:'b',tournament_id:'t'}],sport_engine_events:[{id:'e',binding_id:'b',status:'completed',verification_status:'verified'},{id:'pending',binding_id:'b',status:'completed',verification_status:'pending'}],sport_engine_event_units:[{id:'u',binding_id:'b',event_id:'e',unit_number:1,unit_type:'set',home_score:25,away_score:20}]});
  const result=await readCompetition(db,'sport_results',{competition_id:'c',event_status:'results'});assert.equal(result.items.length,1);assert.equal(result.items[0].units[0].home_score,25);
});
test('Games reads follow selected competition links and exclude other genders and pending results',async()=>{
  const db=database({game_sport_competition_links:[{id:'l',competition_id:'c',game_sport_id:'gs',gender:'men',tournament_id:'t',status:'active'}],game_sports:[{id:'gs',game_id:'g',slug:'volleyball'}],multi_sport_games:[{id:'g',is_public:true,status:'completed'}],game_events:[{id:'yes',game_id:'g',sport_id:'gs',gender:'male',status:'completed',verification_status:'verified'},{id:'women',game_id:'g',sport_id:'gs',gender:'female',status:'completed',verification_status:'verified'},{id:'pending',game_id:'g',sport_id:'gs',gender:'male',status:'completed',verification_status:'pending'}],game_event_sets:[{id:'set',event_id:'yes',set_number:1,home_score:25,away_score:20}]});
  const result=await readCompetition(db,'games',{competition_id:'c',games_kind:'results'});
  assert.deepEqual(result.items.map(r=>r.id),['yes']);assert.equal(result.items[0].legacy_sets[0].home_score,25);
});
test('Games athlete entries exclude health, contacts and student identifiers',async()=>{
  const db=database({game_sport_competition_links:[{id:'l',competition_id:'c',game_sport_id:'gs',gender:'women',tournament_id:'t',status:'active'}],game_sports:[{id:'gs',game_id:'g'}],multi_sport_games:[{id:'g',is_public:true,status:'completed'}],game_athlete_sport_entries:[{id:'entry',game_id:'g',sport_id:'gs',athlete_id:'a',status:'approved'}],game_athletes:[{id:'a',game_id:'g',gender:'female',full_name:'Athlete',profile_id:'p',email:'private',date_of_birth:'private',medical_clearance_status:'private',student_id:'private'}]});
  const result=await readCompetition(db,'games',{competition_id:'c',games_kind:'athletes'});
  assert.equal(result.items[0].athlete.profile_id,'p');
  for(const key of ['email','date_of_birth','medical_clearance_status','student_id'])assert.equal(key in result.items[0].athlete,false);
});
