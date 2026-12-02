import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';

const calls=[];
globalThis.crypto ||= webcrypto;
globalThis.sharedCentreTestClient={supabase:{rpc:async(name,args)=>{calls.push({name,args});return {data:{ok:true}};}}};
const source=readFileSync(new URL('../../src/lib/coreMatchService.js',import.meta.url),'utf8').replace("import { skor } from '@/api/skorClient';",'const skor=globalThis.sharedCentreTestClient;');
const service=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('Regular and Games match operations use the same endpoint and preserve identities',async()=>{
 await service.startCoreMatch('normal-match');
 await service.changeCoreMatchPeriod('games-match','SECOND_HALF',45,0);
 await service.recordCoreMatchEvent({match_id:'games-match',team_id:'team',tournament_player_id:'canonical-player',event_type:'goal',minute:12,event_second:30,mutation_id:'request-identity'});
 await service.finishCoreMatch('games-match');
 await service.setCoreMatchResult('games-match',1,1,'Completed',{homePenaltyScore:5,awayPenaltyScore:4});
 assert.deepEqual(calls.map(x=>x.name),Array(5).fill('shared_match_operation_v1'));
 assert.deepEqual(calls.map(x=>x.args.p_operation),['start','period','event','finish','result']);
 assert.equal(calls[2].args.p_payload.tournament_player_id,'canonical-player');
 assert.equal(calls[2].args.p_payload.mutation_id,'request-identity');
 assert.equal(calls[2].args.p_payload.second,30);
 assert.equal(calls[4].args.p_payload.home_penalty_score,5);
});
test('A tied shootout is rejected before a write',async()=>{
 const before=calls.length;
 await assert.rejects(service.setCoreMatchResult('games-match',1,1,'Completed',{homePenaltyScore:4,awayPenaltyScore:4}),/winner/);
 assert.equal(calls.length,before);
});
