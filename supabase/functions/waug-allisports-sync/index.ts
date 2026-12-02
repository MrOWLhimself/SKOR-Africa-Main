import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const url=Deno.env.get('SUPABASE_URL')!;
const serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
const base='https://data.allimediahub.com/api/waug/2026/';

Deno.serve(async req=>{
 if(req.method!=='POST') return Response.json({error:'POST required'},{status:405});
 const {data:config,error:configError}=await db.rpc('waug_allisports_runtime_config');
 if(configError) return Response.json({error:'Connector configuration unavailable'},{status:503});
 const supplied=req.headers.get('x-sync-token')||'';
 const encoder=new TextEncoder();
 const hash=async(value:string)=>new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
 const [a,b]=await Promise.all([hash(supplied),hash(config.sync_token||'')]);
 let difference=0;for(let i=0;i<a.length;i++) difference|=a[i]^b[i];
 if(!config.sync_token||!supplied||difference!==0) return Response.json({error:'Unauthorized'},{status:401});
 const feedKey=Deno.env.get('ALLISPORTS_API_KEY')||config.feed_key;
 if(!feedKey){
  await db.from('waug_allisports_feed_state').update({status:'awaiting_key',last_attempt_at:new Date().toISOString(),last_error:'ALLISPORTS_API_KEY is not configured'}).eq('id',true);
  return Response.json({status:'awaiting_key',message:'Add the AlliSports feed key in backend secrets.'},{status:503});
 }
 const {data:state}=await db.from('waug_allisports_feed_state').select('*').eq('id',true).single();
 if(state?.retry_after&&Date.parse(state.retry_after)>Date.now()) return Response.json({status:'backoff'});
 const started=new Date().toISOString();
 await db.from('waug_allisports_feed_state').update({last_attempt_at:started,status:'syncing'}).eq('id',true);
 const outcomes:Record<string,unknown>={};
 let retryAfter:string|null=null;
 try{
  const fetchFeed=async(path:string)=>{
   const response=await fetch(base+path,{headers:{'x-api-key':feedKey},signal:AbortSignal.timeout(10000)});
   if(response.status===429){const seconds=Number(response.headers.get('Retry-After'));retryAfter=new Date(Date.now()+(Number.isFinite(seconds)&&seconds>0?seconds:60)*1000).toISOString();}
   if(!response.ok) throw new Error(`Feed HTTP ${response.status}`);
   const payload=await response.json();
   if(payload.apiVersion!=='1'||payload.games?.series!=='waug'||String(payload.games?.edition)!=='2026') throw new Error('Unexpected feed envelope');
   const {data,error}=await db.rpc('waug_allisports_ingest',{p_endpoint:path,p_payload:payload});
   if(error) throw new Error(`Feed snapshot ${path}: ${error.code || 'database_error'} ${error.message}`);
   outcomes[path]=data;return payload;
  };
  const matches=await fetchFeed('matches');
  await fetchFeed('results');
  await fetchFeed('medal-table');
  const raceResponse=await fetch('https://data.allimediahub.com/api/public/waug/2026/races',{signal:AbortSignal.timeout(10000)});
  if(!raceResponse.ok)throw new Error('Race list HTTP '+raceResponse.status);
  const raceList=await raceResponse.json();
  if(!Array.isArray(raceList.events))throw new Error('Invalid race list');
  for(const race of raceList.events){
   if(!/^[0-9a-f-]{36}$/i.test(race.id))throw new Error('Invalid race ID');
   const rr=await fetch('https://data.allimediahub.com/api/public/waug/2026/races/'+race.id,{signal:AbortSignal.timeout(10000)});
   if(!rr.ok)throw new Error('Race detail HTTP '+rr.status);
   const rp=await rr.json();
   const {data,error}=await db.rpc('waug_allisports_ingest_race_detail',{p_payload:rp});
   if(error)throw new Error('Race import: '+error.message);
   outcomes['races/'+race.id]=data;
  }
  const refreshReference=!state?.cursors?.referenceAt||Date.now()-Date.parse(state.cursors.referenceAt)>3600000;
  const cursors={...(state?.cursors||{})};
  if(refreshReference){for(const path of ['events','sports','universities']) await fetchFeed(path);cursors.referenceAt=started;}
  const list=matches.data?.matches;
  if(!Array.isArray(list)) throw new Error('Unexpected match list');
  const offset=Number(cursors.matchOffset)||0;
  const live=list.filter((item:any)=>item.status==='live');
  const selected=new Map<string,any>();
  for(const item of live) selected.set(item.id,item);
  const background=Math.min(20,list.length);
  for(let j=0;j<background;j++){const item=list[(offset+j)%list.length];if(selected.size<Math.max(20,live.length))selected.set(item.id,item);}
  const detailList=[...selected.values()];
  for(let batch=0;batch<detailList.length;batch+=4){
   await Promise.all(detailList.slice(batch,batch+4).map(async(item:any)=>{
    if(!/^[0-9a-f-]{36}$/i.test(item.id)) throw new Error('Invalid source match identity');
    await fetchFeed(`matches/${item.id}`);
   }));
  }
  cursors.matchOffset=list.length?(offset+background)%list.length:0;
  await db.from('waug_allisports_feed_state').update({status:'connected',last_success_at:started,last_error:null,retry_after:null,cursors}).eq('id',true);
  return Response.json({status:'connected',outcomes});
 }catch(error){
  const message=error instanceof Error?error.message:'Feed request failed';
  await db.from('waug_allisports_feed_state').update({status:message==='Feed HTTP 401'?'invalid_key':'error',last_error:message,retry_after:retryAfter}).eq('id',true);
  return Response.json({status:'blocked',error:message},{status:502});
 }
});
