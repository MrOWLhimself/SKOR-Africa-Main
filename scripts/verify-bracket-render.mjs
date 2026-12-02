import {build} from 'esbuild';
import {writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const out=path.resolve('node_modules/.cache/bracket-render.mjs');
const r=await build({stdin:{contents:`import React from 'react';import{renderToStaticMarkup}from'react-dom/server';import{MemoryRouter}from'react-router-dom';import Bracket from '${path.resolve('src/components/tournament/PublicKnockoutBracket.jsx')}';export const render=matches=>renderToStaticMarkup(<MemoryRouter><Bracket matches={matches}/></MemoryRouter>);`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,platform:'node',format:'esm',packages:'external'});
await writeFile(out,r.outputFiles[0].text);
try{const{render}=await import('file://'+out);const html=render([{id:'po',stage:'knockout',round_name:'Playoffs',status:'Scheduled',home_team_name:'Computer Science',home_team_short_code:'CSC',away_team_name:'Anatomy',away_team_short_code:'ANA',home_score:0,away_score:0},{id:'final',stage:'knockout',round_name:'Final',match_label:'FINAL',status:'Scheduled',home_placeholder:'Winner SF1',away_placeholder:'Winner SF2'}]);assert.ok(html.includes('Winner SF1'));assert.ok(html.includes('Winner SF2'));assert.ok(html.includes('CSC'));assert.ok(!html.includes('Computer Science'));assert.ok(html.includes('Date and time TBA'));assert.ok(!html.includes('>0</span>'));assert.ok(html.indexOf('Playoffs')<html.indexOf('Final'));console.log('Bracket rendering passed: placeholders, short codes, scheduled scores and round ordering.');}finally{await rm(out,{force:true})}
