import {publicAccreditation} from '@/lib/waugAccreditation';
/* global console, crypto */
import {supabase} from '@/lib/supabase';
import {reportPlatformError} from '@/lib/observability';
const reported=new Map();
async function rpc(name,args){const {data,error}=await supabase.rpc(name,args);if(error){console.error('[WAUG]',name,{code:error.code,message:error.message});const key=`${name}:${error.code||'request'}`;if(Date.now()-(reported.get(key)||0)>60000){reported.set(key,Date.now());void reportPlatformError(new Error('WAUG request failed'),{source:'waug_operations',function_name:name,code:error.code||'WAUG_REQUEST_FAILED'});}throw error;}return data;}
export const waugService={
 recordbook:(section='records',sport=null,gender=null,search='',offset=0)=>rpc('waug_recordbook_v1',{p_section:section,p_sport:sport,p_gender:gender,p_search:search,p_offset:offset}),
 calendar:()=>rpc('waug_calendar_v1',{}),
 calendarOperations:(sport=null,requirement=null,status=null,notes='',complete=null,reason=null)=>rpc('waug_calendar_operations_v1',{p_sport:sport,p_requirement:requirement,p_status:status,p_notes:notes,p_complete:complete,p_reason:reason}),
 honours:(filters={},offset=0)=>rpc('waug_honours_v1',{p_athlete:filters.athlete||null,p_person:filters.person||null,p_institution:filters.institution||null,p_event:filters.event||null,p_sport:filters.sport||null,p_offset:offset}),
 contextRoute:(type,identity)=>rpc('waug_context_route_v1',{p_context:type,p_identity:identity}),
 leaderboard:(sport,metric='appearances',offset=0)=>rpc('waug_leaderboard_v1',{p_sport:sport,p_metric:metric,p_offset:offset}),
 draw:sport=>rpc('waug_draw_v1',{p_sport:sport}),
 newsroom:(data=null,id=null,offset=0,sport=null)=>rpc('waug_newsroom_v1',{p_data:data,p_id:id,p_offset:offset,p_sport:sport}),
 resultSheets:event=>rpc('waug_result_sheets_v1',{p_event:event}),
 uploadResultSheet:async(event,file)=>{if(file.size>10485760||!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Use a PDF, JPEG, PNG or WebP under 10 MB.');const ext={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type],path=`${event.game_id}/${event.id}/${crypto.randomUUID()}.${ext}`;const {error}=await supabase.storage.from('waug-result-sheets').upload(path,file,{upsert:false,contentType:file.type});if(error)throw error;return rpc('waug_result_sheets_v1',{p_event:event.id,p_path:path,p_filename:file.name});},
 resultSheetUrl:async path=>{const {data,error}=await supabase.storage.from('waug-result-sheets').createSignedUrl(path,300);if(error)throw error;return data.signedUrl;},
 public:async(section='home',filters={},offset=0)=>publicAccreditation(section,await rpc('waug_public_v1',{p_section:section,p_filters:filters,p_offset:offset})),
 matchContext:(id,operations=false)=>rpc('waug_match_context_v1',{p_match:id,p_operations:operations}),
 lineups:(id,operations=false,institution=null,search='',offset=0)=>rpc('waug_lineup_context_v1',{p_match:id,p_operations:operations,p_institution:institution,p_search:search,p_offset:offset}),
 saveLineup:(id,institution,rows,submit=false,revision=0)=>rpc('waug_save_lineup_v1',{p_match:id,p_institution:institution,p_rows:rows,p_submit:submit,p_revision:revision}),
 timeline:(id,operations=false,offset=0)=>rpc('waug_timeline_v1',{p_match:id,p_operations:operations,p_offset:offset}),
 recordEvent:(id,data,revision,mutation,eventId=null,reason=null)=>rpc('waug_record_match_event_v1',{p_match:id,p_data:data,p_revision:revision,p_mutation:mutation,p_id:eventId,p_reason:reason}),
 athleteStatistics:(athlete=null,person=null,sport=null)=>rpc('waug_athlete_statistics_v1',{p_athlete:athlete,p_person:person,p_sport:sport}),
 athleteFixtures:(athlete,offset=0)=>rpc('waug_athlete_fixtures_v1',{p_athlete:athlete,p_offset:offset}),
 competitionOptions:sport=>rpc('waug_competition_options_v1',{p_sport:sport||null}),
 createCompetition:(data,sport=null)=>rpc('waug_create_competition_v1',{p_data:data,p_sport:sport}),
 access:()=>rpc('waug_admin_access_v1',{}),
 records:(entity,sport=null,offset=0)=>rpc('waug_admin_records_v1',{p_entity:entity,p_sport:sport,p_offset:offset}),
 search:async(entity,sport=null,offset=0,search='',id=null,state=null)=>entity==='accounts'?{rows:await rpc('waug_operator_lookup_v1',{p_search:id||search})}:rpc('waug_admin_search_v1',{p_entity:entity,p_sport:sport,p_offset:offset,p_search:search,p_id:id,p_result_state:state}),
 save:(entity,data,id=null)=>rpc('waug_save_record_v1',{p_entity:entity,p_data:data,p_id:id}),
 action:(event,action,payload={},reason=null)=>rpc('waug_result_action_v1',{p_event:event.id,p_action:action,p_payload:payload,p_reason:reason,p_revision:event.result_revision}),
 importPreview:(entity,rows,file)=>rpc('waug_import_preview_v1',{p_entity:entity,p_rows:rows,p_file:file}),
 importCommit:id=>rpc('waug_import_commit_v1',{p_import:id}),
 eventContext:id=>rpc('waug_admin_event_context_v1',{p_event:id}),
 health:sport=>rpc('waug_operations_health_v1',{p_sport:sport||null}),
 snapshot:sport=>rpc('waug_operations_snapshot_v1',{p_sport:sport||null}),
};
