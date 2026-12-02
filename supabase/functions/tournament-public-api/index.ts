import {publicRegisteredTeams} from "./publicRegisteredTeams.mjs";
import {publicStageProjection} from "./stageVisibility.mjs";
import {createClient} from "https://esm.sh/@supabase/supabase-js@2.107.0";
// Public tournament data. Never returns contact details, pass codes or internal fields.
// The app (POST) reads players and matches itself, so its reply leaves those heavy lists out;
// the public API link (GET ?tournament=) keeps the full shape with public columns only.
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"content-type,apikey,authorization,x-client-info","Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
const json=(b:any,s=200)=>new Response(JSON.stringify(b),{status:s,headers:{...cors,"Content-Type":"application/json","Cache-Control":"public,max-age=20"}});
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const PLAYER_COLS="id,tournament_id,season_id,team_id,profile_id,display_name,jersey_number,position,goals,assists,yellow_cards,red_cards,own_goals,appearances,motm_awards,photo_url,avg_rating,rating_count,clean_sheets,goalkeeper_saves,penalties_scored,penalties_missed,nationality,height_cm,dominant_hand,club_id,team_player_id,competition_id,sport_person_id,status,registration_status,created_at";
const MATCH_PRIVATE=["organizer_email","fan_checkin_key","created_by","final_score_confirmed_by","football_rule_snapshot","organizer_id","commissioner_report"];
const TOURNAMENT_PRIVATE=["created_by","bank_details","payment_provider_keys","whatsapp_preferences"];
const strip=(row:any,keys:string[])=>{const o={...row};for(const k of keys)delete o[k];return o;};
const cache=new Map<string,{at:number,body:any}>();
const TTL=20000;
async function build(id:string,full:boolean){
 const {data:t}=await db.from("tournaments").select("*").eq("id",id).maybeSingle();
 if(!t||t.is_public===false)return null;
 const [{data:stages},{data:matches},{data:teams},{data:groups},{data:members},{data:standings},players]=await Promise.all([
  db.from("competition_stages").select("*").eq("tournament_id",id).order("order_index"),
  db.from("matches").select("*").eq("tournament_id",id).in("publication_status",["LIVE","PUBLISHED","PROVISIONAL"]).order("match_date").order("match_time"),
  db.from("teams").select("id,name,club_id,logo_url,registration_status").eq("tournament_id",id).order("name"),
  db.from("tournament_groups").select("*").eq("tournament_id",id).order("group_order"),
  db.from("group_teams").select("*").eq("tournament_id",id).order("seed_number"),
  db.from("standings").select("*").eq("tournament_id",id).order("points",{ascending:false}),
  full?db.from("tournament_players").select(PLAYER_COLS).eq("tournament_id",id).order("goals",{ascending:false}).then((r:any)=>r.data||[]):Promise.resolve([]),
 ]);
 const visibleTeams=publicRegisteredTeams(teams||[]);
 const cleanMatches=(matches||[]).map((m:any)=>strip(m,MATCH_PRIVATE));
 const projection=publicStageProjection(stages||[],cleanMatches);
 const allStages=projection.stages,allMatches=projection.matches,allStandings=standings||[],allGroups=groups||[],allMembers=members||[];
 const current=projection.current;
 const stageHistory=allStages.map((s:any)=>({stage:s,...(full?{matches:allMatches.filter((m:any)=>m.stage_id===s.id)}:{}),standings:allStandings.filter((x:any)=>x.stage_id===s.id),groups:allGroups.filter((g:any)=>g.stage_id===s.id),group_members:allMembers.filter((x:any)=>!x.stage_id||x.stage_id===s.id)}));
 const completed=['ended','completed','finished','closed'].includes(String(t.status||'').toLowerCase());
 const champion=t.champion_team_id||t.champion_team_name?{team_id:t.champion_team_id||null,team_name:t.champion_team_name||null,runner_up_team_name:t.runner_up_team_name||null,third_place_team_name:t.third_place_team_name||null}:null;
 const done=(m:any)=>['completed','finished','ended','full_time','full time','ft'].includes(String(m.status||'').toLowerCase());
 const body:any={success:true,generated_at:new Date().toISOString(),tournament:{...strip(t,TOURNAMENT_PRIVATE),team_count:visibleTeams.length},
  lifecycle:{status:t.status,completed,champion,has_champion:!!champion,stage_count:allStages.length,current_stage_id:current?.id||null},
  current_stage:current,all_stages:allStages,stage_history:stageHistory,groups:allGroups,group_members:allMembers,teams:visibleTeams,standings:allStandings};
 if(full){
  body.matches=allMatches;body.unassigned_matches=allMatches.filter((m:any)=>!m.stage_id);
  body.fixtures=allMatches.filter((m:any)=>!done(m)&&!['cancelled','canceled'].includes(String(m.status||'').toLowerCase()));
  body.results=allMatches.filter(done);body.current_stage_matches=allMatches.filter((m:any)=>!current?.id||m.stage_id===current.id);
  body.players=players;body.top_scorers=players.filter((p:any)=>Number(p.goals||0)>0).slice(0,25);
 }
 return body;
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 try{
  let id=new URL(req.url).searchParams.get("tournament")||"";
  const full=req.method==="GET";
  if(req.method==="POST"){const b=await req.json().catch(()=>({}));id=String(b.tournament_id||id)}
  if(!id)return json({success:false,error:"tournament is required"},400);
  const key=`${full?"full":"lean"}:${id}`;const hit=cache.get(key);
  if(hit&&Date.now()-hit.at<TTL)return json(hit.body);
  const body=await build(id,full);
  if(!body)return json({success:false,error:"Tournament not found"},404);
  cache.set(key,{at:Date.now(),body});if(cache.size>300)cache.delete(cache.keys().next().value);
  return json(body);
 }catch(e:any){return json({success:false,error:e.message||String(e)},500)}
});
