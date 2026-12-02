import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {matchEventHalf} from '../src/lib/matchEventPeriods.js';
for(const minute of [26,29,30,34,35,36,39,43,44,45])assert.equal(matchEventHalf({period:'SECOND_HALF',minute},{period_duration_minutes:25}),'second');
assert.equal(matchEventHalf({period:'FIRST_HALF',minute:27},{period_duration_minutes:25}),'first');
assert.equal(matchEventHalf({period:'SECOND_HALF',minute:25},{period_duration_minutes:25}),'second');
assert.equal(matchEventHalf({minute:26},{period_duration_minutes:25}),'second');
assert.equal(matchEventHalf({minute:45},{}),'first');assert.equal(matchEventHalf({minute:46},{}),'second');
const temp=await mkdtemp(path.resolve('tmp-event-v164-'));
try{
 await build({stdin:{contents:`import React from 'react';import{renderToStaticMarkup}from'react-dom/server';import Feed from './src/components/matchday/MatchEventFeed.jsx';export const output=renderToStaticMarkup(<Feed match={{id:'m',home_team_id:'h',home_team_name:'Home',away_team_name:'Away',period_duration_minutes:25}}/>);`,resolveDir:process.cwd(),loader:'jsx'},outfile:path.join(temp,'render.mjs'),bundle:true,format:'esm',platform:'node',packages:'external',plugins:[{name:'mock',setup(b){b.onResolve({filter:/^@\/hooks\/useMatchEvents$/},()=>({path:'events',namespace:'mock'}));b.onResolve({filter:/^@\/api\/skorClient$/},()=>({path:'api',namespace:'mock'}));b.onResolve({filter:/^@tanstack\/react-query$/},()=>({path:'queries',namespace:'mock'}));b.onResolve({filter:/^sonner$/},()=>({path:'toast',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='events'?`export const useMatchEvents=()=>({data:[{id:'s',minute:36,period:'SECOND_HALF',event_type:'substitution',player_name:'Incoming player',related_player_name:'Outgoing player',status:'approved'},{id:'f',minute:27,period:'FIRST_HALF',event_type:'yellow_card',player_name:'First half stoppage',status:'approved'}]});`:a.path==='api'?`export const skor={};`:a.path==='queries'?`export const useQueryClient=()=>({});export const useMutation=()=>({});`:`export const toast={};`,loader:'js'}));b.onResolve({filter:/^@\//},a=>{const f=path.resolve('src',a.path.slice(2));return{path:[f,f+'.js',f+'.jsx'].find(existsSync)||f};});}}]});
 const {output}=await import(path.join(temp,'render.mjs'));
 const second=output.indexOf('2nd Half / Extra Time'),first=output.indexOf('1st Half');
 assert.ok(second>=0&&first>second);assert.ok(output.indexOf('Incoming player')>second&&output.indexOf('Incoming player')<first);assert.ok(output.indexOf('First half stoppage')>first);assert.ok(output.includes('In: '));assert.ok(output.includes('Out: '));
 console.log('PASS: period classification and rendered timeline for shortened halves, stoppage time, and paired substitutions.');
}finally{await rm(temp,{recursive:true,force:true});}
