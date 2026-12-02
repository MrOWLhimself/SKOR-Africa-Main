import {supabase} from '@/lib/supabase';
import {cleanupSynced,getMeta,getQueueCounts,listMutations,persistMutation,setMeta,updateMutation} from '@/lib/analysisOfflineQueue';
const BATCH=30;
const RETRYABLE=/network|fetch|timeout|gateway|temporar|unavailable|connection|socket/i;
const key=(u,m)=>`sync:${u}:${m}`;
export class AnalysisSyncManager{
 constructor({userId,matchId,sessionId,onChange}){this.userId=userId;this.matchId=matchId;this.sessionId=sessionId;this.onChange=onChange||(()=>{});this.running=false;this.health='UNKNOWN';}
 async snapshot(){const counts=await getQueueCounts(this.userId,this.matchId);return {...counts,health:this.health,lastSync:await getMeta(`${key(this.userId,this.matchId)}:last`)};}
 async emit(){this.onChange(await this.snapshot());}
 async enqueue(row){await persistMutation(row);await this.emit();if(navigator.onLine)this.sync().catch(()=>{});return row;}
 async markLocalEdit(id,patch){const row=(await listMutations(this.userId,this.matchId)).find(x=>x.local_event_id===id);if(!row||row.sync_status==='SYNCED')return null;const next={...row,...patch,sync_status:'PENDING',last_error:null};await persistMutation(next);await this.emit();return next;}
 async cancelLocal(id){await updateMutation(id,{sync_status:'CANCELLED',cancelled_at:new Date().toISOString()});await this.emit();}
 async healthCheck(){if(!navigator.onLine){this.health='OFFLINE';await this.emit();return false;}try{const {error}=await supabase.from('matches').select('id').eq('id',this.matchId).limit(1);if(error)throw error;this.health='ONLINE';return true;}catch{this.health='UNREACHABLE';return false;}finally{await this.emit();}}
 async sync(){if(this.running)return;this.running=true;try{
   if(!(await this.healthCheck()))return;
   let rows=(await listMutations(this.userId,this.matchId)).filter(x=>['PENDING','FAILED_RETRYABLE'].includes(x.sync_status));
   while(rows.length){const chunk=rows.slice(0,BATCH);for(const r of chunk)await updateMutation(r.local_event_id,{sync_status:'SYNCING',sync_attempts:(r.sync_attempts||0)+1,last_attempt_at:new Date().toISOString()});await this.emit();
     const batchId=crypto.randomUUID();let data,error;try{({data,error}=await supabase.rpc('phase7_sync_analysis_events',{p_match_id:this.matchId,p_events:chunk,p_session_id:this.sessionId||null,p_batch_id:batchId}));if(error)throw error;}catch(e){const retry=RETRYABLE.test(e.message||'');for(const r of chunk)await updateMutation(r.local_event_id,{sync_status:retry?'FAILED_RETRYABLE':'FAILED_VALIDATION',last_error:e.message});this.health=retry?'UNREACHABLE':'SYNC_ISSUE';await this.emit();if(retry)break;rows=rows.slice(chunk.length);continue;}
     const byId=new Map((data?.results||[]).map(r=>[r.client_event_id,r]));for(const row of chunk){const r=byId.get(row.local_event_id);if(!r){await updateMutation(row.local_event_id,{sync_status:'FAILED_RETRYABLE',last_error:'No per-event acknowledgement'});continue;}if(['SUCCESS','ALREADY_EXISTS'].includes(r.status)){await updateMutation(row.local_event_id,{sync_status:'SYNCED',server_event_id:r.server_event?.id||null,synced_at:new Date().toISOString(),last_error:null,server_event:r.server_event});}else{await updateMutation(row.local_event_id,{sync_status:r.status==='CONFLICT'?'CONFLICT':r.status==='PERMISSION_DENIED'?'FAILED_VALIDATION':'FAILED_VALIDATION',last_error:r.error||r.status});}}
     await setMeta(`${key(this.userId,this.matchId)}:last`,data?.server_sync_at||new Date().toISOString());this.health=(data?.failure_count||0)>0?'SYNC_ISSUE':'ONLINE';await this.emit();rows=(await listMutations(this.userId,this.matchId)).filter(x=>['PENDING','FAILED_RETRYABLE'].includes(x.sync_status));
   }
   await cleanupSynced(this.userId,this.matchId);await this.reconcile();
 }finally{this.running=false;await this.emit();}}
 async reconcile(){if(!navigator.onLine)return null;const since=await getMeta(`${key(this.userId,this.matchId)}:last`);const {data,error}=await supabase.rpc('phase7_reconcile_analysis',{p_match_id:this.matchId,p_since:since||null});if(error)throw error;for(const ev of data?.events||[]){const rows=await listMutations(this.userId,this.matchId);const local=rows.find(r=>r.idempotency_key===ev.idempotency_key||r.local_event_id===ev.client_event_id);if(local)await updateMutation(local.local_event_id,{sync_status:'SYNCED',server_event_id:ev.id,server_event:ev,synced_at:new Date().toISOString(),last_error:null});}await setMeta(`${key(this.userId,this.matchId)}:last`,data?.server_sync_at||new Date().toISOString());await this.emit();return data;}
 async retryAll(){const rows=await listMutations(this.userId,this.matchId);for(const r of rows.filter(x=>['FAILED_RETRYABLE','FAILED_VALIDATION','CONFLICT'].includes(x.sync_status)))await updateMutation(r.local_event_id,{sync_status:'PENDING',last_error:null});return this.sync();}
}
