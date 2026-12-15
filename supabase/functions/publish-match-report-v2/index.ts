import {buildMatchNews,buildContext,displayName} from './report.mjs';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'content-type':'application/json'}});
const db=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false,autoRefreshToken:false}});
const slug=(v:unknown)=>String(v??'match').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,55);
const GOALS=['goal','penalty_goal'];
const OK=['approved','confirmed','verified','published','Approved','Confirmed','Verified','Published'];
class Refusal extends Error{constructor(message:string,public status=409){super(message)}}
const dateSlug=(d?:string|null)=>{if(!d)return'';const x=new Date(`${d}T12:00:00Z`);return Number.isNaN(x.getTime())?'':`${x.getUTCDate()}-${x.toLocaleString('en-GB',{month:'short',timeZone:'UTC'}).toLowerCase()}-${x.getUTCFullYear()}`;};

async function uniqueSlug(base:string,matchId:string){
  const {data}=await db.from('blog_posts').select('id').eq('slug',base).maybeSingle();
  if(!data||data.id===`auto-match-report-${matchId}`)return base;
  return `${base}-${slug(matchId).slice(-6)}`;
}

async function generate(matchId:string,{rebuild=false}={}){
  const {data:match,error}=await db.from('matches').select('*').eq('id',matchId).single(); if(error||!match)throw new Refusal('Match not found',404);
  if(String(match.status||'').toLowerCase()!=='completed'||String(match.publication_status||'').toUpperCase()!=='PUBLISHED')throw new Refusal('Publish the completed match result before generating a report');
  const {data:tournament,error:tournamentError}=await db.from('tournaments').select('id,name,logo_url,sport,victory_points,draw_points,defeat_points,period_duration_minutes,regulation_periods,players_on_field,football_format_code,format_overrides').eq('id',match.tournament_id).maybeSingle();
  if(tournamentError)throw tournamentError;
  const [{data:events,error:eventsError},{data:review,error:reviewError}]=await Promise.all([db.from('match_events').select('*').eq('match_id',matchId).in('status',OK).order('minute'),db.from('match_completion_reviews').select('*').eq('match_id',matchId).maybeSingle()]);
  if(eventsError)throw eventsError;
  if(reviewError)throw reviewError;
  if(review?.blocking_issue_count>0)throw new Refusal('Resolve match data issues before publishing a report');
  if(match.waug_event_id||String(match.sport||tournament?.sport||'football').toLowerCase()!=='football')throw new Refusal('Use the sport-specific report for this event');
  const [competitionResult,existingResult,nextResult,standingsResult,playedResult,slugResult,lineupResult]=await Promise.all([
    match.competition_id?db.from('competitions').select('id,name,display_name,slug,logo_url').eq('id',match.competition_id).maybeSingle():Promise.resolve({data:null,error:null}),
    db.from('blog_posts').select('id,slug,status,published_at,source_name,author_slug,review_flag,priority').eq('id',`auto-match-report-${matchId}`).maybeSingle(),
    db.from('matches').select('id,home_team_id,away_team_id,home_team_name,away_team_name,match_date,match_time').eq('tournament_id',match.tournament_id).in('status',['Scheduled','scheduled','Upcoming','upcoming']).gte('match_date',new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos'}).format(new Date())).order('match_date').limit(64),
    db.from('standings').select('team_id,team_name,played,won,drawn,lost,goal_difference,points,group_name,rank_position,stage_id,updated_at').eq('tournament_id',match.tournament_id).limit(400),
    db.from('matches').select('id,home_team_id,away_team_id,home_score,away_score,match_date,match_time,status,result_type').eq('tournament_id',match.tournament_id).in('status',['Completed','completed']).limit(600),
    db.from('match_public_slugs').select('slug').eq('match_id',matchId).eq('is_current',true).maybeSingle(),
    db.from('match_lineup_players').select('id',{count:'exact',head:true}).eq('match_id',matchId)
  ]);
  for(const r of [competitionResult,existingResult,nextResult,standingsResult,playedResult])if(r.error)throw r.error;
  const existing=existingResult.data;
  if(existing&&existing.source_name!==`auto-match-report:${matchId}`)throw new Refusal('This article requires an editor review before replacement');
  if(rebuild&&!existing)throw new Refusal('No generated report exists for this match',404);
  // Season goal tallies for players who scored in this match.
  const scorers=new Set((events||[]).filter((e:any)=>GOALS.includes(e.event_type)&&e.player_name&&!['PENALTIES','PENALTY_SHOOTOUT'].includes(String(e.period).toUpperCase())).map((e:any)=>String(e.player_name)));
  const seasonGoals:Record<string,number>={};
  if(scorers.size){
    const ids=(playedResult.data||[]).map((x:any)=>x.id);
    for(let i=0;i<ids.length;i+=150){
      const {data:g,error:gErr}=await db.from('match_events').select('player_name,period,status,event_type').in('match_id',ids.slice(i,i+150)).in('event_type',GOALS).in('player_name',[...scorers]).limit(5000);
      if(gErr)throw gErr;
      for(const e of g||[]){if(['PENALTIES','PENALTY_SHOOTOUT'].includes(String(e.period).toUpperCase()))continue;if(e.status&&!OK.includes(e.status))continue;seasonGoals[e.player_name]=(seasonGoals[e.player_name]||0)+1;}
    }
  }
  const edition=displayName(competitionResult.data?.display_name||tournament?.name||competitionResult.data?.name)||'the competition';
  const context=buildContext({match,standings:standingsResult.data||[],tournamentMatches:playedResult.data||[],seasonGoals,edition});
  const story=buildMatchNews({match,tournament:tournament||{},competition:competitionResult.data||{},events:events||[],nextFixtures:nextResult.data||[],context,matchSlug:slugResult.data?.slug||null,lineupCount:lineupResult.count||0,editionName:edition});
  if(!story.cover_image)throw new Refusal('Upload a competition logo before publishing match news');
  const home=displayName(match.home_team_name)||'Home team',away=displayName(match.away_team_name)||'Away team';
  // Finals, derbies and title deciders are held as drafts for an editor the first time they are generated.
  // A story that is already live keeps its status; a held draft stays held until an editor publishes it.
  const held=!!story.review_flag&&(!existing||String(existing.status||'').toLowerCase()==='draft');
  const status=existing?.status||(held?'Draft':'Published');
  const readable=[slug(competitionResult.data?.slug||edition).slice(0,40),slug(home),'vs',slug(away),dateSlug(match.match_date)].filter(Boolean).join('-').replace(/-+/g,'-');
  const row={...story,id:`auto-match-report-${matchId}`,slug:existing?.slug||await uniqueSlug(readable,matchId),status,review_flag:held?story.review_flag:null,priority:existing?.priority&&existing.priority!=='normal'?existing.priority:story.priority,category:'Match Report',newsroom_section:'Match Reports',tournament_id:match.tournament_id,competition_id:match.competition_id,match_id:matchId,cover_image_alt:`${edition} logo`,author:'SKOR Africa Newsroom',author_name:'SKOR Africa Newsroom',author_slug:existing?.author_slug||'skor-africa-newsroom',tags:[edition,home,away,'Match Report'],published_at:existing?.published_at||(held?null:new Date().toISOString()),updated_at:new Date().toISOString(),source_name:`auto-match-report:${matchId}`};
  const {data:report,error:writeError}=await db.from('blog_posts').upsert(row,{onConflict:'id'}).select('id,slug,title').single(); if(writeError)throw writeError;
  await db.from('match_completion_reviews').update({report_generated:true,updated_at:new Date().toISOString()}).eq('match_id',matchId);
  return report;
}

Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 try{
  const token=String(req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');
  const {data:{user}}=await db.auth.getUser(token); if(!user)return json({success:false,error:'Sign in required'},401);
  const body=await req.json();
  const caller=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_ANON_KEY')||'',{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false}});
  if(body.rebuild_all){
   // Newsroom editors refresh existing generated reports in small batches.
   const {data:role,error:roleError}=await caller.rpc('newsroom_my_role');
   if(roleError)return json({success:false,error:'Could not verify newsroom access'},503);
   if(!['editor','publisher'].includes(String(role?.role||'')))return json({success:false,error:'Newsroom editor access required'},403);
   const offset=Math.max(0,Number(body.offset)||0),limit=Math.min(10,Math.max(1,Number(body.limit)||8));
   const {data:list,error:listError,count}=await db.from('blog_posts').select('id',{count:'exact'}).like('source_name','auto-match-report:%').order('published_at',{ascending:true}).range(offset,offset+limit-1);
   if(listError)throw listError;
   const results=[];
   for(const r of list||[]){const matchId=String(r.id).replace(/^auto-match-report-/,'');try{const rep=await generate(matchId,{rebuild:true});results.push({match_id:matchId,ok:true,slug:rep.slug});}catch(e){results.push({match_id:matchId,ok:false,error:e instanceof Error?e.message:String(e)});}}
   return json({success:true,data:{total:count||0,next_offset:offset+(list||[]).length,done:offset+(list||[]).length>=(count||0),results}});
  }
  const matchId=String(body.match_id||'');
  const {data:access,error:accessError}=await caller.rpc('shared_match_access_v1',{p_match_id:matchId});
  if(accessError)return json({success:false,error:'Could not verify match permissions'},503);
  if(access?.can_edit!==true)return json({success:false,error:'Organizer access required'},403);
  const report=await generate(matchId);
  return json({success:true,data:report});
 }catch(error){if(error instanceof Refusal)return json({success:false,error:error.message},error.status);return json({success:false,error:error instanceof Error?error.message:'Report publishing failed'},500)}
});
