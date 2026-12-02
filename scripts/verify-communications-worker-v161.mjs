import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';import{transform}from'esbuild';import vm from'node:vm';import{emailRequest,followerAllows}from'../supabase/functions/skor-communications-worker/delivery.mjs';
let source=await readFile('supabase/functions/skor-communications-worker/index.ts','utf8');source=source.replace(/^import .*;\n/gm,'');const code=(await transform(source,{loader:'ts',target:'es2022'})).code;
async function run({status='Completed',kind='fulltime',deny=false,fail=false}={}){
 let handler;const requests=[],rpcs=[];let sends=0;
 const job={id:'j',event_key:`follower:${kind}:m:u:email`,kind:'follower_email',recipient_user_id:'u',recipient_email:'test@example.com',subject:'Result',body:'Report',action_url:'/matches/m'};
 const db={async rpc(name,args){rpcs.push({name,args});if(name==='telegram_worker_authorized_v154')return{data:true};if(name==='claim_communication_jobs')return{data:[job]};return{data:null};},from(table){let fields;const q={select(f){fields=f;if(f.includes('!inner'))throw Error('Unavailable implicit database relationship');return q;},eq(){return q;},maybeSingle(){requests.push(table);return Promise.resolve({data:table==='notification_preferences'?{email:!deny}:table==='matches'?{id:'m',tournament_id:'t',publication_status:'PUBLISHED',status}:table==='tournaments'?{is_public:true,status:'Active'}:null});},then(resolve){resolve({data:[{tournament_id:'t',notify_email:true,notify_fulltime:true,notify_live:true}]});}};return q;}};
 const context={Request,Response,AbortSignal,JSON,Error,String,Object,Array,createClient:()=>db,emailRequest,followerAllows,fetch:async()=>{sends++;return new Response(JSON.stringify(fail?{errors:['Temporary provider error']}:{message_ids:['x']}),{status:fail?503:200,headers:{'Content-Type':'application/json'}});},Deno:{env:{get:k=>({MAILTRAP_API_TOKEN:'test'}[k]||'test')},serve:fn=>handler=fn}};
 vm.runInNewContext(code,context);
 const unauthorized=await handler(new Request('https://example.com',{method:'POST',body:'{}'}));assert.equal(unauthorized.status,401);
 const response=await handler(new Request('https://example.com',{method:'POST',body:'{}',headers:{'X-Worker-Secret':'x'.repeat(40)}}));const result=await response.json();return{requests,rpcs,sends,result};
}
let r=await run();assert.equal(r.sends,1);assert.equal(r.result.sent,1);assert.ok(r.requests.includes('matches')&&r.requests.includes('tournaments'));
r=await run({deny:true});assert.equal(r.sends,0);assert.equal(r.result.skipped,1);
r=await run({kind:'live',status:'Completed'});assert.equal(r.sends,0);assert.equal(r.result.skipped,1);
r=await run({fail:true});assert.equal(r.result.failed,1);assert.ok(r.rpcs.find(x=>x.name==='complete_communication_job').args.p_error.includes('Temporary provider error'));
console.log('PASS: authenticated worker, explicit match/tournament reads, preferences, obsolete kickoff suppression and useful provider failure logging.');
