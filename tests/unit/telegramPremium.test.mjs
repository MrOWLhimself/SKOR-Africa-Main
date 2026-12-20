import {test} from 'node:test';
import assert from 'node:assert/strict';
import {homeButtons,moreCard,matchCard} from '../../supabase/functions/telegram-bot-v41/cards.mjs';
import {verifyChannel,channelCommand} from '../../supabase/functions/telegram-bot-v41/channel.mjs';
import {channelPayload,deliveryFailure} from '../../supabase/functions/telegram-channel-worker/delivery.mjs';
test('home has focused navigation with no promoted WAUG entry',()=>{
 assert.equal(homeButtons().length,4);
 assert.ok(!JSON.stringify(homeButtons()).includes('WAUG'));
 assert.ok(homeButtons(true).flat().some(b=>b.callback_data==='legacy:admin'));
 assert.ok(moreCard().rows.flat().some(b=>b.url?.startsWith('https://t.me/')));
});
test('match cards escape names, distinguish scheduled scores and link matches',()=>{
 const card=matchCard('Today',[{id:'one',home_team_name:'A & B',away_team_name:'<C>',status:'Scheduled',home_score:0,away_score:0,match_time:'15:00:00'}],'Empty');
 assert.match(card.text,/A &amp; B vs &lt;C&gt;/);assert.match(card.text,/15:00 WAT/);
 assert.equal(card.rows[0][0].url,'https://skor.africa/match-centre?match=one');
 assert.match(matchCard('Live',[{home_team_name:'A',away_team_name:'B',status:'Live',home_score:2,away_score:1}],'Empty').text,/2 - 1/);
 assert.match(matchCard('Live',[],'No live games').text,/No live games/);
});
test('channel connection requires a real channel and post permission',async()=>{
 const tg=async(method)=>({ok:true,result:method==='getChat'?{id:-100123456789,type:'channel',title:'SKOR'}:method==='getMe'?{id:99}:{status:'administrator',can_post_messages:true}});
 assert.equal((await verifyChannel(tg,'@skor')).id,-100123456789);
 await assert.rejects(verifyChannel(async()=>({ok:true,result:{type:'group'}}),'group'),/channel/);
 await assert.rejects(verifyChannel(async(method)=>method==='getChat'?tg(method):method==='getMe'?tg(method):{ok:true,result:{status:'member'}},'@skor'),/Post messages/);
});
test('unlinked users cannot connect or replace a channel',async()=>{
 const messages=[];let called=false;
 const db={from(){const q={select(){return q},eq(){return q},async maybeSingle(){return {data:null}}};return q;}};
 assert.equal(await channelCommand(db,{chat:{id:4,type:'private'},text:'/channel @somechannel'},async()=>{called=true},async(_,text)=>messages.push(text)),true);
 assert.equal(called,false);assert.match(messages[0],/linked SKOR administrators/);
});
test('channel payload escapes content and rejects external match links',()=>{
 const job={chat_id:'-100123',title:'Goal',message:'A <script> & B',target_url:'https://skor.africa/match-centre?match=x'};
 assert.match(channelPayload(job).text,/&lt;script&gt; &amp;/);
 assert.throws(()=>channelPayload({...job,target_url:'https://other.test/'}),/Invalid/);
});
test('delivery retries rate limits and stops permanent failures',()=>{
 const retry=deliveryFailure({message:'Slow down',code:429,retry_after:60},1,0);
 assert.equal(retry.status,'pending');assert.equal(retry.due_at,'1970-01-01T00:01:00.000Z');
 assert.equal(deliveryFailure({message:'Forbidden',code:403},1).status,'failed');
 assert.equal(deliveryFailure(new Error('timeout'),5).status,'failed');
});

test('kick-off and goal posts add a Watch live button only for https stream links', () => {
 const base={chat_id:'1',title:'Goal',message:'A 1 - 0 B',target_url:'https://skor.africa/match-centre?match=x'};
 const row=j=>channelPayload(j).reply_markup.inline_keyboard[0];
 assert.equal(row({...base,kind:'goal'}).length,1);
 assert.deepEqual(row({...base,kind:'goal',watch_url:'https://youtube.com/live/abc'})[1],{text:'Watch live',url:'https://youtube.com/live/abc'});
 assert.equal(row({...base,kind:'kickoff',watch_url:'http://insecure.test/live'}).length,1);
 assert.equal(row({...base,kind:'full_time',watch_url:'https://youtube.com/live/abc'}).length,1);
});
