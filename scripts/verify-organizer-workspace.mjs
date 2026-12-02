import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';

// Actual organizer pages, navigation and team tools, with isolated fixture data.
// No requests or writes are sent to the live backend.
const data = {
  Competition:[{id:'cup',name:'TASFUED Freshers Cup',current_season_id:'s7',created_by:'owner',sport:'Football',slug:'freshers-cup'}],
  Season:[{id:'s5',competition_id:'cup',tournament_id:'t5',name:'Freshers Cup 5.0',status:'Ended',start_date:'2025-01-01'},{id:'s7',competition_id:'cup',tournament_id:'t7',name:'Freshers Cup 7.0',status:'Open',start_date:'2026-10-19'},{id:'s8',competition_id:'cup',tournament_id:'t8',name:'Freshers Cup 8.0',status:'Draft',start_date:'2027-01-01'}],
  Tournament:[{id:'t7',competition_id:'cup',season_id:'s7',name:'Freshers Cup 7.0',created_by:'owner',sport:'Football',slug:'freshers-7',status:'Open',registration_fee:0},{id:'t5',competition_id:'cup',season_id:'s5',name:'Freshers Cup 5.0',created_by:'owner'}],
  Team:[{id:'geo7',tournament_id:'t7',name:'Geography',registration_status:'Pending'},{id:'chem7',tournament_id:'t7',name:'Chemistry',registration_status:'Approved'},{id:'old5',tournament_id:'t5',name:'Old edition team',registration_status:'Approved'}],
  TournamentPlayer:[{id:'p7',team_id:'geo7',tournament_id:'t7',display_name:'Sanusi Mujeed',position:'LM',jersey_number:11},{id:'pc',team_id:'chem7',tournament_id:'t7',display_name:'Chemistry player',position:'GK',jersey_number:1},{id:'p5',team_id:'old5',tournament_id:'t5',display_name:'Old edition player'}],
  Match:[{id:'today7',tournament_id:'t7',home_team_name:'Geography',away_team_name:'Chemistry',match_date:'2026-10-20',match_time:'15:00',status:'Scheduled'},{id:'done7',tournament_id:'t7',home_team_name:'Agricultural Science',away_team_name:'Educational Technology',match_date:'2026-10-19',status:'Completed',home_score:2,away_score:2},{id:'oldmatch',tournament_id:'t5',home_team_name:'Old edition team',away_team_name:'Old opponent',match_date:'2025-01-01',status:'Completed',home_score:0,away_score:0}],
  TeamRegistration:[{id:'r7',team_id:'geo7',competition_id:'cup',tournament_id:'t7',season_id:'s7',team_name:'Geography',status:'Pending'},{id:'r5',team_id:'old5',competition_id:'cup',tournament_id:'t5',season_id:'s5',team_name:'Old edition team',status:'Approved'}],
  Standing:[],CompetitionAccess:[],CompetitionHallOfFame:[],
};
const api = `
const tables={seasons:'Season',teams:'Team',tournament_players:'TournamentPlayer',matches:'Match',team_registrations:'TeamRegistration',standings:'Standing'};
function rows(name,filter={}){return (window.__data[name]||[]).filter(row=>Object.entries(filter).every(([key,value])=>Array.isArray(value)?value.includes(row[key]):row[key]===value))}
export const supabase={from(table){let filters={};const query={select(){return query},eq(k,v){filters[k]=v;return query},in(k,v){filters[k]=v;return query},order(){return query},range:async(a,b)=>({data:rows(tables[table],filters).slice(a,b+1)}),then(resolve,reject){return Promise.resolve({data:rows(tables[table],filters)}).then(resolve,reject)}};return query},rpc:async()=>({data:{}})};
export const skor={supabase,auth:{redirectToLogin(){}},entities:new Proxy({},{get(_,name){return {filter:async(filter={})=>rows(name,filter),update:async(id,patch)=>{window.__writes.push({name,id,patch});const row=rows(name,{id})[0];Object.assign(row,patch);return row},create:async(patch)=>{const row={id:'created-'+window.__writes.length,...patch};(window.__data[name]||=[]).push(row);window.__writes.push({name,id:row.id,patch});return row}}}})};
`;
const aliases = {
  '@/api/skorClient':api,
  '@/lib/supabase':"export {supabase} from 'test:api';",
  '@/lib/AuthContext':"export const useAuth=()=>({user:{id:'owner',email:'owner@example.test',role:'organizer'}});",
  '@/components/waug/WaugOrganizerWorkspace':"export function WaugOrganizerCards(){return null}",
};
// Keep expensive unrelated report editors outside this navigation test.
for(const name of ['CompetitionAnalyticsV1','CreateSeasonModal','HistoryTab','CompetitionSiteSettings','PaymentStatusDashboard','CompetitionStaffPanel','CompetitionLeaderboards','BulkMatchCreateModal','RegistrationStatusDashboard','CompetitionCompletionPanel','RegisterTeamDialog','StandingsTab']) {
  const paths={CompetitionAnalyticsV1:'analytics',BulkMatchCreateModal:'fixtures',RegisterTeamDialog:'tournament',StandingsTab:'tournament'};
  aliases[`@/components/${paths[name]||'competition'}/${name}`]='export default function(){return null}';
}
const temp=await mkdtemp(path.join(tmpdir(),'skor-organizer-'));
let server,browser;
try {
  const entry=`import React from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter,Routes,Route}from'react-router-dom';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{Toaster}from'sonner';import Hub from '${path.resolve('src/pages/OrganizerHub.jsx')}';import Competition from '${path.resolve('src/pages/CompetitionDashboard.jsx')}';import MobileNav from '${path.resolve('src/components/layout/MobileBottomNav.jsx')}';createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><BrowserRouter><main className='pb-20'><Routes><Route path='/organizer-hub' element={<Hub/>}/><Route path='/organizer/competition' element={<Competition/>}/><Route path='*' element={<h1>Existing tool destination</h1>}/></Routes></main><MobileNav/><Toaster/></BrowserRouter></QueryClientProvider>);`;
  await build({stdin:{contents:entry,loader:'jsx',resolveDir:process.cwd()},outfile:path.join(temp,'app.js'),bundle:true,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},logLevel:'silent',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/^test:api$/},()=>({path:'@/api/skorClient',namespace:'fixture'}));b.onResolve({filter:/^@\//},a=>{if(aliases[a.path])return{path:a.path,namespace:'fixture'};const base=path.resolve('src',a.path.slice(2));return{path:[base,base+'.js',base+'.jsx'].find(existsSync)||base}});b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:aliases[a.path],loader:'jsx'}))}}]});
  execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','src/index.css','-o',path.join(temp,'style.css')],{stdio:'pipe'});
  await writeFile(path.join(temp,'index.html'),'<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><body><div id="root"></div><script src="/app.js"></script></body></html>');
  server=http.createServer(async(req,res)=>{try{const file=req.url.split('?')[0].slice(1);const isAsset=['app.js','style.css'].includes(file);res.setHeader('Content-Type',file==='app.js'?'application/javascript':file==='style.css'?'text/css':'text/html');res.end(await readFile(path.join(temp,isAsset?file:'index.html')))}catch{res.statusCode=404;res.end()}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]) {
    const page=await browser.newPage({viewport});
    await page.addInitScript(seed=>{window.__data=structuredClone(seed);window.__writes=[];const RealDate=Date;window.Date=class extends RealDate{constructor(...args){super(...(args.length?args:['2026-10-19T23:20:00Z']))}static now(){return new RealDate('2026-10-19T23:20:00Z').getTime()}}},data);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(base+'/organizer-hub');
    await page.getByRole('heading',{name:'Happening today',exact:true}).waitFor();if(viewport.width===390)await page.screenshot({path:path.resolve('../organizer-home-mobile.png'),fullPage:true});
    await page.getByRole('link',{name:/Geography vs Chemistry/}).first().waitFor();
    const nav=page.getByRole('navigation',{name:'Organizer navigation'}).filter({visible:true});
    assert.equal(await nav.getByRole('link').count(),5);
    for(const [label,title] of [['Competitions','Competitions'],['Matches','Matches'],['People','People'],['Settings','Settings'],['Home','Home']]) {
      await nav.getByRole('link',{name:label,exact:true}).click();await page.getByRole('heading',{level:1,name:title,exact:true}).waitFor();
    }
    await nav.getByRole('link',{name:'Competitions',exact:true}).click();await page.getByRole('link',{name:/TASFUED Freshers Cup/}).click();
    await page.getByLabel('Tournament or season').waitFor();assert.equal(await page.getByLabel('Tournament or season').inputValue(),'s7');
    assert.equal(await page.getByRole('navigation',{name:'Competition sections'}).getByRole('button',{name:/Overview|Tournaments & seasons|Teams & players|Matches|Standings & awards|Settings/,exact:true}).count(),6);
    await page.getByRole('navigation',{name:'Competition sections'}).getByRole('button',{name:'Teams & players',exact:true}).click();
    await page.locator('article').filter({hasText:'Geography'}).getByRole('button',{name:'Open team'}).click();
    const dialog=page.getByRole('dialog');await dialog.getByText('Sanusi Mujeed',{exact:true}).waitFor();if(viewport.width===390){await page.waitForTimeout(300);await page.screenshot({path:path.resolve('../organizer-team-mobile.png')});}
    await dialog.getByRole('button',{name:'Edit registration',exact:true}).click();await page.getByLabel('Registration status').selectOption('Approved');await dialog.getByRole('button',{name:'Save',exact:true}).click();await dialog.getByRole('button',{name:'Player registration link'}).waitFor();
    await dialog.getByRole('button',{name:'Edit Sanusi Mujeed'}).click();await page.getByLabel('Position',{exact:true}).fill('Left midfielder');await dialog.getByRole('button',{name:'Save player',exact:true}).click();await dialog.getByText('Left midfielder',{exact:true}).waitFor();
    await dialog.getByRole('button',{name:'Upload team list',exact:true}).click();await page.getByRole('dialog').filter({hasText:'Upload team list: Geography'}).getByText('Or paste the list',{exact:false}).waitFor();await page.waitForTimeout(250);await page.keyboard.press('Escape');await page.waitForTimeout(250);assert.equal(await page.getByRole('dialog').count(),1,'Closing the upload must preserve the team panel');
    await page.getByRole('dialog').getByRole('button',{name:'Player registration link'}).click();await page.getByRole('heading',{name:'Invite players to Geography'}).waitFor();await page.waitForTimeout(250);await page.keyboard.press('Escape');await page.waitForTimeout(250);
    await page.keyboard.press('Escape');await page.waitForTimeout(250);
    assert.equal(await page.getByRole('dialog').count(),0);
    const writes=await page.evaluate(()=>window.__writes);assert.ok(writes.some(w=>w.name==='TeamRegistration'&&w.id==='r7'&&w.patch.registration_status==='Approved'));const playerWrite=writes.find(w=>w.name==='TournamentPlayer');assert.equal(playerWrite.id,'p7');assert.deepEqual(playerWrite.patch,{display_name:'Sanusi Mujeed',position:'Left midfielder'});assert.equal(writes.some(w=>w.id==='p5'||w.id==='old5'||w.id==='r5'),false);
    await page.getByLabel('Tournament or season').selectOption('s5');await page.getByRole('heading',{name:'Old edition team',exact:true}).waitFor();assert.equal(await page.getByRole('heading',{name:'Geography',exact:true}).count(),0);
    await page.reload();assert.equal(await page.getByLabel('Tournament or season').inputValue(),'s5');
    await page.getByLabel('Tournament or season').selectOption('s7');
    await page.getByRole('navigation',{name:'Competition sections'}).getByRole('button',{name:'Matches',exact:true}).click();await page.getByRole('link',{name:/Geography vs Chemistry/}).click();assert.ok(page.url().endsWith('/matches/today7?workspace=organizer'));await page.getByRole('heading',{name:'Existing tool destination'}).waitFor();
    await page.goBack();await page.getByRole('navigation',{name:'Competition sections'}).getByRole('button',{name:'Standings & awards',exact:true}).click();assert.match(await page.getByRole('link',{name:'Qualification & knockout'}).getAttribute('href'),/tournament=t7/);
    await page.getByRole('navigation',{name:'Competition sections'}).getByRole('button',{name:'Settings',exact:true}).click();assert.match(await page.getByRole('link',{name:'Registration rules'}).getAttribute('href'),/tournament=t7#registration/);
    assert.deepEqual(errors,[]);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);assert.equal(overflow,false,'Horizontal overflow at '+JSON.stringify(viewport));
    console.log(`Passed ${viewport.width}x${viewport.height}: five organizer sections, six competition sections, team approval, squad editing, nested invite/upload, season switching and match/settings links.`);
    await page.close();
  }
}finally{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
