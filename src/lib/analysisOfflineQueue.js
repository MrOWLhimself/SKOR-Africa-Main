const DB_NAME='skor-analysis-offline';
const DB_VERSION=1;
const STORE='mutations';
const META='meta';

function openDb(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,DB_VERSION);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains(STORE)){
        const s=db.createObjectStore(STORE,{keyPath:'local_event_id'});
        s.createIndex('user_match_status',['user_id','match_id','sync_status']);
        s.createIndex('user_match',['user_id','match_id']);
        s.createIndex('queue_created_at','queue_created_at');
      }
      if(!db.objectStoreNames.contains(META)) db.createObjectStore(META,{keyPath:'key'});
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
function txDone(tx){return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('IndexedDB transaction aborted'));});}
export async function persistMutation(row){const db=await openDb();const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(row);await txDone(tx);return row;}
export async function getMutation(id){const db=await openDb();return await new Promise((resolve,reject)=>{const r=db.transaction(STORE).objectStore(STORE).get(id);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);});}
export async function listMutations(userId,matchId){const db=await openDb();return await new Promise((resolve,reject)=>{const idx=db.transaction(STORE).objectStore(STORE).index('user_match');const r=idx.getAll(IDBKeyRange.only([userId,matchId]));r.onsuccess=()=>resolve((r.result||[]).sort((a,b)=>a.queue_created_at.localeCompare(b.queue_created_at)));r.onerror=()=>reject(r.error);});}
export async function updateMutation(id,patch){const row=await getMutation(id);if(!row)return null;return persistMutation({...row,...patch});}
export async function removeMutation(id){const db=await openDb();const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(id);await txDone(tx);}
export async function getQueueCounts(userId,matchId){const rows=await listMutations(userId,matchId);return rows.reduce((a,r)=>{a.total++;a[r.sync_status]=(a[r.sync_status]||0)+1;return a;},{total:0,PENDING:0,SYNCING:0,SYNCED:0,FAILED_RETRYABLE:0,FAILED_VALIDATION:0,CONFLICT:0,CANCELLED:0});}
export async function setMeta(key,value){const db=await openDb();const tx=db.transaction(META,'readwrite');tx.objectStore(META).put({key,value});await txDone(tx);}
export async function getMeta(key){const db=await openDb();return await new Promise((resolve,reject)=>{const r=db.transaction(META).objectStore(META).get(key);r.onsuccess=()=>resolve(r.result?.value??null);r.onerror=()=>reject(r.error);});}
export async function cleanupSynced(userId,matchId,olderThanMs=6*60*60*1000){const rows=await listMutations(userId,matchId);const cutoff=Date.now()-olderThanMs;for(const r of rows){if(r.sync_status==='SYNCED'&&new Date(r.synced_at||r.queue_created_at).getTime()<cutoff)await removeMutation(r.local_event_id);}}
export function createQueuedEvent({userId,matchId,teamId,playerId,eventCode,outcome=null,qualifiers=[],relatedPlayerId=null,officialMatchEventId=null,minute,second,period,x=null,y=null,endX=null,endY=null,receiverPlayerId=null,source='ANALYST_LIVE',metadata={}}){
 const id=crypto.randomUUID(),now=new Date().toISOString();
 return {payload_version:2,mutation_type:'CREATE_ANALYSIS_EVENT',local_event_id:id,idempotency_key:id,user_id:userId,match_id:matchId,team_id:teamId,player_id:playerId,event_type:eventCode,event_category:null,outcome,qualifiers,period,minute,second,related_player_id:relatedPlayerId,official_match_event_id:officialMatchEventId,x_coordinate:x,y_coordinate:y,end_x_coordinate:endX,end_y_coordinate:endY,receiver_player_id:receiverPlayerId,source,analyst_id:userId,original_created_at:now,queue_created_at:now,sync_status:'PENDING',sync_attempts:0,last_attempt_at:null,last_error:null,server_event_id:null,metadata:{...metadata,end_x_coordinate:endX,end_y_coordinate:endY,receiver_player_id:receiverPlayerId}};
}
