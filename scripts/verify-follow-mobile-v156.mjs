import {build} from 'esbuild';
import {chromium} from 'playwright';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import assert from 'node:assert/strict';
const temp=await mkdtemp(path.join(os.tmpdir(),'skor-follow-'));let server,browser;
try{
const entry=`import React from 'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import Follow from './src/components/competition/CompetitionFollowControl.jsx';createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><div style={{padding:16}}><Follow competitionId="test" user={{id:'user',email:'test@example.test'}}/></div></QueryClientProvider>);`;
const api=`export const skor={entities:{TournamentFollower:{filter:async()=>[{id:'f',user_id:'user'}],update:async(id,p)=>{window.__writes.push(p)},delete:async()=>{}}}};export const supabase={rpc:async(name)=>({data:name==='my_telegram_link_v156'?false:[{follower_count:10}]})};`;
await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'jsx'},outfile:path.join(temp,'app.js'),bundle:true,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent',plugins:[{name:'isolate',setup(b){b.onResolve({filter:/^@\/(api\/skorClient|lib\/supabase)$/},()=>({path:'api',namespace:'stub'}));b.onResolve({filter:/^@\/components\/analytics\/AnalyticsTracker$/},()=>({path:'analytics',namespace:'stub'}));b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:a.path==='api'?api:'export function trackCustomEvent(){}',loader:'js'}));b.onResolve({filter:/^@\//},a=>{const base=path.resolve('src',a.path.slice(2));return{path:[base,base+'.js',base+'.jsx'].find(existsSync)||base}})}}]});
execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','src/index.css','-o',path.join(temp,'style.css')],{stdio:'pipe'});
await writeFile(path.join(temp,'index.html'),'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script>window.__writes=[]</script><script src="/app.js"></script>');
server=http.createServer(async(req,res)=>{const name=req.url.slice(1)||'index.html';try{res.setHeader('Content-Type',name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html');res.end(await readFile(path.join(temp,name)))}catch{res.statusCode=404;res.end()}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
for(const viewport of [{width:320,height:568},{width:390,height:844},{width:1280,height:800}]){
 const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.address().port}`);await page.getByRole('button',{name:/Following/}).click();const dialog=page.getByRole('dialog');await dialog.waitFor();const box=await dialog.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=viewport.width+1&&box.y>=0&&box.y+box.height<=viewport.height+1,'Follow details exceed viewport');
 await page.getByRole('switch',{name:'In-app notifications',exact:true}).click();assert.equal((await page.evaluate(()=>window.__writes))[0].notify_in_app,false);await page.getByRole('button',{name:'Connect Telegram',exact:true}).scrollIntoViewIfNeeded();await page.getByRole('button',{name:'Unfollow competition',exact:true}).scrollIntoViewIfNeeded();assert.deepEqual(errors,[]);await page.close();
}
console.log('PASS: follow dialog bounds, scrollable details, accessible switches and saved in-app preferences at 320, 390 and 1280px. External writes mocked.');
}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true})}
