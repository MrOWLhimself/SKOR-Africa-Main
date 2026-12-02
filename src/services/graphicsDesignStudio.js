import {supabase} from '@/lib/supabase';
import { oneRowPerTeam } from '@/lib/standingsRows';

const TABLES={templates:'graphic_templates',layers:'graphic_template_layers',brands:'graphic_brand_kits',generated:'graphic_generated_assets'};
const BUCKET='graphics-assets';
const missingTable=e=>String(e?.message||'').toLowerCase().includes('does not exist')||String(e?.code||'')==='42P01';

export async function loadPublishedTemplates({competitionId=null,sportKey=null}={}){
 try{
  let q=supabase.from(TABLES.templates).select('*,graphic_template_layers(*)').eq('status','active').in('visibility',['public','competition']);
  if(competitionId) q=q.or(`competition_id.eq.${competitionId},competition_id.is.null`);
  if(sportKey) q=q.or(`sport_key.eq.${sportKey},sport_key.is.null`);
  const{data,error}=await q.order('updated_at',{ascending:false});if(error)throw error;
  return{available:true,data:(data||[]).map(t=>({...t,ratio:t.aspect_ratio||'4:5',accent:t.accent_color||'#BFFE00',layers:(t.graphic_template_layers||[]).sort((a,b)=>(a.layer_order||0)-(b.layer_order||0)).map(l=>({...l,field:l.data_field,fontSize:l.font_size,fontWeight:l.font_weight,align:l.text_align,...(l.style||{})}))}))};
 }catch(e){if(missingTable(e))return{available:false,data:[]};throw e}
}

export async function publishGraphicTemplate(template,{visibility='competition',competitionId=null,ownerUserId=null}={}){
 try{
  const dims={width:template.width||({"4:5":1080,"1:1":1080,"9:16":1080,"16:9":1920}[template.ratio]||1080),height:template.height||({"4:5":1350,"1:1":1080,"9:16":1920,"16:9":1080}[template.ratio]||1350)};
  const payload={id:template.server_id||undefined,owner_user_id:ownerUserId,name:template.name,slug:template.slug||null,category:template.category||'fixture',sport_key:template.sport||null,competition_id:competitionId?String(competitionId):null,aspect_ratio:template.ratio||'4:5',...dims,background_url:template.background_url||null,thumbnail_url:template.thumbnail_url||null,accent_color:template.accent||null,visibility,status:'active',version:Number(template.version||1),metadata:{backgroundFit:template.backgroundFit,backgroundPositionX:template.backgroundPositionX,backgroundPositionY:template.backgroundPositionY,overlay:template.overlay,snapToGrid:template.snapToGrid,safeAreas:template.safeAreas,zoom:template.zoom}};
  const{data,error}=await supabase.from(TABLES.templates).upsert(payload).select().single();if(error)throw error;
  await supabase.from(TABLES.layers).delete().eq('template_id',data.id);
  if(template.layers?.length){const rows=template.layers.map((l,i)=>({template_id:data.id,layer_order:i,layer_type:l.type||'text',data_field:l.field||null,label:l.label||null,x:l.x||0,y:l.y||0,width:l.width||null,height:l.height||null,font_family:l.fontFamily||null,font_size:l.fontSize||null,font_weight:l.fontWeight?String(l.fontWeight):null,color:l.color||null,text_align:l.align||null,opacity:l.opacity??1,visible:l.visible!==false,style:{...l,id:undefined,field:undefined,fontFamily:undefined,fontSize:undefined,fontWeight:undefined,align:undefined}}));const r=await supabase.from(TABLES.layers).insert(rows);if(r.error)throw r.error}
  return{available:true,data};
 }catch(e){if(missingTable(e))return{available:false,data:null};throw e}
}

export async function loadBrandKit(competitionId){
 try{const{data,error}=await supabase.from(TABLES.brands).select('*').eq('competition_id',String(competitionId)).eq('status','active').maybeSingle();if(error)throw error;return{available:true,data:data?{...data,primary:data.primary_color,secondary:data.secondary_color,competition_logo:data.logo_url,sponsor_logo:data.sponsor_assets?.[0]?.url||'',footer:data.footer_config?.text||'SKOR.AFRICA'}:null}}catch(e){if(missingTable(e))return{available:false,data:null};throw e}
}
export async function saveBrandKit(brand,{competitionId,gameId=null,userId=null}={}){
 try{const payload={competition_id:String(competitionId),game_id:gameId||null,name:brand.name||brand.competition_name||'Competition Brand Kit',logo_url:brand.competition_logo||null,primary_color:brand.primary||'#BFFE00',secondary_color:brand.secondary||'#111111',accent_color:brand.accent||brand.primary||'#BFFE00',sponsor_assets:brand.sponsor_logo?[{type:'logo',url:brand.sponsor_logo}]:[],footer_config:{text:brand.footer||'SKOR.AFRICA'},metadata:{font_heading:brand.font_heading||null,font_body:brand.font_body||null},status:'active',created_by:userId||null,updated_at:new Date().toISOString()};const{data,error}=await supabase.from(TABLES.brands).upsert(payload,{onConflict:'competition_id'}).select().single();if(error)throw error;return{available:true,data}}catch(e){if(missingTable(e))return{available:false,data:null};throw e}
}

export async function saveGeneratedGraphic(item){
 try{const{data,error}=await supabase.from(TABLES.generated).insert({template_id:item.template_id||null,competition_id:item.competition_id?String(item.competition_id):null,tournament_id:item.tournament_id?String(item.tournament_id):null,match_id:item.match_id?String(item.match_id):null,player_id:item.player_id?String(item.player_id):null,team_id:item.team_id?String(item.team_id):null,asset_url:item.asset_url||null,format:item.format||'png',aspect_ratio:item.ratio||item.aspect_ratio||null,payload:item.payload||{},generated_by:item.generated_by||null}).select().single();if(error)throw error;return{available:true,data}}catch(e){if(missingTable(e))return{available:false,data:null};throw e}
}
export async function loadGeneratedGraphics({competitionId=null,limit=50}={}){
 try{let q=supabase.from(TABLES.generated).select('*').order('created_at',{ascending:false}).limit(limit);if(competitionId)q=q.eq('competition_id',String(competitionId));const{data,error}=await q;if(error)throw error;return{available:true,data:data||[]}}catch(e){if(missingTable(e))return{available:false,data:[]};throw e}
}

export async function uploadGraphicAsset(file,{competitionId=null,folder='assets'}={}){
 const ext=(file.name.split('.').pop()||'bin').toLowerCase();const key=`${competitionId||'global'}/${folder}/${Date.now()}-${crypto.randomUUID?.()||Math.random().toString(36).slice(2)}.${ext}`;
 const{error}=await supabase.storage.from(BUCKET).upload(key,file,{contentType:file.type||'application/octet-stream',upsert:false,cacheControl:'31536000'});if(error)throw error;
 const{data}=supabase.storage.from(BUCKET).getPublicUrl(key);return{path:key,url:data.publicUrl};
}

export async function getSmartGraphicData({tournament,match,graphicType='fixture',selectedPlayerId=null,selectedTeamId=null}){
 const out={competition_name:tournament?.name||'',competition_logo:tournament?.logo_url||'',headline:'MATCHDAY',match_id:match?.id||null,competition_id:tournament?.competition_id||tournament?.id||null,tournament_id:tournament?.id||null,home_team_id:match?.home_team_id||null,away_team_id:match?.away_team_id||null,team_name:match?.home_team_name||'',team_logo:match?.home_team_logo_url||match?.home_logo_url||'',opponent_name:match?.away_team_name||'',opponent_logo:match?.away_team_logo_url||match?.away_logo_url||'',home_score:String(match?.home_score??0),away_score:String(match?.away_score??0),match_date:match?.match_date||match?.date||'',match_time:match?.match_time||match?.start_time||'',venue:match?.venue_name||match?.venue||'',player_name:'',player_photo:'',stat_primary:'',record_title:'',record_value:'',record_holder:'',standings_text:'',lineup_players:[]};
 if(!match?.id&&graphicType!=='record'&&graphicType!=='standings')return out;
 const mid=match?.id?String(match.id):null;
 const [lineups,events,records,standingRows]=await Promise.all([
  mid?supabase.from('match_lineup_players').select('*').eq('match_id',mid).order('order_index',{ascending:true}):Promise.resolve({data:[]}),
  mid?supabase.from('match_events').select('*').eq('match_id',mid).eq('status','approved').order('minute',{ascending:true}):Promise.resolve({data:[]}),
  graphicType==='record'?supabase.from('sport_records').select('*').eq('status','active').order('set_at',{ascending:false}).limit(25):Promise.resolve({data:[]}),
  graphicType==='standings'&&tournament?.id?supabase.from('standings').select('*').eq('tournament_id',tournament.id).order('rank_position',{ascending:true,nullsFirst:false}).limit(200).then(r=>({...r,data:oneRowPerTeam(r.data||[]).slice(0,20)})):Promise.resolve({data:[]}),
 ]);
 const roster=lineups.data||[];out.lineup_players=roster.filter(x=>x.is_starting||x.is_starter).map(x=>({id:x.player_id||x.tournament_player_id||x.id,name:x.display_name||x.player_name||'Player',jersey:x.jersey_number||'',team_id:x.team_id||null,photo_url:x.photo_url||null,position:x.position||x.description||null}));
 const playerId=selectedPlayerId||out.lineup_players[0]?.id;const row=roster.find(x=>String(x.player_id||x.tournament_player_id||x.id)===String(playerId));if(row){out.player_id=playerId;out.player_name=row.display_name||row.player_name||'PLAYER';out.player_photo=row.photo_url||'';out.team_id=row.team_id||selectedTeamId||null}
 if(playerId){const goalCount=(events.data||[]).filter(e=>String(e.player_id)===String(playerId)&&['goal','penalty_goal','two_point_made','three_point_made','free_throw_made','point','ace'].includes(e.event_type)).length;out.stat_primary=String(goalCount)}
 if(graphicType==='potm'){out.headline='PLAYER OF THE MATCH'}
 if(graphicType==='result'){out.headline='FULL TIME'}
 if(graphicType==='lineup'){out.headline='STARTING XI'}
 if(graphicType==='player_stats'){out.headline='PLAYER STATS'}
 if(graphicType==='top_scorer'){
  out.headline='TOP SCORER';
  if(tournament?.id){const{data:goalEvents}=await supabase.from('match_events').select('player_id,player_name,team_id,event_type').eq('tournament_id',tournament.id).eq('status','approved').in('event_type',['goal','penalty_goal']);const counts={};for(const e of goalEvents||[]){const k=String(e.player_id||e.player_name||'');if(!k)continue;counts[k]=counts[k]||{id:e.player_id,name:e.player_name||'Player',team_id:e.team_id,total:0};counts[k].total++}const top=Object.values(counts).sort((a,b)=>b.total-a.total)[0];if(top){out.player_id=top.id;out.player_name=top.name;out.team_id=top.team_id;out.stat_primary=String(top.total)}}
 }
 if(graphicType==='record'){const r=(records.data||[])[0];if(r){out.record_title=r.title||'RECORD';out.record_value=r.value_text||String(r.value_numeric??'');out.record_holder=r.metadata?.player_name||r.value_text||'';out.player_name=out.record_holder;out.stat_primary=out.record_value;out.headline='NEW RECORD'}}
 if(graphicType==='standings'){out.headline='STANDINGS';out.standings_text=(standingRows.data||[]).map((s,i)=>`${s.rank_position||i+1}. ${s.team_name||s.club_name||s.name||'Team'}  ${s.points??''}`).join('\n')}
 if(graphicType==='champion'&&tournament?.id){out.headline='CHAMPIONS';const{data:finals}=await supabase.from('matches').select('id,home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,stage,status').eq('tournament_id',tournament.id).eq('status','completed').order('match_date',{ascending:false}).limit(10);const f=(finals||[]).find(x=>String(x.stage||'').toLowerCase().includes('final'))||(finals||[])[0];if(f&&Number(f.home_score)!==Number(f.away_score)){const home=Number(f.home_score)>Number(f.away_score);out.team_id=home?f.home_team_id:f.away_team_id;out.team_name=home?f.home_team_name:f.away_team_name;out.team_logo=home?f.home_team_logo_url:f.away_team_logo_url}}
 if(graphicType==='medal'&&tournament?.game_id){out.headline='MEDAL WINNER';const{data:m}=await supabase.from('game_medals').select('*').eq('game_id',tournament.game_id).order('awarded_at',{ascending:false}).limit(1).maybeSingle();if(m){out.player_name=m.athlete_name||m.team_name||out.player_name;out.team_name=m.team_name||out.team_name;out.stat_primary=String(m.medal||'').toUpperCase()}}
 return out;
}
