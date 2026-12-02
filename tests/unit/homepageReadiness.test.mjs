import test from 'node:test';
import assert from 'node:assert/strict';
import {gamesDestination,gameIsPublished,gameResultIsPublic} from '../../src/lib/gamesDestination.js';
import {followCompetition,competitionDestination} from '../../supabase/functions/telegram-bot-v41/follow.mjs';
import {deliveryRecipients,matchSubscriptionScope} from '../../supabase/functions/telegram-notify/recipients.mjs';

test('Games get an edition destination, while drafts and unverified results remain unpublished',()=>{
 assert.equal(gamesDestination({slug:'gatig-2026'}),'/gatig');
 assert.equal(gamesDestination({slug:'waug-2026'}),'/waug2026');
 assert.equal(gamesDestination({slug:'nuga-unical-2026'}),'/games/nuga-unical-2026');
 assert.equal(gamesDestination({slug:'future-games-2027'}),'/games/future-games-2027');
 assert.equal(gameIsPublished({is_public:false,status:'upcoming'}),false);
 assert.equal(gameIsPublished({is_public:true,status:'Draft'}),false);
 assert.equal(gameIsPublished({is_public:true,status:'completed'}),true);
 assert.equal(gameResultIsPublic({status:'completed',verification_status:'pending'}),false);
 assert.equal(gameResultIsPublic({status:'scheduled',verification_status:'verified'}),false);
 assert.equal(gameResultIsPublic({status:'Completed',verification_status:'Verified'}),true);
});
function followDb(source,existing=[],insertError=null) {
 const writes=[];
 return {writes,from(table){const chain={select(){return chain},eq(){return chain},is(){return chain},maybeSingle(){return Promise.resolve({data:source})},limit(){return Promise.resolve({data:existing})},insert(row){writes.push({table,row});return Promise.resolve({error:insertError})}};return chain;}};
}
test('Competition and Games following persists the source scope, not the registry ID',async()=>{
 for(const [type,field] of [['competition','competition_id'],['game','game_id'],['tournament','tournament_id']]) {
  const db=followDb({is_public:true,status:'upcoming'});
  const record={visibility:'public',discovery_enabled:true,source_type:type,source_id:'canonical-id'};
  await followCompetition(db,123,record);
  assert.equal(db.writes[0].row[field],'canonical-id');assert.equal(db.writes[0].row.chat_id,123);
  const repeat=followDb({is_public:true,status:'upcoming'},[{id:'existing'}]);
  assert.equal((await followCompetition(repeat,123,record)).created,false);assert.equal(repeat.writes.length,0);
 }
 assert.equal(competitionDestination({source_type:'game',slug:'eko-2026'}),'/games/eko-2026');
});
test('Follow rejects private sources and reports write failures rather than claiming success',async()=>{
 const record={visibility:'public',discovery_enabled:true,source_type:'competition',source_id:'canonical-id'};
 const db=followDb({is_public:false,status:'upcoming'});
 await assert.rejects(followCompetition(db,123,record),/not been published/);assert.equal(db.writes.length,0);
 await assert.rejects(followCompetition(followDb({is_public:true,status:'active'},[],{message:'write denied'}),123,record),error=>error.message==='write denied');
 const race=followDb({is_public:true,status:'active'},[],{code:'23505'});
 assert.equal((await followCompetition(race,123,record)).created,false);
});
test('Overlapping subscription scopes deliver once and respect notification preferences',()=>{
 const rows=[{chat_id:1,alert_goals:false},{chat_id:1,alert_goals:true},{chat_id:2,alert_goals:false},{chat_id:3,alert_goals:true}];
 assert.deepEqual(deliveryRecipients(rows,'goal').map(row=>row.telegram_chat_id),[1,3]);
 assert.equal(deliveryRecipients(rows,'standings').length,3);
});
test('Match alerts resolve competition and Games from canonical tournament links',async()=>{
 const client={from(table){const chain={select(){return chain},eq(){return chain},in(){return chain},maybeSingle(){return Promise.resolve({data:table==='matches'?{tournament_id:'tour',competition_id:'comp'}:{competition_id:'comp'}})},then(resolve){return Promise.resolve({data:table==='game_sport_competition_links'?[{game_sport_id:'sport'}]:[{game_id:'games'}]}).then(resolve)}};return chain;}};
 assert.deepEqual(await matchSubscriptionScope(client,{match_id:'match'}),{tournamentId:'tour',competitionId:'comp',gameIds:['games']});
});
