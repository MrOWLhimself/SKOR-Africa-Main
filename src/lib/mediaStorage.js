import { supabase } from '@/lib/supabase';

export async function mediaStorageAction(action,payload={}){
 const {data,error}=await supabase.functions.invoke('media-storage-control',{body:{action,...payload}});
 if(error) throw error;
 if(data?.success===false) throw new Error(data.error||'Media storage request failed');
 return data?.data??data;
}
export const listMediaProviders=()=>mediaStorageAction('list_providers');
export const saveMediaProvider=(payload)=>mediaStorageAction('save_provider',payload);
export const listMediaCollections=(operation_space_id)=>mediaStorageAction('list_collections',{operation_space_id});
export const saveMediaCollection=(payload)=>mediaStorageAction('save_collection',payload);

async function directStorage(action,payload={}){
 const {data,error}=await supabase.functions.invoke('media-storage-direct-v23',{body:{action,...payload}});
 if(error) throw error;
 if(data?.success===false) throw new Error(data.error||'Direct storage request failed');
 return data?.data;
}
export const saveS3Credentials=(payload)=>directStorage('save_credentials',payload);
export const presignMediaUpload=(payload)=>directStorage('presign_upload',payload);
export const finalizeMediaUpload=(payload)=>directStorage('finalize_upload',payload);
export const presignMediaDownload=(asset_id)=>directStorage('presign_download',{asset_id});

export async function uploadMediaFile({operation_space_id,provider_id,file,caption='',tags=[],visibility='competition',photographer_contributor_id=null,onProgress}){
 const signed=await presignMediaUpload({operation_space_id,provider_id,file_name:file.name,content_type:file.type||'application/octet-stream',file_size:file.size});
 const xhr=new XMLHttpRequest();
 const done=new Promise((resolve,reject)=>{xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress?.(Math.round((e.loaded/e.total)*100))};xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve(xhr):reject(new Error(`Storage upload failed (${xhr.status})`));xhr.onerror=()=>reject(new Error('Storage upload failed'));});
 xhr.open('PUT',signed.upload_url,true);xhr.setRequestHeader('Content-Type',file.type||'application/octet-stream');xhr.send(file);await done;
 return finalizeMediaUpload({operation_space_id,provider_id,object_key:signed.object_key,public_url:signed.public_url,media_type:file.type?.startsWith('video/')?'video':'image',mime_type:file.type,file_size:file.size,caption,tags,visibility,original_filename:file.name,etag:xhr.getResponseHeader('etag'),photographer_contributor_id});
}
