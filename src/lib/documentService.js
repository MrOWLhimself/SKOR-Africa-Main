import {buildMatchStartListPdf} from '@/lib/squadDocuments';
import {recordedAnalysisRows} from '@/lib/recordedMatchAnalysis';
import { supabase } from '@/lib/supabase';
import { matchdayLineupService } from '@/lib/matchdayLineupService';
import { buildOfficialMatchSheetPdf, buildTabularDocumentPdf, buildMembershipCardsPdf, buildScoreSheetPdf, buildOperationalMatchDocumentPdf, buildSportMatchDocumentPdf, pdfToBlob, savePdf } from '@/lib/documentPdf';

const slug=v=>String(v||'document').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const stable=value=>{if(Array.isArray(value))return value.map(stable);if(value&&typeof value==='object')return Object.keys(value).sort().reduce((o,k)=>(o[k]=stable(value[k]),o),{});return value;};
async function sha256(value){const data=new TextEncoder().encode(JSON.stringify(stable(value)));const digest=await crypto.subtle.digest('SHA-256',data);return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');}
async function sha256Blob(blob){const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');}
async function one(table,query){let q=supabase.from(table).select(query.select||'*');for(const [k,v] of Object.entries(query.eq||{}))q=q.eq(k,v);const {data,error}=await q.maybeSingle();if(error)throw error;return data;}
async function many(table,select='*',eq={}){let q=supabase.from(table).select(select);for(const [k,v] of Object.entries(eq))q=q.eq(k,v);const {data,error}=await q;if(error)throw error;return data||[];}

export async function loadOfficialMatchSheetSource(matchId){
  const match=await one('matches',{eq:{id:matchId}});if(!match)throw new Error('Match not found');
  const [tournament,lineup,sponsors,assignments,events,season,teams,analysisRecords]=await Promise.all([
    one('tournaments',{eq:{id:match.tournament_id}}),
    matchdayLineupService.getOfficialLockedLineup(matchId),
    supabase.rpc('get_public_tournament_sponsors',{p_tournament_id:match.tournament_id}).then(({data,error})=>{if(error)throw error;return data||[];}),
    many('match_assignments','role,user_email,user_id,status,notes,official_display_name',{match_id:matchId}),
    many('match_events','id,minute,event_second,period,team_id,player_id,player_name,related_player_id,related_player_name,event_type,event_outcome,metadata,status',{match_id:matchId}),
    match.season_id?one('seasons',{eq:{id:match.season_id}}):Promise.resolve(null),
    many('teams','id,club_id,name',{tournament_id:match.tournament_id}),
    supabase.rpc('recorded_match_analysis_v156',{p_match_id:matchId}).then(({data,error})=>{if(error)throw error;return data||[];}),
  ]);
  const clubIds=teams.filter(t=>[match.home_team_id,match.away_team_id].includes(t.id)).map(t=>t.club_id).filter(Boolean);
  // Team officials: the match-day list the team entered on its lineup; if a team entered none, its club staff.
  const lineupOfficials=await supabase.rpc('skor_lineup_officials',{p_match:String(matchId)}).then(({data,error})=>error?{}:(data||{}),()=>({}));
  const kits=await supabase.rpc('skor_lineup_kits',{p_match:String(matchId)}).then(({data,error})=>error?{}:(data||{}),()=>({}));
  let staff=[];if(clubIds.length){const [a,b]=await Promise.all([supabase.from('club_staff').select('club_id,full_name,role,status').in('club_id',clubIds),supabase.from('club_staff_members').select('club_id,full_name,role,status').in('club_id',clubIds)]);staff=[...(a.error?[]:a.data||[]),...(b.error?[]:b.data||[])];}
  const teamOfficials=[match.home_team_id,match.away_team_id].flatMap(teamId=>{
    const listed=(lineupOfficials[teamId]||[]).map(o=>({team_id:teamId,full_name:o.full_name,role:o.role,status:'active'}));
    if(listed.length)return listed;
    const clubId=teams.find(t=>t.id===teamId)?.club_id;
    return clubId?staff.filter(s=>s.club_id===clubId).map(s=>({team_id:teamId,full_name:s.full_name,role:s.role,status:s.status})):[];
  });
  const engine=['football','soccer'].includes(String(match.sport||tournament?.sport||'football').toLowerCase())?null:await one('sport_engine_events',{eq:{match_id:matchId}});
  const units=engine?(await many('sport_engine_event_units','unit_type,unit_number,home_score,away_score',{event_id:engine.id})).sort((a,b)=>a.unit_number-b.unit_number):[];
  const teamNames=new Map([[match.home_team_id,match.home_team_name],[match.away_team_id,match.away_team_name]]);
  const [refereeReport,verification]=await Promise.all([one('referee_match_reports',{eq:{match_id:matchId}}).catch(()=>null),one('match_verifications',{eq:{match_id:matchId}}).catch(()=>null)]);
  return {refereeReport,verification,analysis:recordedAnalysisRows(analysisRecords),match,tournament,lineup,engine,units,sponsors:sponsors.filter(s=>s.is_active!==false),matchOfficials:assignments.filter(a=>!['declined','revoked'].includes(String(a.status).toLowerCase())).map(a=>({...a,full_name:a.official_display_name||a.notes||null})),events:events.map(e=>({...e,team_name:teamNames.get(e.team_id)||''})),season,teamOfficials,kits,matchMeta:{pitch_condition:'',weather:'',notes:'',referee_comments:''}};
}

async function register({documentType,tournamentId,matchId=null,path,source,metadata={}}){const sourceHash=await sha256(source);const {data,error}=await supabase.rpc('register_official_document',{p_document_type:documentType,p_tournament_id:tournamentId,p_match_id:matchId,p_storage_path:path,p_source_hash:sourceHash,p_source_snapshot:source,p_metadata:metadata});if(error)throw error;return data;}
async function upload(path,blob){const {error}=await supabase.storage.from('official-documents').upload(path,blob,{contentType:'application/pdf',upsert:false,cacheControl:'3600'});if(error)throw error;}
async function finalizeUpload(registry,blob){const fileChecksum=await sha256Blob(blob);const {data,error}=await supabase.rpc('finalize_official_document_upload',{p_document_id:registry.id,p_file_checksum_sha256:fileChecksum,p_file_size:blob.size});if(error)throw error;return data||registry;}

export async function generateOfficialMatchSheet(matchId){const source=await loadOfficialMatchSheetSource(matchId);const key=crypto.randomUUID();const path=`${source.match.tournament_id}/${matchId}/official-match-sheet/${key}.pdf`;const registry=await register({documentType:'OFFICIAL_MATCH_SHEET',tournamentId:source.match.tournament_id,matchId,path,source,metadata:{home_team:source.match.home_team_name,away_team:source.match.away_team_name}});const pdf=['football','soccer'].includes(String(source.match.sport||source.tournament?.sport||'football').toLowerCase())?await buildOfficialMatchSheetPdf(source,registry):await buildSportMatchDocumentPdf({type:'OFFICIAL_MATCH_SHEET',payload:source,registry});const blob=pdfToBlob(pdf);await upload(path,blob);const finalized=await finalizeUpload(registry,blob);return {registry:finalized,pdf,source,filename:`${slug(source.tournament?.name)}-${slug(source.match.home_team_name)}-vs-${slug(source.match.away_team_name)}-match-sheet-v${registry.version}.pdf`};}

export async function generateTournamentDocument({documentType,tournament,title,rows,columns,subtitle}){const key=crypto.randomUUID();const folder=documentType.toLowerCase().replaceAll('_','-');const path=`${tournament.id}/tournament/${folder}/${key}.pdf`;const source={tournament_id:tournament.id,document_type:documentType,rows};const registry=await register({documentType,tournamentId:tournament.id,path,source,metadata:{title,row_count:rows.length}});let pdf;if(documentType==='MEMBERSHIP_CARD')pdf=await buildMembershipCardsPdf({tournament,players:rows,registry});else if(documentType==='SCORE_SHEET')pdf=await buildScoreSheetPdf({tournament,matches:rows,registry});else pdf=await buildTabularDocumentPdf({title,tournament,rows,columns,registry,subtitle});const blob=pdfToBlob(pdf);await upload(path,blob);const finalized=await finalizeUpload(registry,blob);return {registry:finalized,pdf,filename:`${slug(tournament.name)}-${folder}-v${registry.version}.pdf`};}



export async function loadMatchStartListSource(matchId){
  const access=await getMatchDocumentAccess(matchId);
  if(!access?.can_generate)throw new Error('You do not have permission to export this match lineup.');
  const source=await loadOfficialMatchSheetSource(matchId);
  const [players,legacy,submissions]=await Promise.all([
    many('match_lineup_players','*',{match_id:matchId}),
    many('match_lineups','*',{match_id:matchId}),
    many('match_lineup_submissions','id,team_id,status,updated_at',{match_id:matchId}),
  ]);
  const teams=[source.match.home_team_id,source.match.away_team_id].map(teamId=>{
    const approved=(source.lineup?.teams||[]).find(t=>t.team_id===teamId);
    if(approved)return approved;
    const submission=submissions.filter(s=>s.team_id===teamId).sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)))[0];
    const selected=players.filter(p=>p.team_id===teamId&&(!submission||String(p.lineup_id)===String(submission.id)));
    const canonicalNames=new Set(selected.map(p=>String(p.display_name||'').trim().toLowerCase()));
    const extra=submission?[]:legacy.filter(p=>p.team_id===teamId&&p.player_name&&!canonicalNames.has(String(p.player_name).trim().toLowerCase())).map(p=>({...p,display_name:p.player_name,is_starting:p.is_starter===true,is_substitute:p.is_starter===false}));
    return {team_id:teamId,status:submission?.status||(selected.length||extra.length?'UNVERIFIED':'NOT_SUBMITTED'),players:[...selected,...extra]};
  });
  return {...source,lineup:{...source.lineup,teams}};
}

export async function exportMatchStartList(matchId){
  const source=await loadMatchStartListSource(matchId);
  return {source,pdf:await buildMatchStartListPdf(source),filename:`${slug(source.tournament?.name)}-${slug(source.match.home_team_name)}-vs-${slug(source.match.away_team_name)}-start-list.pdf`};
}

export async function generateOperationalMatchDocument(matchId,documentType){
  const source=await loadOfficialMatchSheetSource(matchId);
  if(documentType==='ADVANCED_MATCH_ANALYSIS_REPORT'&&!source.match.waug_event_id&&['football','soccer'].includes(String(source.match.sport||source.tournament?.sport||'football').toLowerCase())){const {data,error}=await supabase.rpc('football_detail_report_v163',{p_match_id:matchId});if(error)throw error;source.detailReport=data;}
  const key=crypto.randomUUID();
  const folder=documentType.toLowerCase().replaceAll('_','-');
  const path=`${source.match.tournament_id}/${matchId}/${folder}/${key}.pdf`;
  const registry=await register({documentType,tournamentId:source.match.tournament_id,matchId,path,source,metadata:{document_status:'PROVISIONAL',operational:true}});
  const pdf=await buildOperationalMatchDocumentPdf({type:documentType,payload:source,registry});
  const blob=pdfToBlob(pdf);
  await upload(path,blob);
  const finalized=await finalizeUpload(registry,blob);
  return {registry:finalized,pdf,source,filename:`${slug(source.tournament?.name)}-${slug(source.match.home_team_name)}-vs-${slug(source.match.away_team_name)}-${folder}-v${registry.version}.pdf`};
}

export async function listMatchDocumentSubmissions(matchId){
  const {data,error}=await supabase.from('match_document_submissions').select('*').eq('match_id',matchId).order('submitted_at',{ascending:false});
  if(error)throw error;return data||[];
}

export async function uploadCompletedMatchDocument({match,documentType,file}){
  if(!match?.id||!match?.tournament_id||!file)throw new Error('Match and file are required');
  const safeName=String(file.name||'completed-document').replace(/[^a-zA-Z0-9._-]+/g,'-');
  const path=`${match.tournament_id}/${match.id}/completed-copies/${documentType.toLowerCase().replaceAll('_','-')}/${crypto.randomUUID()}-${safeName}`;
  const {error:uploadError}=await supabase.storage.from('official-documents').upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false,cacheControl:'3600'});
  if(uploadError)throw uploadError;
  const {data,error}=await supabase.from('match_document_submissions').insert({
    competition_id:match.competition_id||null,season_id:match.season_id||null,tournament_id:match.tournament_id,match_id:match.id,document_type:documentType,storage_path:path,original_filename:file.name||safeName,mime_type:file.type||null,file_size:file.size||null
  }).select('*').single();
  if(error)throw error;return data;
}

export async function getMatchDocumentAccess(matchId){const {data,error}=await supabase.rpc('get_match_document_access',{p_match_id:matchId});if(error)throw error;return data||{authenticated:false,can_view:false,can_generate:false};}
export async function listOfficialDocuments({tournamentId,matchId=null,documentType=null}){const {data,error}=await supabase.rpc('list_official_documents',{p_tournament_id:tournamentId,p_match_id:matchId,p_document_type:documentType});if(error)throw error;return data||[];}
export async function signedDocumentUrl(path,expiresIn=900){const {data,error}=await supabase.storage.from('official-documents').createSignedUrl(path,expiresIn);if(error)throw error;return data.signedUrl;}
export async function verifyOfficialDocument(code){const {data,error}=await supabase.rpc('verify_official_document',{p_code:code});if(error)throw error;return data;}
export { savePdf };

export async function loadVerifiedMatchDocumentSource(matchId){
  const match=await one('matches',{eq:{id:matchId}});if(!match)throw new Error('Match not found');
  const [tournament,verification,lineup,events,assignments,incidents,teamStats,playerStats,ratings,reports]=await Promise.all([
    one('tournaments',{eq:{id:match.tournament_id}}),one('match_verifications',{eq:{match_id:matchId}}),matchdayLineupService.getOfficialLockedLineup(matchId),many('match_events','*',{match_id:matchId}),many('match_assignments','*',{match_id:matchId}),many('match_official_incidents','*',{match_id:matchId}),many('match_team_statistics_v2','*',{match_id:matchId}),many('player_match_records','*',{match_id:matchId}),many('player_match_ratings','*',{match_id:matchId}),many('referee_match_reports','*',{match_id:matchId})]);
  if(!verification||!['VERIFIED','PUBLISHED'].includes(verification.verification_status))throw new Error('Match must be verified before final documents can be generated');
  const names=new Map([[match.home_team_id,match.home_team_name],[match.away_team_id,match.away_team_name]]);const ratingMap=new Map(ratings.map(r=>[r.tournament_player_id,r.final_rating]));
  const canonicalPlayerStats=playerStats.some(p=>p.evidence_source==='phase8_derived')?playerStats.filter(p=>p.evidence_source==='phase8_derived'):Array.from(new Map(playerStats.slice().sort((a,b)=>new Date(b.last_calculated_at||b.updated_at||0)-new Date(a.last_calculated_at||a.updated_at||0)).map(p=>[`${p.match_id}:${p.tournament_player_id||p.profile_id||p.player_name}`,p])).values());
  const teamStatMap=new Map(teamStats.map(row=>[row.team_id,row]));
  const orderedTeamStats=[teamStatMap.get(match.home_team_id),teamStatMap.get(match.away_team_id)].filter(Boolean);
  for(const row of teamStats){if(!orderedTeamStats.some(item=>item.team_id===row.team_id))orderedTeamStats.push(row);}
  return{match,tournament,verification,lineup,events:events.map(e=>({...e,team_name:names.get(e.team_id)||e.team_id})),assignments,incidents,teamStats:orderedTeamStats,playerStats:canonicalPlayerStats.map(p=>({...p,rating:ratingMap.get(p.tournament_player_id)})),refereeReport:reports[0]||null,signoffs:await many('match_verification_signoffs','*',{match_id:matchId})};
}

export async function generateVerifiedMatchDocument(matchId,documentType){
  const {buildVerifiedMatchDocumentPdf}=await import('@/lib/documentPdf');const source=await loadVerifiedMatchDocumentSource(matchId);const key=crypto.randomUUID();const folder=documentType.toLowerCase().replaceAll('_','-');const path=`${source.match.tournament_id}/${matchId}/${folder}/${key}.pdf`;const registry=await register({documentType,tournamentId:source.match.tournament_id,matchId,path,source,metadata:{verification_revision:source.verification.current_revision,verification_status:source.verification.verification_status}});const pdf=await buildVerifiedMatchDocumentPdf({type:documentType,payload:source,registry});const blob=pdfToBlob(pdf);await upload(path,blob);const finalized=await finalizeUpload(registry,blob);return{registry:finalized,pdf,source,filename:`${slug(source.tournament?.name)}-${slug(source.match.home_team_name)}-vs-${slug(source.match.away_team_name)}-${folder}-r${source.verification.current_revision}-v${registry.version}.pdf`};
}
