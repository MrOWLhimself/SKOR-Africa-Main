import test from 'node:test';
import assert from 'node:assert/strict';
import { readClubFixtures } from '../../src/lib/clubManagerFixtures.js';
test('loads club and team fixtures without registrations, paginates and deduplicates', async () => {
 const teamRows = Array.from({length:501}, (_,i)=>({id:String(i)}));
 const client = {from:()=>({select:()=>({eq:(column,id)=>({order:()=>({range:async(a,b)=>({
   data:(column==='home_team_id' && id==='team' ? teamRows : column==='away_club_id' ? [{id:'0'},{id:'direct'}] : []).slice(a,b+1)
 })})})})})};
 const rows = await readClubFixtures(client,'club',['team','team']);
 assert.equal(rows.length,502);
 assert.ok(rows.some(r=>r.id==='500'));
 assert.ok(rows.some(r=>r.id==='direct'));
});
test('surfaces query failures instead of showing an empty fixture list', async()=>{
 const client={from:()=>({select:()=>({eq:()=>({order:()=>({range:async()=>({error:new Error('Denied')})})})})})};
 await assert.rejects(readClubFixtures(client,'club',[]),/Denied/);
});
