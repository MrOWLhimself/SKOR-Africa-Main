import { supabase } from '@/lib/supabase';
async function invoke(fn,body){const {data,error}=await supabase.functions.invoke(fn,{body});if(error)throw error;if(data?.success===false)throw new Error(data.error||'Request failed');return data?.data}
export const clubGrowth={
 overview:(club_id)=>invoke('club-growth-control-v37',{action:'overview',club_id}),
 movement:(club_id,movement)=>invoke('club-growth-control-v37',{action:'add_movement',club_id,movement}),
 trial:(club_id,trial)=>invoke('club-growth-control-v37',{action:'create_trial',club_id,trial}),
 reviewTrial:(club_id,id,status,notes='')=>invoke('club-growth-control-v37',{action:'review_application',club_id,id,status,notes}),
 sponsor:(club_id,sponsor)=>invoke('club-growth-control-v37',{action:'add_sponsor',club_id,sponsor}),
 story:(club_id,story)=>invoke('club-growth-control-v37',{action:'create_story',club_id,story}),
 embed:(club_id,widget)=>invoke('club-growth-control-v37',{action:'save_embed',club_id,widget}),
 providers:(club_id)=>invoke('club-media-upload-v37',{action:'providers',club_id}),
 presign:(club_id,payload)=>invoke('club-media-upload-v37',{action:'presign',club_id,...payload}),
 registerMedia:(club_id,payload)=>invoke('club-media-upload-v37',{action:'register_media',club_id,...payload}),
 registerDocument:(club_id,payload)=>invoke('club-media-upload-v37',{action:'register_document',club_id,...payload}),
 public:(body)=>invoke('club-public-services-v37',body),
};
export async function uploadClubFile(club_id,file,provider_id,mode='media',extra={}){
 const signed=await clubGrowth.presign(club_id,{provider_id,file_name:file.name,content_type:file.type||'application/octet-stream'});
 const put=await fetch(signed.upload_url,{method:'PUT',headers:{'Content-Type':file.type||'application/octet-stream'},body:file});
 if(!put.ok)throw new Error(`Storage upload failed (${put.status})`);
 const payload={provider_id:signed.provider_id,object_key:signed.object_key,public_url:signed.public_url,original_filename:file.name,mime_type:file.type,file_size:file.size,...extra};
 return mode==='document'?clubGrowth.registerDocument(club_id,payload):clubGrowth.registerMedia(club_id,payload);
}
