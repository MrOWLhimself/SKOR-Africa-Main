import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
// Lighter analytics (2026-11-05, after a disk I/O outage):
// - rate limiting is kept in memory per instance instead of 2 reads + 2 writes on analytics_ingest_limits per event;
// - heartbeats write at most once a minute per session; visitor_sessions lookups use the session_id index.
const TZ_COUNTRY: Record<string, string> = {"Africa/Abidjan":"CI","Africa/Accra":"GH","Africa/Addis_Ababa":"ET","Africa/Algiers":"DZ","Africa/Asmara":"ER","Africa/Asmera":"ER","Africa/Bamako":"ML","Africa/Bangui":"CF","Africa/Banjul":"GM","Africa/Bissau":"GW","Africa/Blantyre":"MW","Africa/Brazzaville":"CG","Africa/Bujumbura":"BI","Africa/Cairo":"EG","Africa/Casablanca":"MA","Africa/Ceuta":"ES","Africa/Conakry":"GN","Africa/Dakar":"SN","Africa/Dar_es_Salaam":"TZ","Africa/Djibouti":"DJ","Africa/Douala":"CM","Africa/El_Aaiun":"EH","Africa/Freetown":"SL","Africa/Gaborone":"BW","Africa/Harare":"ZW","Africa/Johannesburg":"ZA","Africa/Juba":"SS","Africa/Kampala":"UG","Africa/Khartoum":"SD","Africa/Kigali":"RW","Africa/Kinshasa":"CD","Africa/Lagos":"NG","Africa/Libreville":"GA","Africa/Lome":"TG","Africa/Luanda":"AO","Africa/Lubumbashi":"CD","Africa/Lusaka":"ZM","Africa/Malabo":"GQ","Africa/Maputo":"MZ","Africa/Maseru":"LS","Africa/Mbabane":"SZ","Africa/Mogadishu":"SO","Africa/Monrovia":"LR","Africa/Nairobi":"KE","Africa/Ndjamena":"TD","Africa/Niamey":"NE","Africa/Nouakchott":"MR","Africa/Ouagadougou":"BF","Africa/Porto-Novo":"BJ","Africa/Sao_Tome":"ST","Africa/Timbuktu":"ML","Africa/Tripoli":"LY","Africa/Tunis":"TN","Africa/Windhoek":"NA","America/Chicago":"US","America/Los_Angeles":"US","America/New_York":"US","America/Toronto":"CA","Asia/Dubai":"AE","Asia/Kolkata":"IN","Asia/Shanghai":"CN","Australia/Sydney":"AU","Europe/Berlin":"DE","Europe/Dublin":"IE","Europe/London":"GB","Europe/Paris":"FR"};

function allowedOrigin(req:Request){
 const origin=req.headers.get("origin")||"";
 if(!origin)return "";
 try{
  const u=new URL(origin);
  const extra=(Deno.env.get("ANALYTICS_ALLOWED_ORIGINS")||"").split(",").map(x=>x.trim()).filter(Boolean);
  if(u.protocol==="https:"&&(u.hostname==="skor.africa"||u.hostname.endsWith(".skor.africa")||extra.includes(origin)))return origin;
 }catch(_){ /* invalid origin */ }
 return null;
}
function corsFor(req:Request){
 const origin=allowedOrigin(req);
 return {...(origin?{"Access-Control-Allow-Origin":origin,"Vary":"Origin"}:{}),"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-supabase-api-version","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
}
const enc=new TextEncoder();
async function sha256(v:string){const b=await crypto.subtle.digest("SHA-256",enc.encode(v));return Array.from(new Uint8Array(b)).map(x=>x.toString(16).padStart(2,"0")).join("")}
// Every action event the web app sends (kept in step with trackCustomEvent calls in the app).
const CUSTOM_EVENTS=new Set(["share","follow","search","download","outbound_click","prediction_submit","trial_view","club_view","player_view","competition_view","media_view","video_view","select_content","match_share","follow_preference_change","competition_follow","competition_unfollow","signup","login"]);
const text=(value:unknown,max=500)=>String(value??"").slice(0,max);
const regionName=(code:string)=>{try{return new Intl.DisplayNames(["en"],{type:"region"}).of(code)||"";}catch{return "";}};
function resolveCountry(req:Request,body:Record<string,unknown>){
 for(const h of ["cf-ipcountry","x-vercel-ip-country","cloudfront-viewer-country","x-appengine-country","x-country-code"]){
  const code=(req.headers.get(h)||"").trim().toUpperCase();
  if(/^[A-Z]{2}$/.test(code)&&!["XX","T1","ZZ"].includes(code)){const name=regionName(code);if(name)return name;}
 }
 const tzCode=TZ_COUNTRY[text(body.timezone,64).trim()];
 if(tzCode){const name=regionName(tzCode);if(name)return name;}
 const lang=text(body.language||(req.headers.get("accept-language")||"").split(",")[0],35).trim();
 const m=lang.match(/^([a-z]{2,3})[-_]([A-Za-z]{2})$/i);
 if(m){const code=m[2].toUpperCase();if(!(m[1].toLowerCase()==="en"&&["US","GB"].includes(code))){const name=regionName(code);if(name)return name;}}
 return "Unknown";
}
const number=(value:unknown,min=0,max=86400)=>Math.min(max,Math.max(min,Number(value)||0));
function cleanCommon(input:Record<string,unknown>){
 return {session_id:text(input.session_id,100),visitor_id:text(input.visitor_id,100),page_path:text(input.page_path,1000),page_title:text(input.page_title,300),page_type:text(input.page_type,100),entity_type:text(input.entity_type,100),entity_id:text(input.entity_id,150),entity_name:text(input.entity_name,300),referrer:text(input.referrer,1000),traffic_source:text(input.traffic_source,100),device_type:text(input.device_type,50),browser:text(input.browser,100),os:text(input.os,100),country:text(input.country||"Unknown",100),region:text(input.region||"Unknown",100),city:text(input.city||"Unknown",100)};
}
// In-memory limits (per instance): 3000/hour per IP, 300/hour per visitor; heartbeat writes at most once a minute.
const limits=new Map<string,{bucket:string,count:number}>();
const lastBeat=new Map<string,number>();
function overLimit(key:string,bucket:string,max:number){const row=limits.get(key);if(!row||row.bucket!==bucket){limits.set(key,{bucket,count:1});if(limits.size>20000)limits.clear();return false;}row.count++;return row.count>max;}
const admin=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});

Deno.serve(async (req:Request)=>{
 const cors=corsFor(req);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(allowedOrigin(req)===null)return new Response(JSON.stringify({error:"Origin not allowed"}),{status:403,headers:cors});
 if(req.method!=="POST")return new Response(JSON.stringify({error:"Method not allowed"}),{status:405,headers:cors});
 try{
  const body=await req.json();
  const action=text(body.action,50);
  const rawIp=(req.headers.get("cf-connecting-ip")||req.headers.get("x-real-ip")||req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"unknown");
  const ipHash=await sha256(rawIp);
  const hour=new Date();hour.setUTCMinutes(0,0,0);const bucket=hour.toISOString();
  const visitorId=text(body.visitor_id,100);
  if(overLimit(`ip:${ipHash}`,bucket,3000)||(visitorId&&overLimit(`v:${ipHash}:${visitorId}`,bucket,300)))return new Response(JSON.stringify({error:"Analytics rate limit exceeded"}),{status:429,headers:{...cors,"Retry-After":"60"}});

  if(action==="heartbeat"){
   const sessionId=text(body.session_id,100);
   if(!sessionId)return new Response(JSON.stringify({error:"Session is required"}),{status:400,headers:cors});
   const now=Date.now();const prev=lastBeat.get(sessionId)||0;
   if(now-prev<60000)return new Response(JSON.stringify({success:true,throttled:true}),{headers:cors});
   lastBeat.set(sessionId,now);if(lastBeat.size>20000)lastBeat.clear();
   await admin.from("visitor_sessions").update({last_seen_at:new Date().toISOString(),last_page:text(body.last_page,1000),duration_seconds:number(body.duration_seconds),page_views:number(body.page_views,1,100000)}).eq("session_id",sessionId).eq("visitor_id",visitorId);
   return new Response(JSON.stringify({success:true}),{headers:cors});
  }

  // Cookie-free count for visitors without analytics consent: no visitor, session, IP or user is stored.
  if(action==="anon_view"){
   const path=text(body.page_path,1000);
   if(!path.startsWith("/"))return new Response(JSON.stringify({error:"Invalid analytics payload"}),{status:400,headers:cors});
   const {error}=await admin.rpc("analytics_anon_hit",{p_page_path:path,p_page_type:text(body.page_type,60),p_entity_type:text(body.entity_type,60),p_entity_id:text(body.entity_id,150),p_traffic_source:text(body.traffic_source,60),p_device_type:text(body.device_type,30),p_country:resolveCountry(req,body),p_consent_state:body.consent_state==="rejected"?"rejected":"none"});
   if(error)throw error;
   return new Response(JSON.stringify({success:true}),{headers:cors});
  }

  let userId="";
  const authorization=req.headers.get("Authorization");
  if(authorization?.startsWith("Bearer ")&&action!=="page_exit"){const {data}=await admin.auth.getUser(authorization.slice(7));userId=data.user?.id||"";}
  const geoCountry=resolveCountry(req,body);

  if(action==="platform_error"){
   const allowedSources=new Set(["frontend","edge","database","sync","match","standings","realtime","auth"]);
   const allowedSeverity=new Set(["info","warning","error","critical"]);
   const source=allowedSources.has(String(body.source))?String(body.source):"frontend";
   const severity=allowedSeverity.has(String(body.severity))?String(body.severity):"error";
   const message=text(body.message||"Unknown platform error",1200);
   const code=text(body.code||"UNCLASSIFIED",120);
   const route=text(body.route,500)||null;
   const functionName=text(body.function_name,160)||null;
   const statusCode=Number.isFinite(Number(body.status_code))?Number(body.status_code):null;
   const stack=text(body.stack,4000)||null;
   const context=body.context&&typeof body.context==="object"?body.context:{};
   const fingerprint=await sha256(`${source}|${code}|${statusCode||""}|${route||""}|${functionName||""}|${message.slice(0,240)}`);
   const {data:existing}=await admin.from("platform_error_events").select("id,occurrence_count").eq("fingerprint",fingerprint).maybeSingle();
   let occurrenceCount=1;
   if(existing?.id){occurrenceCount=Number(existing.occurrence_count||0)+1;const {error}=await admin.from("platform_error_events").update({source,severity,code,message,route,function_name:functionName,status_code:statusCode,stack,context,last_seen_at:new Date().toISOString(),occurrence_count:occurrenceCount,status:"OPEN"}).eq("id",existing.id);if(error)throw error;}
   else{const {error}=await admin.from("platform_error_events").insert({fingerprint,source,severity,code,message,route,function_name:functionName,status_code:statusCode,stack,context});if(error)throw error;}
   if((statusCode&&statusCode>=500&&occurrenceCount>=3)||severity==="critical"){await admin.from("platform_health_checks").insert({service_key:source==="edge"&&functionName?`edge:${functionName}`:`errors:${source}`,status:"DEGRADED",message:`${code}: ${message}`.slice(0,1000),metadata:{fingerprint,occurrence_count:occurrenceCount,status_code:statusCode,route}});}
   return new Response(JSON.stringify({success:true,fingerprint,occurrence_count:occurrenceCount}),{status:202,headers:cors});
  }

  if(action==="page_view"){
   const common=cleanCommon({...body,country:geoCountry,region:"Unknown",city:"Unknown"});
   if(!common.session_id||!common.visitor_id||!common.page_path.startsWith("/"))return new Response(JSON.stringify({error:"Invalid analytics payload"}),{status:400,headers:cors});
   const now=new Date().toISOString();
   const pageViewId=crypto.randomUUID();
   const {error:pageError}=await admin.from("page_views").insert({id:pageViewId,...common,user_id:userId,entered_at:now,created_at:now,trust_level:userId?"authenticated":"raw",source_ip_hash:ipHash,scroll_depth:number(body.scroll_depth,0,100),is_bounce:true,time_on_page_seconds:0});
   if(pageError)throw pageError;
   await admin.from("analytics_events").insert({id:crypto.randomUUID(),...common,user_id:userId,event_type:common.entity_type?`${common.entity_type}_view`:"page_view",utm_source:text(body.utm_source,150),utm_medium:text(body.utm_medium,150),utm_campaign:text(body.utm_campaign,150),screen_width:number(body.screen_width,0,10000),screen_height:number(body.screen_height,0,10000),scroll_depth:number(body.scroll_depth,0,100),trust_level:userId?"authenticated":"raw",source_ip_hash:ipHash,created_at:now});
   const sessionPayload={visitor_id:common.visitor_id,user_id:userId,is_returning:Boolean(body.is_returning),first_page:text(body.first_page||common.page_path,1000),last_page:common.page_path,traffic_source:common.traffic_source,referrer:common.referrer,device_type:common.device_type,browser:common.browser,os:common.os,country:common.country,region:common.region,city:common.city,started_at:text(body.started_at||now,50),last_seen_at:now,duration_seconds:number(body.duration_seconds),page_views:number(body.page_views,1,100000),updated_at:now};
   const {data:existing}=await admin.from("visitor_sessions").select("id").eq("session_id",common.session_id).maybeSingle();
   let sessionRecordId=existing?.id;
   if(sessionRecordId){await admin.from("visitor_sessions").update(sessionPayload).eq("id",sessionRecordId);}
   else{sessionRecordId=crypto.randomUUID();await admin.from("visitor_sessions").insert({id:sessionRecordId,session_id:common.session_id,...sessionPayload,created_at:now});}
   lastBeat.set(common.session_id,Date.now());
   return new Response(JSON.stringify({success:true,page_view_id:pageViewId,session_record_id:sessionRecordId}),{headers:cors});
  }

  if(action==="page_exit"){
   const pageViewId=text(body.page_view_id,100);
   if(!pageViewId)return new Response(JSON.stringify({error:"Page view is required"}),{status:400,headers:cors});
   await admin.from("page_views").update({time_on_page_seconds:number(body.time_on_page_seconds),scroll_depth:number(body.scroll_depth,0,100),is_bounce:Boolean(body.is_bounce)}).eq("id",pageViewId).eq("visitor_id",visitorId);
   return new Response(JSON.stringify({success:true}),{headers:cors});
  }

  if(action==="custom_event"){
   const eventType=text(body.event_type,100);
   if(!CUSTOM_EVENTS.has(eventType))return new Response(JSON.stringify({error:"Unsupported analytics event"}),{status:400,headers:cors});
   const common=cleanCommon({...body,country:geoCountry,region:"Unknown",city:"Unknown"});
   if(!common.session_id||!common.visitor_id)return new Response(JSON.stringify({error:"Invalid analytics payload"}),{status:400,headers:cors});
   const {error}=await admin.from("analytics_events").insert({id:crypto.randomUUID(),...common,user_id:userId,event_type:eventType,metadata:typeof body.metadata==="object"?body.metadata:{value:text(body.metadata,1000)},trust_level:userId?"authenticated":"raw",source_ip_hash:ipHash,created_at:new Date().toISOString()});
   if(error)throw error;
   return new Response(JSON.stringify({success:true}),{headers:cors});
  }
  return new Response(JSON.stringify({error:"Unknown action"}),{status:400,headers:cors});
 }catch(error){
  console.error("public_analytics",error);
  return new Response(JSON.stringify({error:"Analytics request failed"}),{status:500,headers:cors});
 }
});
