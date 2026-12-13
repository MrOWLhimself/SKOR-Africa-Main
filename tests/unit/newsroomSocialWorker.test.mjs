import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { transform } from 'esbuild';
const source=readFileSync(new URL('../../supabase/functions/newsroom-social/index.ts',import.meta.url),'utf8');
async function harness(platform='facebook', fetcher=()=>Response.json({id:'remote-1'})) {
 const job={id:'job',post_id:'post',platform,account_id:'account',caption:'Story',image_url:'https://example.com/photo.jpg',attempts:1};
 const updates=[];let claimed=false;let connection;
 const db={rpc:async()=>({data:claimed?[]:(claimed=true,[job])}),from(table){let patch;const q={select(){return q},eq(){return q},update(v){patch=v;return q},maybeSingle:async()=>({data:table==='social_connections'?connection:{status:'Published',slug:'story'}}),then(resolve){if(patch)updates.push(patch);return Promise.resolve({data:null}).then(resolve)}};return q}};
 const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test',SOCIAL_TOKEN_KEY:Buffer.alloc(32,1).toString('base64'),SOCIAL_WORKER_SECRET:'worker'};
 const context=vm.createContext({console,URL,URLSearchParams,Request,Response,TextEncoder,TextDecoder,Uint8Array,crypto,atob,btoa,AbortSignal,fetch:fetcher,createClient:()=>db,Deno:{env:{get:k=>env[k]},serve:fn=>context.handler=fn}});
 const compiled=await transform(source.replace(/^import .*\n/,'' )+'\nglobalThis.api={processJob,crypt};',{loader:'ts',format:'iife'});
 vm.runInContext(compiled.code,context);
 connection={enabled:true,account_id:'account',token_cipher:await context.api.crypt('token')};
 return {context,updates,job,connection};
}
test('worker rejects missing authentication without claiming jobs',async()=>{const h=await harness();const r=await h.context.handler(new Request('https://example.test',{method:'POST',body:JSON.stringify({action:'process'})}));assert.equal(r.status,401);assert.equal(h.updates.length,0)});
test('Facebook success records ID and only sends once',async()=>{let calls=0;const h=await harness('facebook',()=>{calls++;return Response.json({id:'remote'})});await h.context.api.processJob();await h.context.api.processJob();assert.equal(calls,1);assert.equal(h.updates[0].remote_id,'remote');assert.equal(h.updates[0].status,'published')});
test('timeout after send is uncertain and never auto-retried',async()=>{const h=await harness('facebook',()=>{throw new Error('timeout')});await h.context.api.processJob();assert.equal(h.updates[0].status,'uncertain')});
test('explicit transient rejection is retried with backoff',async()=>{const h=await harness('facebook',()=>Response.json({error:{code:4,is_transient:true}},{status:429}));await h.context.api.processJob();assert.equal(h.updates[0].status,'queued')});
test('disconnected account is cancelled without sending',async()=>{let calls=0;const h=await harness('facebook',()=>{calls++;return Response.json({})});h.connection.enabled=false;await h.context.api.processJob();assert.equal(calls,0);assert.equal(h.updates[0].status,'cancelled')});
test('Instagram processing preserves container and waits',async()=>{const h=await harness('instagram',(url)=>Response.json(String(url).includes('/media')?{id:'container'}:{status_code:'IN_PROGRESS'}));await h.context.api.processJob();assert.equal(h.updates[0].container_id,'container');assert.equal(h.updates[1].status,'waiting')});
test('failed permalink lookup does not undo successful Instagram delivery',async()=>{let call=0;const h=await harness('instagram',()=>{call++;if(call===4)throw new Error('lookup timeout');return Response.json(call===1?{id:'container'}:call===2?{status_code:'FINISHED'}:{id:'published'})});await h.context.api.processJob();assert.equal(h.updates.at(-1).status,'published');assert.equal(h.updates.at(-1).remote_id,'published')});
