import {build} from 'esbuild';
import {chromium} from 'playwright';
import {existsSync} from 'node:fs';
import {mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
const dir=path.resolve('node_modules/.cache/bracket-browser');await mkdir(dir,{recursive:true});
let browser,server;
try{
await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{QueryClient,QueryClientProvider}from'@tanstack/react-query';import{MemoryRouter}from'react-router-dom';import{Toaster}from'sonner';import Modal from '${path.resolve('src/components/knockout/ProgressionBracketModal.jsx')}';import Bracket from '${path.resolve('src/components/tournament/PublicKnockoutBracket.jsx')}';createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Toaster/><Modal tournamentId="test" onClose={()=>window.__closed=true}/><Bracket matches={[{id:'final',stage:'knockout',round_name:'Final',match_label:'FINAL',status:'Scheduled',home_placeholder:'Winner SF1',away_placeholder:'Winner SF2',home_score:0,away_score:0}]}/></MemoryRouter></QueryClientProvider>);`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,outfile:path.join(dir,'app.js'),plugins:[{name:'fixtures',setup(b){b.onResolve({filter:/^@\/api\/skorClient$/},()=>({path:'api',namespace:'stub'}));b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:`export const skor={entities:{Tournament:{get:async()=>({qualification_rules:{}})},TournamentGroup:{filter:async()=>[]}},supabase:{rpc:async(name,args)=>{window.__calls.push({name,args});return window.__deny?{error:{message:'Organizer permission required'}}:{data:{message:'Bracket created'}}}}};`}));b.onResolve({filter:/^@\//},a=>{const base=path.resolve('src',a.path.slice(2));return{path:[base,base+'.js',base+'.jsx'].find(existsSync)||base}})}}]});
execFileSync(process.execPath,['node_modules/tailwindcss/lib/cli.js','-i','src/index.css','-o',path.join(dir,'style.css')],{stdio:'pipe'});
await writeFile(path.join(dir,'index.html'),'<html class="dark"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script>window.__calls=[]</script><script src="/app.js"></script></html>');
server=http.createServer(async(req,res)=>{try{const f=req.url.slice(1)||'index.html';res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(await readFile(path.join(dir,f)))}catch{res.statusCode=404;res.end()}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
browser=await chromium.launch({headless:true,args:['--no-sandbox']});
for(const width of[390,1280]){
const page=await browser.newPage({viewport:{width,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.address().port}`);
await page.getByRole('button',{name:'Preview bracket',exact:true}).click();await page.getByText('League position 1 vs League position 4',{exact:true}).waitFor();
await page.getByRole('button',{name:'Change draw'}).click();await page.getByLabel('Qualification format').selectOption('top8');await page.getByLabel('Knockout pairing').selectOption('manual');
for(let i=0;i<8;i++)await page.getByLabel(`Match ${Math.floor(i/2)+1}, ${i%2?'away':'home'}`,{exact:true}).selectOption(String(i));
await page.getByRole('button',{name:'Preview bracket',exact:true}).click();await page.getByText('League position 1 vs League position 2',{exact:true}).waitFor();
await page.evaluate(()=>window.__deny=true);await page.getByRole('button',{name:'Save bracket',exact:true}).click();await page.getByText('Organizer permission required',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>!!window.__closed),false);
await page.evaluate(()=>window.__deny=false);await page.getByRole('button',{name:'Save bracket',exact:true}).click();await page.waitForFunction(()=>window.__closed);assert.equal(await page.evaluate(()=>window.__calls.at(-1).args.p_plan.field),8);
const box=await page.getByRole('dialog').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width+1);assert.deepEqual(errors,[]);await page.close();
}
console.log('Bracket browser passed: mobile/desktop preview, top4/top8, manual pairing, RPC errors and save payload. API responses are fixtures.');
}finally{await browser?.close();await new Promise(r=>server?server.close(r):r());await rm(dir,{recursive:true,force:true})}
