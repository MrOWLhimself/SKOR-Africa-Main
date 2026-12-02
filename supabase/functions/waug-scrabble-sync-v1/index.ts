import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "https://esm.sh/@supabase/supabase-js@2.107.0";
import {parseFeed,parsePairings,normalize} from './parser.mjs';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
async function get(url:string){
 const u=new URL(url);if(u.hostname!=='nigerianscrabble.com'||!u.pathname.startsWith('/tsh/wauggames2026')||u.protocol!=='https:')throw Error('Source not allowed');
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(12000),headers:{'User-Agent':'SKOR-Africa-WAUG-Scoreboard-Sync/1.0'}});
 if(!r.ok)throw Error(`Source HTTP ${r.status}`);
 const text=await r.text();if(text.length>2000000)throw Error('Source response exceeds limit');return text;
}
async function sync(source:any){
 const base=source.base_url;
 const [script,index]=await Promise.all([get(base+'tourney.js'),get(base+'index.html')]);
 const feed=parseFeed(script);
 const rounds=[...new Set([...index.matchAll(/A-matchups-(\d{3})\.html/g)].map(m=>Number(m[1])))].filter(n=>n>0&&n<=50);
 const pairings:any[]=[];
 // Bound concurrency to keep the venue scoreboard load modest.
 for(let i=0;i<rounds.length;i+=4){const chunk=await Promise.all(rounds.slice(i,i+4).map(async n=>parsePairings(await get(base+`A-matchups-${String(n).padStart(3,'0')}.html`),n,feed.players)));pairings.push(...chunk);}
 const payload=normalize(feed,pairings);
 const {data,error}=await db.rpc('import_waug_scrabble_snapshot',{p_source_id:source.id,p_payload:payload});
 if(error)throw error;return data;
}
Deno.serve(async req=>{
 if(req.method!=='POST')return reply({error:'POST required'},405);
 const auth=await db.rpc('competition_sync_validate_cron_key',{p_key:req.headers.get('x-skor-cron-key')||''});
 if(auth.error||auth.data!==true)return reply({error:'Invalid scheduler credential'},403);
 const q=await db.from('competition_sync_sources').select('id,base_url,consecutive_failures').eq('adapter_key','waug-scrabble-tsh-v1').eq('status','ACTIVE');
 if(q.error)return reply({error:'Source configuration unavailable'},500);
 const results=await Promise.all((q.data||[]).map(async source=>{
  try{return {source_id:source.id,...await sync(source)};}
  catch(e){const error=String((e as any)?.message||e).slice(0,1000);const now=new Date().toISOString();
   await db.from('competition_sync_runs').insert({source_id:source.id,run_type:'SCHEDULED_SYNC',trigger_source:'CRON',status:'FAILED',finished_at:now,failed_count:1,error_message:error});
   await db.from('competition_sync_sources').update({last_attempt_at:now,last_failure_at:now,last_error:error,consecutive_failures:source.consecutive_failures+1,health_status:'DEGRADED'}).eq('id',source.id);
   console.error('WAUG Scrabble sync failed',{source_id:source.id,error});return {source_id:source.id,success:false,error};
  }
 }));
 return reply({success:results.every(r=>r.success||r.skipped),results},results.some(r=>r.success===false)?207:200);
});
