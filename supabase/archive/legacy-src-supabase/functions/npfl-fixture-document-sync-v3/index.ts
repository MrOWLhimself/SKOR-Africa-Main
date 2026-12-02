import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.107.0";
import * as pdfjs from "npm:pdfjs-dist@4.10.38/legacy/build/pdf.mjs";

const U=Deno.env.get('SUPABASE_URL')!, K=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db=createClient(U,K,{auth:{persistSession:false}});
const HEAD={Accept:'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8','User-Agent':'SKOR-Africa-NPFL-Document-Sync/3.0 (+https://skor.africa)'};
const clean=(s:string)=>String(s??'').replace(/&amp;/gi,'&').replace(/&#8211;|&ndash;/gi,'-').replace(/&#8217;|&rsquo;/gi,"'").replace(/&nbsp;/gi,' ').replace(/\s+/g,' ').trim();
const slug=(s:string)=>clean(s).toLowerCase().replace(/int['’]?l/g,'international').replace(/\([^)]*\)/g,' ').replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
const TEAM_ALIASES:Record<string,string>={
 'shooting-stars':'npfl-club-3sc','shooting-stars-sports-club':'npfl-club-3sc','3sc':'npfl-club-3sc',
 'rangers-international':'npfl-club-rangers','rangers-international-fc':'npfl-club-rangers',
 'enyimba-international':'npfl-club-enyimba','enyimba-fc':'npfl-club-enyimba',
 'kun-khalifat':'npfl-club-kun-khalifat','kun-khalifat-fc':'npfl-club-kun-khalifat',
 'wikki-tourist':'npfl-club-wikki-tourists','wikki-tourists':'npfl-club-wikki-tourists','wikki-tourists-fc':'npfl-club-wikki-tourists',
 'el-kanemi-warriors':'npfl-club-el-kanemi-warriors','el-kanemi-warriors-fc':'npfl-club-el-kanemi-warriors',
 'remo-stars':'npfl-club-remo-stars','remo-stars-fc':'npfl-club-remo-stars',
 'bayelsa-united':'npfl-club-bayelsa-united','bayelsa-united-fc':'npfl-club-bayelsa-united'
};
async function fetchText(url:string){const r=await fetch(url,{headers:HEAD});const t=await r.text();if(!r.ok)throw new Error(`${url} returned ${r.status}`);return t;}
async function discoverPdf(year='2026-2027'){
 const html=await fetchText('https://npfl.com.ng/npfl-documents/');
 const anchors=[...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(m=>({href:m[1],label:clean(m[2].replace(/<[^>]+>/g,' '))}));
 const needle=year==='2026-2027'?/OFFICIAL\s+FIXTURES\s+FOR\s+2026[-/]?2027\s+NPFL\s+SEASON/i:/2025[-/]?2026.*FIXTURE/i;
 const hit=anchors.find(a=>needle.test(a.label))||anchors.find(a=>/2026[-/]?2027/i.test(a.href)&&/\.pdf(?:$|\?)/i.test(a.href));
 if(!hit) throw new Error(`Official ${year} fixture document link not found`);
 return new URL(hit.href,'https://npfl.com.ng/').href;
}
async function pdfText(url:string){
 const r=await fetch(url,{headers:HEAD});if(!r.ok)throw new Error(`PDF ${r.status}`);
 const data=new Uint8Array(await r.arrayBuffer());
 const task=(pdfjs as any).getDocument({data,disableWorker:true,useWorkerFetch:false,isEvalSupported:false});
 const doc=await task.promise;let out='';
 for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i);const content=await page.getTextContent();out+=`\n${content.items.map((x:any)=>x.str).join(' ')}`;}
 return {text:out,numPages:doc.numPages,bytes:data.byteLength};
}
function parseDate(s:string){const m=s.match(/(\d{1,2})\/(\d{1,2})\/(20\d{2})/);return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:null;}
function parseTime(s:string){const m=s.match(/(\d{1,2}):(\d{2})\s*(am|pm)/i);if(!m)return null;let h=+m[1];if(m[3].toLowerCase()==='pm'&&h<12)h+=12;if(m[3].toLowerCase()==='am'&&h===12)h=0;return `${String(h).padStart(2,'0')}:${m[2]}`;}
function parseFixtureText(text:string){
 const normalized=text.replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();
 const md=[...normalized.matchAll(/MATCHDAY\s+(\d+)\s*[:\-]/gi)].map(m=>({idx:m.index||0,md:+m[1]}));
 const rows:any[]=[];
 const re=/(\d{1,3})\s+([A-Za-z0-9.'&’()\-\s]+?)\s+vs\s+([A-Za-z0-9.'&’()\-\s]+?)\s+(\d{1,2}:\d{2}\s*(?:am|pm))\s+([A-Za-z .&'’()\-]+?)\s+(\d{1,2}\/\d{1,2}\/20\d{2})/gi;
 for(const m of normalized.matchAll(re)){const idx=m.index||0;let matchday:null|number=null;for(const x of md){if(x.idx>idx)break;matchday=x.md;}rows.push({serial:+m[1],home:clean(m[2]),away:clean(m[3]),time:parseTime(m[4]),venue:clean(m[5]),date:parseDate(m[6]),matchday});}
 return rows;
}
async function ensureClub(name:string){
 const s=slug(name),alias=TEAM_ALIASES[s];if(alias){const {data}=await db.from('clubs').select('id,name').eq('id',alias).maybeSingle();if(data)return data;}
 const {data:bySlug}=await db.from('clubs').select('id,name').eq('slug',s).limit(1);if(bySlug?.[0])return bySlug[0];
 const id=`npfl-club-${s}`;const {data,error}=await db.from('clubs').insert({id,name:clean(name),slug:s,is_public:true,country_code:'NG',external_records_enabled:true}).select('id,name').single();if(error)throw error;return data;
}
async function ensureTeam(tournamentId:string,competitionId:string,seasonId:string,name:string){
 const club=await ensureClub(name);const {data:existing}=await db.from('teams').select('id,name,club_id').eq('tournament_id',tournamentId).eq('club_id',club.id).maybeSingle();if(existing)return existing;
 const id=`${tournamentId}-team-${slug(name)}`;const {data,error}=await db.from('teams').insert({id,tournament_id:tournamentId,season_id:seasonId,competition_id:competitionId,club_id:club.id,name:club.name,registration_status:'Approved'}).select('id,name,club_id').single();if(error)throw error;return data;
}
async function syncRows(rows:any[],cfg:any,dry=false){let created=0,updated=0,skipped=0;for(const f of rows){if(!f.date||!f.home||!f.away){skipped++;continue;}const home=await ensureTeam(cfg.tournament_id,cfg.competition_id,cfg.season_id,f.home),away=await ensureTeam(cfg.tournament_id,cfg.competition_id,cfg.season_id,f.away);const id=`npfl-${cfg.season_key}-m${String(f.serial).padStart(3,'0')}`;const row:any={id,tournament_id:cfg.tournament_id,season_id:cfg.season_id,competition_id:cfg.competition_id,home_team_id:home.id,away_team_id:away.id,home_team_name:home.name,away_team_name:away.name,home_score:0,away_score:0,status:'Scheduled',match_date:f.date,match_time:f.time||'16:00',venue:f.venue||null,round_number:f.matchday||null,round_name:f.matchday?`Matchday ${f.matchday}`:null,stage:'league',series_id:`npfl-doc:${cfg.season_key}:${f.serial}`,updated_at:new Date().toISOString()};if(dry)continue;const {data:existing}=await db.from('matches').select('id').eq('id',id).maybeSingle();const {error}=existing?await db.from('matches').update(row).eq('id',id):await db.from('matches').insert(row);if(error)throw error;existing?updated++:created++;}return{created,updated,skipped};}
Deno.serve(async(req)=>{
 if(req.method!=='POST')return new Response('Method not allowed',{status:405});
 try{
  const body=await req.json().catch(()=>({}));const action=body.action||'sync_2026_27';
  if(action==='probe_document'){const url=await discoverPdf('2026-2027');const p=await pdfText(url),rows=parseFixtureText(p.text);return Response.json({success:true,url,pages:p.numPages,bytes:p.bytes,parsed:rows.length,sample:rows.slice(0,5)});}
  const season=action==='sync_2025_26'?{season_key:'2025-26',tournament_id:'npfl-2025-26',season_id:'npfl-2025-26-season',competition_id:'npfl',url:'https://npfl.com.ng/wp-content/uploads/2025/08/THE-2025-2026-NPFL-FIXTURES-1.pdf'}:{season_key:'2026-27',tournament_id:'npfl-2026-27',season_id:'npfl-2026-27-season',competition_id:'npfl',url:await discoverPdf('2026-2027')};
  const p=await pdfText(season.url),rows=parseFixtureText(p.text);if(rows.length<10)throw new Error(`Parsed only ${rows.length} fixtures from ${season.url}`);
  const result=await syncRows(rows,season,!!body.dry_run);return Response.json({success:true,season:season.season_key,url:season.url,pages:p.numPages,parsed:rows.length,...result,dry_run:!!body.dry_run,sample:rows.slice(0,4)});
 }catch(e:any){return Response.json({success:false,error:e.message},{status:500});}
});
