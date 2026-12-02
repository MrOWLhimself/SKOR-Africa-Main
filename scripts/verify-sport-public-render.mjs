import {build} from 'esbuild';
import {existsSync} from 'node:fs';
import {writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
process.env.NODE_ENV='production';
const entry=`import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {MemoryRouter} from 'react-router-dom';import {QueryClient,QueryClientProvider} from '@tanstack/react-query';import Section from '${path.resolve('src/components/sports/SportPublicSection.jsx')}';import Units from '${path.resolve('src/components/sports/SportScoreUnits.jsx')}';import Draw from '${path.resolve('src/components/sports/RacketDrawRounds.jsx')}';export function units(props){return renderToStaticMarkup(React.createElement(Units,props));}export function draw(props){return renderToStaticMarkup(React.createElement(MemoryRouter,null,React.createElement(Draw,props)));}export function render(props){return renderToStaticMarkup(React.createElement(QueryClientProvider,{client:new QueryClient()},React.createElement(MemoryRouter,null,React.createElement(Section,props))));}`;
const output=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,platform:'node',format:'esm',packages:'external',plugins:[{name:'aliases',setup(b){b.onResolve({filter:/^@\/lib\/supabase$/},()=>({path:'supabase',namespace:'stub'}));b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'export const supabase={rpc:async()=>({data:[]})};',loader:'js'}));b.onResolve({filter:/^@\//},a=>{const base=path.resolve('src',a.path.slice(2));return {path:[base,base+'.js',base+'.jsx'].find(existsSync)||base};});}}]});
const file=path.resolve('node_modules/.cache/sport-public-render.mjs');await writeFile(file,output.outputFiles[0].text);
try{
 const {render,units,draw}=await import('file://'+file+'?'+Date.now());
 for(const sport of ['Basketball','Volleyball','Tennis','Table Tennis','Chess','Swimming','Athletics','Judo','Taekwondo','Cricket','Esports','Hockey','Handball','Squash','Badminton','Unknown']){
  for(const section of ['overview','matches','players','standings','statistics']){
   const html=render({sport,section,players:[{id:'p',display_name:'Test athlete'}],matches:[{id:'m',home_team_name:'Test institution',away_team_name:'Second institution',status:'Scheduled',home_score:0,away_score:0}],standings:[{id:'s',team_name:'Test institution',points:2}]});
   assert.ok(!/Top scorers|Clean sheets|Goals|GF<|GA<|GD</.test(html),sport+' football leakage');
   if(section==='matches')assert.ok(html.includes('/matches/m'));
  }
 }
 const periods=units({sport:'Basketball',match:{status:'Completed',home_team_name:'Team A',away_team_name:'Team B'},detail:{result_status:'verified',units:[{unit_number:1,unit_type:'quarter',home_score:12,away_score:10},{unit_number:2,unit_type:'quarter',home_score:0,away_score:6}]}});assert.ok(periods.includes('Q1')&&periods.includes('Q2')&&periods.includes('>0<'));assert.ok(!units({sport:'Volleyball',match:{status:'Completed'},detail:{result_status:'draft',units:[{unit_number:1,home_score:25,away_score:20}]}}).includes('>25<'));
 const bracket=draw({sport:'Tennis',matches:[{id:'semi',status:'Scheduled',home_team_name:'Athlete A',away_team_name:'Athlete B'},{id:'final',status:'Scheduled'}],details:[{match_id:'semi',category:'singles',gender:'male',stage:'Semi-final',round_number:1,next_match_id:'final',next_slot:'home'},{match_id:'final',category:'singles',gender:'male',stage:'Final',round_number:2}]});assert.ok(bracket.includes('Semi-final')&&bracket.includes('Final')&&bracket.includes('/matches/final')&&bracket.includes('Winner advances'));
 console.log('Sport presentation render checks passed: 80 sport/section combinations.');
}finally{await rm(file,{force:true});}
