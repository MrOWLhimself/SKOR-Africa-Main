import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "https://esm.sh/@supabase/supabase-js@2.107.0";
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const SRC='15de7a2e-d346-41eb-b849-c6d67c6d4b75';
const response=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
async function fetchPage(url:string){const r=await fetch(url,{signal:AbortSignal.timeout(10000),headers:{'User-Agent':'SKOR-Africa-Official-Player-Sync/2.0'}});if(!r.ok)throw Error(`source_http_${r.status}`);return r.text();}
function payload(html:string){return [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m=>{const a=m[1].match(/^self\.__next_f\.push\((.*)\)$/);if(!a)return '';const v=JSON.parse(a[1]);return typeof v[1]==='string'?v[1]:''}).join('');}
function objectAt(text:string,key:string){const marker=`"${key}":`,start=text.indexOf(marker);if(start<0)throw Error(`source_schema_missing_${key}`);const rest=text.slice(start+marker.length);let depth=0,quoted=false,escaped=false;for(let i=0;i<rest.length;i++){const c=rest[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue;}if(c==='"')quoted=true;else if(c==='{'||c==='[')depth++;else if(c==='}'||c===']'){depth--;if(depth===0)return JSON.parse(rest.slice(0,i+1));}}throw Error('source_json_incomplete');}
Deno.serve(async req=>{if(req.method!=='POST')return response({error:'POST required'},405);
const auth=await db.rpc('competition_sync_validate_cron_key',{p_key:req.headers.get('x-skor-cron-key')||''});if(auth.error||!auth.data)return response({error:'invalid scheduler credential'},403);
try{
 const links:any[]=[];for(let offset=0;;offset+=1000){const q=await db.from('competition_sync_entity_links').select('external_id,metadata').eq('source_id',SRC).eq('entity_type','PLAYER').order('external_id').range(offset,offset+999);if(q.error)throw q.error;links.push(...q.data);if(q.data.length<1000)break;}
 links.sort((a,b)=>String(a.metadata?.player_sync_attempted_at||a.metadata?.player_stats_checked_at||'').localeCompare(String(b.metadata?.player_sync_attempted_at||b.metadata?.player_stats_checked_at||'')));
 const groups=objectAt(payload(await fetchPage('https://1xcup.ng/player-statistics')),'statGroups');
 const cleanSheets=new Map<string,number>(); const leaders=new Map<string,string>();
 for(const [category, rows] of Object.entries(groups)) for(const row of rows as any[]){const id=row.playerHref?.match(/-(\d+)$/)?.[1];if(!id)continue;leaders.set(id,`https://1xcup.ng${row.playerHref}`);if(['best-goalkeepers','defenders'].includes(category))cleanSheets.set(id,Number(row.value));}
 const targets=new Map<string,string>();
 const priority=[...leaders].sort((a,b)=>String(links.find(l=>l.external_id===a[0])?.metadata?.player_sync_attempted_at||'').localeCompare(String(links.find(l=>l.external_id===b[0])?.metadata?.player_sync_attempted_at||'')));
 for(const [id,url] of priority.slice(0,4))targets.set(id,url);for(const l of links.slice(0,8)){const url=l.metadata?.source_url;if(typeof url==='string'&&/^https:\/\/1xcup.ng\/players\/[a-zA-Z0-9-]+$/.test(url))targets.set(l.external_id,url);}
 const state=await db.from('competition_player_sync_state').select('directory_page').eq('source_id',SRC).single();if(state.error)throw state.error;
 const directory=payload(await fetchPage(`https://1xcup.ng/players?page=${state.data.directory_page}`));
 const players=objectAt(directory,'players');for(const p of players.slice(0,16)){if(p.slug&&p.id)targets.set(String(p.id),`https://1xcup.ng/players/${p.slug}`);}
 const total=Number(directory.match(/"total":(\d+)/)?.[1]||2474),pages=Math.ceil(total/16);
 const results:any[]=[];const entries=[...targets];let cursor=0;
 await Promise.all(Array.from({length:8},async()=>{while(cursor<entries.length){const [id,url]=entries[cursor++];try{const p=objectAt(payload(await fetchPage(url)),'player');if(String(p.id)!==id)throw Error('source_identity_mismatch');if(cleanSheets.has(id))p.stats.cleanSheets=cleanSheets.get(id);const q=await db.rpc('sync_1xcup_player_snapshot',{p_payload:p});if(q.error)throw q.error;results.push(q.data);}catch(e){results.push({ok:false,external_id:id,error:String(e)});}const l=links.find(x=>x.external_id===id);if(l)await db.from('competition_sync_entity_links').update({metadata:{...l.metadata,player_sync_attempted_at:new Date().toISOString()}}).eq('source_id',SRC).eq('entity_type','PLAYER').eq('external_id',id);}}));
 const failed=results.filter(x=>!x.ok);
 const saved=await db.from('competition_player_sync_state').update({directory_page:state.data.directory_page>=pages?1:state.data.directory_page+1,last_run_at:new Date().toISOString(),last_result:{attempted:results.length,synced:results.length-failed.length,failed}}).eq('source_id',SRC);if(saved.error)throw saved.error;
 return response({success:failed.length===0,results},failed.length?207:200);
}catch(e){return response({error:String(e)},500);}});
