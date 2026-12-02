import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';

// Render real shared UI and the real competition portal. Only data/auth are
// isolated, so this test never sends writes or impressions to production.
const temp = await mkdtemp(path.join(tmpdir(), 'skor-mobile-commercial-'));
const fixture = {
  id: 'registry-record', source_id: 'tasfued_freshers_cup', source_type: 'competition',
  slug: 'tasfued-freshers-cup', name: 'TASFUED Freshers Cup', sport: 'Football',
  competition_type: 'Cup', data_status: 'connected', secondary_color: '#080d0a',
  current_tournament_id: 'current-tournament',
  current_tournament: { id: 'current-tournament', competition_id: 'tasfued_freshers_cup', season_id: 'current-season', name: 'Freshers Cup 7.0', status: 'Open', team_count: 32 },
  seasons: [{ id: 'current-season', tournament_id: 'current-tournament', name: '2026', status: 'active' }],
  module_config: { fixtures: true, standings: true },
};
const stub = `
const rows = (key) => [{id:'assignment-'+key,status:'active',competition_id:'tasfued_freshers_cup',commercial_campaigns:{id:'midas',name:'Midas Street Food',status:'live',approval_status:'live',competition_id:'tasfued_freshers_cup',frequency_cap_per_session:100},commercial_creatives:{id:'creative',campaign_id:'midas',status:'approved',metadata:{creative_url:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="600" height="150"%3E%3Crect width="600" height="150" fill="%23bffe00"/%3E%3C/svg%3E'},destination_url:'https://example.test/order'},commercial_sponsors:{brand_name:'Midas Street Food'}}];
export const supabase={from(table){let key;const q={select(){return q},eq(k,v){key=v;return q},async maybeSingle(){return {data:{id:key,placement_key:key}}},async order(){window.__slotRequests.push(key);return {data:rows(key)}}};return q},async rpc(name,params){window.__measurements.push({name,params});return {data:{}}},channel(){const channel={on(){return channel},subscribe(){return channel}};return channel},removeChannel(){}};
export const skor={supabase,entities:new Proxy({},{get(){return {filter:async()=>[]}}})};
`;
const aliases = {
  '@/api/skorClient': stub,
  '@/lib/supabase': `export {supabase} from 'test:api';`,
  '@/lib/AuthContext': 'export const useAuth=()=>({user:null});',
  '@/lib/competitionRegistry': 'export const getCompetitionRegistry=async()=>window.__fixture;export const readCompetitionCache=()=>window.__fixture;',
  '@/hooks/usePageMeta': 'export const usePageMeta=()=>{};',
  '@/lib/socialMetadata': 'export const socialMetadata={track:async()=>{}};',
  '@/components/fixtures/FixtureRoleActions': 'export default function(){return null}',
  '@/components/competition/CompetitionFollowControl': 'export default function(){return null}',
};
let browser, server;
try {
  const entry = `import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{MemoryRouter,Routes,Route}from'react-router-dom';import Analytics from '${path.resolve('src/components/analytics/TournamentAnalyticsModal.jsx')}';import Portal from '${path.resolve('src/pages/UniversalCompetitionPortalV33.jsx')}';import{Dialog,DialogContent,DialogTitle}from'${path.resolve('src/components/ui/dialog.jsx')}';import{Select,SelectTrigger,SelectContent,SelectItem,SelectValue}from'${path.resolve('src/components/ui/select.jsx')}';
function Demo(){const[open,setOpen]=useState(false);if(location.search.includes('portal'))return <MemoryRouter initialEntries={['/competition/tasfued-freshers-cup']}><Routes><Route path='/competition/:slug' element={<Portal/>}/></Routes></MemoryRouter>;return <><div className='fixed top-0 inset-x-0 z-50 h-16 bg-black'>Navigation</div><main style={{height:2000,paddingTop:100}}><button id='open' onClick={()=>setOpen(true)}>Open analytics</button></main><div id='save-bar' className='fixed bottom-0 inset-x-0 z-50 h-32 bg-black'>Saved</div>{open&&<Analytics tournamentId='current-tournament' tournamentName='Freshers Cup 7.0' onClose={()=>setOpen(false)}/>}<div style={{position:'absolute',top:150}}><Dialog><TestDialog/></Dialog></div></>}
import{DialogTrigger}from'${path.resolve('src/components/ui/dialog.jsx')}';function TestDialog(){return <><DialogTrigger id='dialog-trigger'>Open selection</DialogTrigger><DialogContent><DialogTitle>Player selection</DialogTitle><Select><SelectTrigger><SelectValue placeholder='Choose player'/></SelectTrigger><SelectContent><SelectItem value='one'>Player one</SelectItem><SelectItem value='two'>Player two</SelectItem></SelectContent></Select></DialogContent></>}
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><Demo/></QueryClientProvider>);`;
  await build({ stdin: { contents: entry, loader: 'jsx', resolveDir: process.cwd() }, outfile: path.join(temp, 'app.js'), bundle: true, format: 'iife', platform: 'browser', define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' }, logLevel: 'silent', plugins: [{ name: 'fixture-data', setup(b) {
    b.onResolve({ filter: /^test:api$/ }, () => ({ path: '@/api/skorClient', namespace: 'fixture' }));
    b.onResolve({ filter: /^@\// }, a => { if (aliases[a.path]) return { path: a.path, namespace: 'fixture' }; const base=path.resolve('src',a.path.slice(2)); return { path:[base,base+'.js',base+'.jsx'].find(existsSync)||base }; });
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: aliases[a.path], loader: 'jsx' }));
  } }] });
  execFileSync(process.execPath, ['node_modules/tailwindcss/lib/cli.js','-i','src/index.css','-o',path.join(temp,'style.css')], {stdio:'pipe'});
  await writeFile(path.join(temp,'index.html'), '<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><body><div id="root"></div><script src="/app.js"></script></body></html>');
  server=http.createServer(async(req,res)=>{try{const name=req.url.split('?')[0];const file=name==='/'?'index.html':name.slice(1);res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(path.join(temp,file)))}catch{res.statusCode=404;res.end()}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){
    const page=await browser.newPage({viewport});await page.addInitScript(data=>{window.__fixture=data;window.__slotRequests=[];window.__measurements=[]},fixture);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base);await page.locator('#open').click();
    const dialog=page.getByRole('dialog');await dialog.waitFor();
    await page.waitForTimeout(300);
    const measured=await dialog.evaluate(el=>{el.scrollTop=el.scrollHeight;const r=el.getBoundingClientRect();const top=document.elementFromPoint(r.left+r.width/2,Math.min(innerHeight-4,r.bottom-4));return{top:r.top,bottom:r.bottom,height:innerHeight,aboveActions:el.contains(top),bodyLocked:document.body.hasAttribute('data-scroll-locked')}});
    assert.ok(measured.top>=-1&&measured.bottom<=measured.height+1,JSON.stringify({viewport,measured}));
    assert.ok(measured.aboveActions,'Page actions cover analytics at '+JSON.stringify(viewport));
    assert.ok(measured.bodyLocked,'Background scroll is not locked');
    await page.getByLabel('Close analytics').click();await page.waitForTimeout(250);assert.equal(await dialog.count(),0);
    await page.evaluate(()=>window.scrollTo(0,0));await page.locator('#dialog-trigger').click();await page.getByRole('combobox').click();
    await page.getByRole('option',{name:'Player two'}).click();assert.match(await page.getByRole('combobox').innerText(),/Player two/);
    await page.keyboard.press('Escape');await page.waitForTimeout(250);
    assert.deepEqual(errors,[],'Mobile UI runtime errors');
    await page.goto(base+'/?portal');
    await page.locator('[data-commercial-placement="competition_hero"]').waitFor();
    await page.locator('[data-ad-slot="competition_overview_inline"]').scrollIntoViewIfNeeded();await page.locator('[data-commercial-placement="competition_overview_inline"]').waitFor();
    await page.locator('[data-ad-slot="season_overview_inline"]').scrollIntoViewIfNeeded();await page.locator('[data-commercial-placement="season_overview_inline"]').waitFor();
    await page.getByRole('button',{name:'Fixtures',exact:true}).click();
    await page.locator('[data-ad-slot="competition_fixtures_inline"]').scrollIntoViewIfNeeded();
    await page.locator('[data-commercial-placement="competition_fixtures_inline"]').waitFor();
    await page.getByRole('button',{name:'Standings',exact:true}).click();
    await page.locator('[data-ad-slot="competition_standings_inline"]').scrollIntoViewIfNeeded();
    await page.locator('[data-commercial-placement="competition_standings_inline"]').waitFor();
    const link=page.locator('[data-ad-slot="competition_standings_inline"] a');assert.equal(await link.getAttribute('href'),'https://example.test/order');
    const contexts=await page.evaluate(()=>window.__measurements.filter(x=>x.name==='record_commercial_ad_event').map(x=>x.params.p_metadata));
    assert.ok(contexts.length>0);for(const context of contexts){assert.equal(context.competition_id,'tasfued_freshers_cup');assert.equal(context.season_id,'current-season');assert.equal(context.tournament_id,'current-tournament')}
    assert.deepEqual(errors,[],'Competition portal runtime errors');
    console.log(`Passed ${viewport.width}x${viewport.height}: popup stacking, scrolling, close, nested select and five competition ad placements.`);
    await page.close();
  }
}finally{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
