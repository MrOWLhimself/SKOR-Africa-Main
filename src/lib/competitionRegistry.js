import { withRequestDeadline } from '@/lib/requestDeadline';
import { selectCompetitionSeason, readWorkspaceRows } from "@/lib/competitionWorkspace";
import { supabase } from '@/lib/supabase';
import { getPublicSportsRow, getPublicSportsRows } from '@/lib/publicSportsCatalog';
import { getPublicTournamentBundle } from '@/lib/publicTournamentBundle';
import { createOfflineError, isNetworkDisconnectError, isOffline, isOnline, subscribeNetworkState } from '@/lib/networkState';
const CACHE_PREFIX='skor:competition-registry:v74.6.94:';
const inflightCompetitionRequests=new Map();
const offlineFailureUntil=new Map();

function cacheKey(slug){return `${CACHE_PREFIX}${slug}`;}
export function readCompetitionCache(slug){
 try {
  const raw=localStorage.getItem(cacheKey(slug));
  if(!raw)return null;
  const parsed=JSON.parse(raw);
  return parsed?.data?{...parsed.data,__offline_cache:true,__cached_at:parsed.cached_at||null}:null;
 } catch(error){console.warn('[SKOR offline] failed to read competition cache',error);return null;}
}
function writeCompetitionCache(slug,data){
 try {localStorage.setItem(cacheKey(slug),JSON.stringify({cached_at:new Date().toISOString(),data}));}
 catch(error){console.warn('[SKOR offline] failed to persist competition cache',error);}
}
async function callPublic(action,payload={}){
 if(isOffline())throw createOfflineError(`competition directory ${action}`);
 const {data,error}=await supabase.functions.invoke('competition-directory-public-v33',{body:{action,...payload}});
 if(error)throw error;if(data?.success===false)throw new Error(data.error||'Competition request failed');return data?.data
}
async function callAdmin(action,payload={}){const {data,error}=await supabase.functions.invoke('competition-registry-admin-v33',{body:{action,...payload}});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Competition admin request failed');return data?.data}
async function callTournamentPublic(tournamentId){return getPublicTournamentBundle(tournamentId)}
function attachTournamentProjection(record,tournament,canonical){
 const teams=canonical.teams||[],matches=canonical.matches||[];
 return {...record,current_tournament_id:tournament.id,
  current_tournament:{...tournament,team_count:teams.length,match_count:matches.length},
  competition_matches:matches,competition_fixtures:canonical.fixtures||[],competition_results:canonical.results||[],
  competition_teams:teams,competition_standings:canonical.standings||[],competition_players:canonical.players||[],
  competition_groups:canonical.groups||[],competition_group_teams:canonical.group_members||[],
  current_stage:canonical.current_stage||null,all_stages:canonical.all_stages||[],
  stage_history:canonical.stage_history||[],competition_lifecycle:canonical.lifecycle||null,
  __canonical_tournament_public:true};
}
async function withCurrentTournament(record, preferredTournamentId=null){
 if(!record)return record;
 if(isOffline())return record;
 if(record.source_type==='tournament'&&record.source_id){
  const canonical=await callTournamentPublic(record.source_id);
  return attachTournamentProjection(record,canonical.tournament||{id:record.source_id},canonical);
 }
 const competitionId=record.source_type==='competition'?record.source_id:(record.source?.id||record.id);
 if(!competitionId)return record;
 const[competitionResult,tournamentResult,seasonsResult,historyResult,hallResult]=await Promise.all([
  getPublicSportsRow('competitions',{id:competitionId}).then(data=>({data,error:null})).catch(error=>({data:null,error})),
  getPublicSportsRows('tournaments',{competition_id:competitionId},5000).then(data=>({data,error:null})).catch(error=>({data:[],error})),
  readWorkspaceRows(()=>supabase.from('seasons').select('id,name,status,start_date,end_date,champion_team_name,top_scorer_name,top_scorer_goals,tournament_id,year,tournament_type,registration_fee,max_teams').eq('competition_id',competitionId).order('id')).then(data=>({data,error:null})),
  supabase.from('historical_seasons').select('id,season_year,season_label,was_held,not_held_reason,champion_team,runner_up_team,third_place_team,top_scorer_name,top_scorer_goals,top_scorer_team,best_player_name,best_player_team,best_goalkeeper_name,best_goalkeeper_team,fair_play_award,num_teams,matches_played,total_goals,venue_name,venue_city,venue_state,season_notes,tournament_id,year,season_name,status').eq('competition_id',competitionId).order('season_year',{ascending:false}).limit(100),
  supabase.from('competition_hall_of_fames').select('id,season_id,record_type,value,notes,player_name,season_year,season_name,club_name,tournament_id,team_name,title,is_all_time,verified').eq('competition_id',competitionId).order('season_year',{ascending:false}).limit(250),
 ]);
 const enriched={...record,...(competitionResult.data||{}),source_id:competitionId,seasons:seasonsResult.data||[],historical_seasons:historyResult.data||[],hall_of_fame:hallResult.data||[]};
 const data=tournamentResult.data||[];
 if(tournamentResult.error||!data.length)return enriched;
 const today=new Date().toISOString().slice(0,10);
 const activeStatus=t=>['active','live','ongoing','in progress','open','registration open','upcoming'].includes(String(t.status||'').trim().toLowerCase());
 const live=data.find(t=>['active','live','ongoing','in progress'].includes(String(t.status||'').trim().toLowerCase()));
 const inDate=data.find(t=>t.start_date&&t.end_date&&t.start_date<=today&&t.end_date>=today);
 const upcoming=data.filter(t=>t.end_date>=today&&activeStatus(t)).sort((a,b)=>String(a.start_date||'').localeCompare(String(b.start_date||'')))[0];
 const preferredSeason=preferredTournamentId?(seasonsResult.data||[]).find(s=>String(s.id)===String(preferredTournamentId)):null;
 const preferred=preferredTournamentId?(data.find(t=>String(t.id)===String(preferredTournamentId))||data.find(t=>String(t.id)===String(preferredSeason?.tournament_id||''))):null;
 const activeSeason=(seasonsResult.data||[]).find(s=>['active','live','ongoing','in progress'].includes(String(s.status||'').trim().toLowerCase())&&data.some(t=>String(t.id)===String(s.tournament_id)));
 const seasonTournament=activeSeason&&data.find(t=>String(t.id)===String(activeSeason.tournament_id));
 const configuredSeason=selectCompetitionSeason(enriched,seasonsResult.data||[]);
 const configuredTournament=data.find(t=>String(t.id)===String(configuredSeason?.tournament_id));
 const current=preferred||configuredTournament||seasonTournament||live||inDate||upcoming||data[0];
 const canonical=await callTournamentPublic(current.id);
 const [seasonsNews,seasonsMedia,gamesNews]=await Promise.all([
  supabase.from('blog_posts').select('id,title,slug,excerpt,cover_image_url,cover_image,category,published_at,created_at,tournament_id,competition_id').eq('status','Published').or(`competition_id.eq.${competitionId},tournament_id.eq.${current.id}`).order('published_at',{ascending:false}).limit(60),
  supabase.from('media_assets').select('id,url,external_url,thumbnail_url,media_type,caption,created_at,tournament_id,competition_id').or(`competition_id.eq.${competitionId},tournament_id.eq.${current.id}`).order('created_at',{ascending:false}).limit(120),
  supabase.rpc('competition_games_news_v1',{p_competition:String(competitionId)})
 ]);
 if(gamesNews.error)console.warn('[Competition news] Games stories could not be loaded',gamesNews.error.code);
 const news=[...new Map([...(seasonsNews.data||[]),...(gamesNews.data||[])].map(story=>[story.id,story])).values()].sort((a,b)=>String(b.published_at||b.created_at||'').localeCompare(String(a.published_at||a.created_at||'')));
 return attachTournamentProjection({...enriched,competition_news:news,competition_media:seasonsMedia.data||[]},current,canonical);
}
export const listCompetitionRegistry=()=>callPublic('list');
export const searchCompetitionRegistry=(q)=>callPublic('search',{q});
export async function getCompetitionRegistry(slug, preferredTournamentId=null){
 const normalizedSlug=String(slug||'').trim();
 if(!normalizedSlug)throw new Error('Competition slug is required');
 const cached=preferredTournamentId?null:readCompetitionCache(normalizedSlug);
 if(isOffline()){
  if(cached)return cached;
  throw createOfflineError(`competition ${normalizedSlug}`);
 }
 const requestKey=preferredTournamentId?`${normalizedSlug}:${preferredTournamentId}`:normalizedSlug;
 const failureUntil=offlineFailureUntil.get(normalizedSlug)||0;
 if(Date.now()<failureUntil&&cached)return cached;
 if(inflightCompetitionRequests.has(requestKey))return inflightCompetitionRequests.get(requestKey);

 const request=withRequestDeadline((async()=>{
   let result;
   try{result=await withCurrentTournament(await callPublic('detail',{slug:normalizedSlug}),preferredTournamentId)}
   catch(primaryError){
    if(isOffline()||isNetworkDisconnectError(primaryError)){
     offlineFailureUntil.set(normalizedSlug,Date.now()+15000);
     if(cached)return cached;
     throw createOfflineError(`competition ${normalizedSlug}`);
    }
    const columns='id,name,slug,sport,description,logo_url,banner_url,accent_color,is_public,status,total_seasons,total_teams,total_matches,total_goals,founded_year,location_city,location_state,seo_title,seo_description,share_image_url,organizer_name,country_code,currency_code,timezone,locale,admin_region_1,admin_region_2,supported_languages';
    if(!isOnline()){if(cached)return cached;throw createOfflineError(`competition ${normalizedSlug}`)}
    const data=await getPublicSportsRow('competitions',{slug:normalizedSlug}); const error=null;
    if(error){
     if(isNetworkDisconnectError(error)){offlineFailureUntil.set(normalizedSlug,Date.now()+15000);if(cached)return cached;}
     throw error;
    }
    if(!data)throw primaryError;
    result=await withCurrentTournament({
     ...data,competition_type:'competition',sport_mode:'single_sport',hero_image_url:data.banner_url||data.share_image_url||'',primary_color:data.accent_color||'#BFFE00',secondary_color:'#080d0a',city:data.location_city||data.admin_region_2||data.location_state||'',country:data.country_code||'',data_status:Number(data.total_matches||0)>0?'connected':'configured',template:{module_defaults:{fixtures:true,results:true,standings:true,teams:true,players:true,news:true,media:true}},module_config:{fixtures:true,results:true,standings:true,teams:true,players:true,news:true,media:true},
    },preferredTournamentId);
   }
   if(!result)throw new Error('Competition not available');
   if(!preferredTournamentId)writeCompetitionCache(normalizedSlug,result);
   offlineFailureUntil.delete(normalizedSlug);
   return result;
 })(),25000).finally(()=>inflightCompetitionRequests.delete(requestKey));
 inflightCompetitionRequests.set(requestKey,request);
 return request;
}

// Reconnect deliberately: invalidate only the short network-failure cooldown. The next
// mounted competition request refreshes once instead of every component retrying.
subscribeNetworkState(({online})=>{if(online)offlineFailureUntil.clear()});

export const competitionRegistryOverview=()=>callAdmin('overview');
export const saveCompetitionRegistry=(payload)=>callAdmin('save',payload);
export const publishCompetitionRegistry=(id,status='active')=>callAdmin('publish',{id,status});

export async function getPublicCompetitionSyncStatus(tournamentId){const {data,error}=await supabase.rpc('get_public_competition_sync_status',{p_tournament_id:tournamentId});if(error)throw error;return data||null}

export async function getPublicNpflSeasonArchive(tournamentId){const {data,error}=await supabase.rpc('get_public_npfl_season_archive',{p_tournament_id:tournamentId});if(error)throw error;return data||null}

export async function getPublicNpflDataIntegrity(tournamentId='npfl-2026-27'){const {data,error}=await supabase.rpc('get_public_npfl_data_integrity',{p_tournament_id:tournamentId});if(error)throw error;return data||null}
