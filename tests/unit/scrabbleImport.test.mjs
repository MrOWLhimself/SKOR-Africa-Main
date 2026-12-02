import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFeed,parsePairings,normalize} from '../../supabase/functions/waug-scrabble-sync-v1/parser.mjs';
const player=(id,scores,pairings,rank)=>({id,name:`Player ${id}`,scores,pairings,etc:{team:['OAU'],rrank:rank}});
const feed=(players)=>({players,config:{max_rounds:15}});
test('zero scores are real results, and future pairings have no score',()=>{
 const n=normalize(feed([player(1,[0],[2,3],[1,2]),player(2,[20],[1,0],[1,1]),player(3,[],[0,1],[1,3])]));
 assert.equal(n.matches[0].home_score,0);assert.equal(n.matches[0].status,'completed');
 assert.equal(n.matches.find(m=>m.round===2).home_score,null);
 assert.equal(n.players[0].standings.spread,-20);
});
test('bye credits affect standings but never create a fake opponent match',()=>{
 const n=normalize(feed([player(1,[100],[0],[1,1])]));assert.equal(n.matches.length,0);assert.equal(n.players[0].standings.wins,1);assert.equal(n.players[0].standings.spread,100);
});
test('partial rounds use one source ranking snapshot for every player',()=>{
 const n=normalize(feed([player(1,[200,100],[2,0],[1,2,1]),player(2,[300],[1,0],[1,1,2])]));assert.equal(n.players[0].standings.rank,1);assert.equal(n.players[1].standings.rank,2);
});
test('pairing keys stay stable if source changes display order',()=>{
 const f=feed([player(1,[],[],[1]),player(2,[],[],[1])]);
 assert.deepEqual(normalize(f,[[{round:1,home:2,away:1}]]).matches,normalize(f,[[{round:1,home:1,away:2}]]).matches);
});
test('malformed or executable source data is rejected without execution',()=>{
 globalThis.scrabbleTestExecuted=false;
 assert.throws(()=>parseFeed('newt=(()=>{globalThis.scrabbleTestExecuted=true;return {}})();'));
 assert.equal(globalThis.scrabbleTestExecuted,false);
 const raw='newt={"config":{},"divisions":[{"name":"A","players":[null,{"id":1,"name":"undefined","scores":[],"pairings":[],"etc":undefined}]}]};';
 assert.equal(parseFeed(raw).players[0].name,'undefined');
});
test('non-reciprocal and duplicate round pairings stop the import',()=>{
 assert.throws(()=>normalize(feed([player(1,[],[2],[1]),player(2,[],[3],[1])])));
 const html='<h1>Round 1 Ranked Pairings</h1><tr><td class="board left">1</td><span class=id>#1</span><span class=id>#2</span></tr><tr><span class=id>#1</span><span class=id>#3</span></tr>';
 assert.throws(()=>parsePairings(html,1,[{id:1},{id:2},{id:3}]));
});
