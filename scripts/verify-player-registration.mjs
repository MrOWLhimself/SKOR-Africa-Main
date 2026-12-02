import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';

// Render actual forms with isolated auth/data. Never send emails or production writes.
const seed={Team:[{id:'team',tournament_id:'cup',name:'Educational Technology',player_registration_open:true}],Tournament:[{id:'cup',name:'Freshers Cup 7.0',status:'Open',max_players_per_team:25}],PlayerProfile:[],TournamentPlayer:Array.from({length:549},(_,i)=>({id:'unlinked-'+i,display_name:'Imported Player '+i,team_id:'team'})),User:[],NewsletterSubscriber:[]};
const api=`
const tableMap={tournament_players:'TournamentPlayer',player_profiles:'PlayerProfile',app_users:'User'};
function rows(name,filter={}){return(window.__seed[name]||[]).filter(r=>Object.entries(filter).every(([k,v])=>r[k]===v))}
export const supabase={auth:{async signInWithOtp(args){window.__calls.push({kind:'email',...args});return {error:null}},async verifyOtp(){const user={id:'user',email:'player@example.test',full_name:'Test Player',created_at:window.__existing?'2020-01-01T00:00:00Z':new Date().toISOString()};window.__setUser(user);return {data:{user},error:null}}},from(table){let filters={};const q={select(){return q},eq(k,v){filters[k]=v;return q},order(){return q},async range(a,b){return {data:rows(tableMap[table],filters).slice(a,b+1)}}};return q},async rpc(name,args){if(!window.__user)throw Error('Authentication required');window.__calls.push({kind:'rpc',name,args});if(window.__failRpc)return {error:new Error('Squad is full')};let profile=rows('PlayerProfile',{user_id:window.__user.id})[0];if(!profile){profile={id:'new-profile',user_id:window.__user.id,full_name:args.p_name,photo_url:args.p_photo_url};window.__seed.PlayerProfile.push(profile)}return {data:{profile_id:profile.id,player_id:'squad',profile_created:profile.id==='new-profile'}}}};
export const skor={supabase,auth:{me:async()=>window.__user},functions:{invoke:async()=>({data:{}})},integrations:{Core:{UploadFile:async({file})=>{if(!window.__user)throw Error('Upload before authentication');window.__calls.push({kind:'upload',name:file.name,size:file.size});return {file_url:'https://uploads.test/photo.png'}}}},entities:new Proxy({},{get(_,name){return {filter:async(filters={})=>rows(name,filters),list:async()=>rows(name)}}})};
`;
const auth=`import{useSyncExternalStore}from'react';export const useAuth=()=>({user:useSyncExternalStore(cb=>{window.addEventListener('test-auth',cb);return()=>window.removeEventListener('test-auth',cb)},()=>window.__user),isLoadingAuth:false});`;
const aliases={'@/api/skorClient':api,'@/lib/AuthContext':auth,'@/components/admin/AdminClaimInvites':'export default function(){return null}'};
const temp=await mkdtemp(path.join(tmpdir(),'skor-player-registration-'));let browser,server;
try{
 const entry=`import React from'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import Join from'${path.resolve('src/pages/JoinTeam.jsx')}';import Newsletter from'${path.resolve('src/components/admin/AdminNewsletter.jsx')}';createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>{location.pathname==='/newsletter'?<Newsletter/>:<Join/>}</QueryClientProvider>);`;
 await build({stdin:{contents:entry,loader:'jsx',resolveDir:process.cwd()},outfile:path.join(temp,'app.js'),bundle:true,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},logLevel:'silent',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/^@\//},a=>{if(aliases[a.path])return{path:a.path,namespace:'fixture'};const base=path.resolve('src',a.path.slice(2));return{path:[base,base+'.js',base+'.jsx'].find(existsSync)||base}});b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:aliases[a.path],loader:'jsx',resolveDir:process.cwd()}))}}]});
 execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','src/index.css','-o',path.join(temp,'style.css')],{stdio:'pipe'});
 await writeFile(path.join(temp,'index.html'),'<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><body><div id="root"></div><script src="/app.js"></script></body></html>');
 server=http.createServer(async(req,res)=>{try{const name=req.url.split('?')[0].slice(1);const file=['app.js','style.css'].includes(name)?name:'index.html';res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(await readFile(path.join(temp,file)))}catch{res.statusCode=404;res.end()}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const viewport of [{width:320,height:568},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){
  for(const scenario of ['new','existing-profile','existing-no-profile']){
   const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.addInitScript(({seed,scenario})=>{window.__seed=structuredClone(seed);window.__calls=[];window.__user=null;window.__existing=scenario!=='new';window.__setUser=user=>{window.__user=user;window.dispatchEvent(new Event('test-auth'))};if(scenario==='existing-profile'){window.__user={id:'user',email:'player@example.test',full_name:'Existing Player',created_at:'2020-01-01T00:00:00Z'};window.__seed.PlayerProfile=[{id:'owned-profile',user_id:'user',full_name:'Existing Player',primary_position:'Midfielder',whatsapp:'+2348000000000',photo_url:''}];}}, {seed,scenario});
   await page.goto(base+'/join/team?team=team&tournament=cup');await page.getByLabel('Email',{exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:/Register first|Create account first/}).count(),0);
   if(scenario!=='existing-profile'){
    await page.getByLabel('Email',{exact:true}).fill('player@example.test');await page.getByLabel('Full name',{exact:true}).fill('Test Player');await page.getByLabel('Position',{exact:true}).selectOption({label:'Midfielder'});await page.getByLabel('WhatsApp number').fill('+2348000000000');
    await page.getByLabel('Player photo file').setInputFiles({name:'player.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4ncAAAAASUVORK5CYII=','base64')});
    await page.getByRole('button',{name:'Continue with email',exact:true}).click();await page.getByRole('heading',{name:'Check your email'}).waitFor();
    const before=await page.evaluate(()=>window.__calls);assert.equal(before.filter(c=>c.kind==='email').length,1);assert.equal(before[0].options.shouldCreateUser,true);assert.equal(before.some(c=>c.kind==='upload'||c.kind==='rpc'),false);
    // Reload before verification to prove the text and photo survive the return trip.
    await page.reload();await page.getByRole('heading',{name:'Check your email'}).waitFor();await page.getByLabel('Verification code').fill('123456');await page.getByRole('button',{name:'Verify and continue'}).click();
    if(scenario==='existing-no-profile'){await page.getByRole('button',{name:'Create player profile & join team'}).waitFor();assert.equal((await page.evaluate(()=>window.__calls)).some(c=>c.kind==='rpc'),false);await page.getByRole('button',{name:'Create player profile & join team'}).click();}
   }else{await page.getByRole('button',{name:'Join team with my profile'}).waitFor();await page.getByRole('button',{name:'Join team with my profile'}).click();}
   await page.getByRole('heading',{name:'Player registration complete'}).waitFor();
   const calls=await page.evaluate(()=>window.__calls);assert.equal(calls.filter(c=>c.kind==='rpc').length,1);const registration=calls.find(c=>c.kind==='rpc');
   if(scenario!=='existing-profile'){assert.equal(calls.filter(c=>c.kind==='upload').length,1);assert.equal(registration.args.p_photo_url,'https://uploads.test/photo.png');}else{assert.equal(calls.some(c=>c.kind==='upload'),false);}
   assert.equal(await page.getByRole('link',{name:'Open player profile'}).getAttribute('href'),'/player?id='+(scenario==='existing-profile'?'owned-profile':'new-profile'));
   assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   await page.close();
  }
  const page=await browser.newPage({viewport});await page.addInitScript(seed=>{window.__seed=seed;window.__user=null;window.__calls=[]},seed);await page.goto(base+'/newsletter');await page.getByRole('button',{name:'Compose Campaign',exact:true}).click();await page.getByRole('button',{name:/Players Without Profile/}).click();await page.getByText('549 unlinked player records; 0 unique email recipients.',{exact:true}).waitFor();await page.getByText(/549 records have no usable email/).waitFor();assert.equal(await page.getByRole('button',{name:'Send to 0 recipients'}).isDisabled(),true);await page.close();
  console.log(`Passed ${viewport.width}x${viewport.height}: form-first signup, saved photo after reload, existing profile reuse, missing-profile prompt and honest newsletter counts.`);
 }
}finally{if(browser)await browser.close();if(server)await new Promise(resolve=>server.close(resolve));await rm(temp,{recursive:true,force:true});}
