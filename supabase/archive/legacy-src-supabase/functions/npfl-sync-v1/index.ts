import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const API = "https://api.sofascore.com/api/v1/event";
const SOURCE_SLUG = "npfl-sofascore-secondary"; // retained for backward compatibility
const TID = "npfl-2026-27", SID = "npfl-2026-27-season", CID = "npfl";
const headers = { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; SKOR-Africa-NPFL/7.0; +https://skor.africa)" };
const num = (v:any) => v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null;
const clean = (v:any) => String(v ?? "").replace(/\s+/g, " ").trim();

async function getJson(url:string) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 12000);
  try { const r = await fetch(url, { headers, signal:c.signal }); const body = await r.text(); if (!r.ok) throw Error(`${r.status} ${body.slice(0,160)}`); return JSON.parse(body); }
  finally { clearTimeout(t); }
}
function pObj(v:any){ return v?.player || v?.athlete || v || {}; }
function lineups(payload:any, side:"home"|"away") {
  const root = payload?.[side] || payload?.lineups?.[side] || {};
  const rows = Array.isArray(root) ? root : (root.players || root.lineup || root.members || []);
  return rows.map((x:any,i:number)=>{ const p=pObj(x); return { ext:String(p.id||x.playerId||""), name:p.name||p.shortName||x.name||"", position:p.position||x.position||null, jersey:num(x.jerseyNumber??x.shirtNumber??p.jerseyNumber), sub:Boolean(x.substitute??x.isSubstitute??x.bench), captain:Boolean(x.captain??x.isCaptain), photo:p.id?`https://www.sofascore.com/api/v1/player/${p.id}/image`:null, order:i }; }).filter((x:any)=>x.ext&&x.name);
}
function incs(payload:any){ return Array.isArray(payload?.incidents) ? payload.incidents : Array.isArray(payload) ? payload : []; }
function kind(x:any){ const t=String(x?.incidentType||x?.type||"").toLowerCase(), c=String(x?.incidentClass||x?.class||"").toLowerCase(); if(t.includes("goal")) return c.includes("own")?"own_goal":c.includes("penalty")?"penalty_goal":"goal"; if(t.includes("card")) return c.includes("red")?"red_card":"yellow_card"; if(t.includes("substitution")) return "substitution"; return null; }
function minute(x:any){ const m=num(x?.time??x?.minute)??0, a=num(x?.addedTime??x?.injuryTime)??0; return { minute:m+(a||0), display:a?`${m}+${a}`:`${m}` }; }
async function source(){ const {data,error}=await db.from("competition_sync_sources").select("*").eq("slug",SOURCE_SLUG).maybeSingle(); if(error||!data) throw error||Error("SofaScore source missing"); return data; }
async function canonicalMatch(src:any,e:any){
  const hid=String(e?.homeTeam?.id||""), aid=String(e?.awayTeam?.id||"");
  const {data:ls}=await db.from("competition_sync_entity_links").select("external_id,local_id").eq("source_id",src.id).eq("entity_type","TEAM").in("external_id",[hid,aid]);
  const map=new Map((ls||[]).map((x:any)=>[String(x.external_id),x.local_id])); if(!map.get(hid)||!map.get(aid)) return null;
  const d=e?.startTimestamp?new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Lagos",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(Number(e.startTimestamp)*1000)):null;
  const {data}=await db.from("matches").select("*").eq("tournament_id",TID).eq("home_team_id",map.get(hid)).eq("away_team_id",map.get(aid)).order("match_date",{ascending:false}).limit(8);
  return (data||[]).find((m:any)=>!d||m.match_date===d)||(data||[])[0]||null;
}
async function player(src:any, teamId:string, r:any){
  const {data:l}=await db.from("competition_sync_entity_links").select("local_id").eq("source_id",src.id).eq("entity_type","PLAYER").eq("external_id",r.ext).maybeSingle();
  const id=l?.local_id||`npfl-sofa-player-${r.ext}`;
  const payload={id,tournament_id:TID,season_id:SID,competition_id:CID,team_id:teamId,display_name:r.name,jersey_number:r.jersey,position:r.position,photo_url:r.photo,source:"SOFASCORE",status:"active",registration_status:"approved"};
  const {error}=await db.from("tournament_players").upsert(payload,{onConflict:"id"}); if(error) throw error;
  await db.from("competition_sync_entity_links").upsert({source_id:src.id,entity_type:"PLAYER",external_id:r.ext,local_id:id,display_name:r.name,metadata:{source:"SOFASCORE",team_id:teamId}},{onConflict:"source_id,entity_type,external_id"}); return id;
}
async function sofaPage(pageUrl:string){
  const c=new AbortController(); const t=setTimeout(()=>c.abort(),15000);
  try {
    const r=await fetch(pageUrl,{headers:{Accept:"text/html,application/xhtml+xml","User-Agent":headers["User-Agent"]},signal:c.signal});
    const html=await r.text(); if(!r.ok) throw Error(`page ${r.status}`);
    const m=html.match(/<script id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i); if(!m) throw Error("SofaScore NEXT_DATA missing");
    const pp=JSON.parse(m[1])?.props?.pageProps||{}; return {event:pp.event,incidents:pp.incidents||[],initialHasLineups:Boolean(pp.initialHasLineups),pageUrl};
  } finally { clearTimeout(t); }
}
async function detail(eventId:string, write:boolean, pageUrl?:string){
  if(!eventId) throw Error("event_id required"); const src=await source(); const out:any={event_id:eventId,source:"SOFASCORE",endpoints:{},completeness:{result:false,scorers:false,lineup:false,cards:false,substitutions:false},written:{players:0,lineup_rows:0,events:0}};
  let ep:any, lp:any, ip:any;
  for(const [k,u] of Object.entries({event:`${API}/${eventId}`,lineups:`${API}/${eventId}/lineups`,incidents:`${API}/${eventId}/incidents`})) try { const d=await getJson(u as string); out.endpoints[k]={ok:true}; if(k==="event")ep=d;if(k==="lineups")lp=d;if(k==="incidents")ip=d; } catch(e:any){ out.endpoints[k]={ok:false,error:e.message}; }
  if((!ep || !ip) && pageUrl){
    try { const pg=await sofaPage(pageUrl); if(!ep&&pg.event){ep={event:pg.event};out.endpoints.event={ok:true,fallback:"PAGE_NEXT_DATA"};} if(!ip&&pg.incidents){ip={incidents:pg.incidents};out.endpoints.incidents={ok:true,fallback:"PAGE_NEXT_DATA"};} out.page_fallback={ok:true,initialHasLineups:pg.initialHasLineups,url:pageUrl}; }
    catch(e:any){out.page_fallback={ok:false,error:e.message,url:pageUrl};}
  }
  const e=ep?.event||ep; if(!e?.id) return out; const m=await canonicalMatch(src,e); out.canonical_match_id=m?.id||null; if(!m) return out;
  const h=lineups(lp,"home"), a=lineups(lp,"away"); out.lineup_counts={home:h.length,away:a.length}; out.completeness.result=m.status==="Completed"&&num(m.home_score)!=null&&num(m.away_score)!=null; out.completeness.lineup=h.length>=11&&a.length>=11; out.completeness.cards=Boolean(out.endpoints.incidents?.ok); out.completeness.substitutions=Boolean(out.endpoints.incidents?.ok);
  const pm=new Map<string,string>();
  if(write&&lp) for(const [team,rows] of [[m.home_team_id,h],[m.away_team_id,a]] as any) for(const r of rows){ const pid=await player(src,team,r); pm.set(r.ext,pid); const {error}=await db.from("match_lineup_players").upsert({id:`sofa-lineup-${m.id}-${r.ext}`,match_id:m.id,team_id:team,player_id:pid,tournament_player_id:pid,display_name:r.name,photo_url:r.photo,position:r.position,jersey_number:r.jersey,is_starting:!r.sub,is_substitute:r.sub,is_captain:r.captain,is_goalkeeper:String(r.position||"").toLowerCase().includes("goal"),order_index:r.order,description:"Imported from SofaScore",updated_at:new Date().toISOString()},{onConflict:"id"}); if(error)throw error;out.written.players++;out.written.lineup_rows++; }
  const incidents=incs(ip), goals=incidents.filter((x:any)=>["goal","own_goal","penalty_goal"].includes(kind(x)||"")); const expected=(num(m.home_score)||0)+(num(m.away_score)||0); out.goal_incidents=goals.length; out.expected_goals=expected; out.completeness.scorers=Boolean(out.endpoints.incidents?.ok)&&goals.length===expected;
  if(write&&ip) for(const x of incidents){ const k=kind(x);if(!k)continue; const po=pObj(x), ext=String(po.id||x.playerId||""), team=x.isHome?m.home_team_id:m.away_team_id; let pid=pm.get(ext)||null;if(!pid&&ext&&po.name)pid=await player(src,team,{ext,name:po.name,position:po.position||null,jersey:null,photo:`https://www.sofascore.com/api/v1/player/${ext}/image`}); const tm=minute(x);const sid=`${eventId}:${x.id||x.incidentId||`${k}:${tm.display}:${ext||clean(po.name)}`}`;const row:any={id:`sofa-event-${sid}`.slice(0,240),match_id:m.id,tournament_id:m.tournament_id,season_id:m.season_id,competition_id:m.competition_id,team_id:team,player_id:pid,player_name:po.name||null,event_type:k,minute:tm.minute,period:x?.period==="period1"?"FIRST_HALF":x?.period==="period2"?"SECOND_HALF":tm.minute<=45?"FIRST_HALF":"SECOND_HALF",status:"approved",source_system:"SOFASCORE",source_event_id:sid,metadata:{source:"SOFASCORE",external_event_id:eventId,display_minute:tm.display,raw:x},official_visibility:"PUBLIC",updated_at:new Date().toISOString()};if(k==="substitution"){const o=pObj(x.playerOut),i=pObj(x.playerIn);row.player_name=o.name||po.name||null;row.related_player_name=i.name||null;row.metadata={...row.metadata,player_out:o,player_in:i};}const {error}=await db.from("match_events").upsert(row,{onConflict:"id"});if(error)throw error;out.written.events++; }
  out.completeness={...out.completeness,overall:Object.values(out.completeness).every(Boolean),checked_at:new Date().toISOString()};
  if(write){const {data:x}=await db.from("competition_external_matches").select("id,payload").eq("source_id",src.id).eq("external_match_id",eventId).order("updated_at",{ascending:false}).limit(1).maybeSingle();if(x?.id)await db.from("competition_external_matches").update({payload:{...(x.payload||{}),detail_completeness:out.completeness,detail_endpoints:out.endpoints,canonical_match_id:m.id,detail_retrieved_at:new Date().toISOString()},retrieved_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",x.id);}
  return out;
}
async function retryMissing(limit:number){const src=await source();const {data}=await db.from("competition_external_matches").select("external_match_id,payload,status,match_date,source_url").eq("source_id",src.id).eq("tournament_id",TID).order("match_date",{ascending:false}).limit(Math.min(Math.max(limit,1),40));const pending=(data||[]).filter((x:any)=>!x.payload?.detail_completeness?.overall).slice(0,Math.min(limit,12));const results=[];for(const x of pending){const custom=x.payload?.customId,slug=x.payload?.slug;const url=custom&&slug?`https://www.sofascore.com/football/match/${slug}/${custom}#id:${x.external_match_id}`:(x.source_url&&String(x.source_url).includes('/football/match/')?x.source_url:undefined);results.push(await detail(String(x.external_match_id),true,url));}return{attempted:results.length,results};}
Deno.serve(async(req)=>{if(req.method!=="POST")return new Response("Method not allowed",{status:405});try{const b=await req.json().catch(()=>({}));if(b.action==="probe")return Response.json({success:true,...await detail(String(b.event_id||""),false,b.page_url?String(b.page_url):undefined)});if(b.action==="sync_match")return Response.json({success:true,...await detail(String(b.event_id||""),true,b.page_url?String(b.page_url):undefined)});if(b.action==="retry_missing"||!b.action)return Response.json({success:true,...await retryMissing(Number(b.limit||8))});return Response.json({success:false,error:"Unknown action"},{status:400});}catch(e:any){return Response.json({success:false,error:e.message},{status:500});}});
