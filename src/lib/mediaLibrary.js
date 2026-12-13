import { supabase } from '@/lib/supabase';
import { compressImage, isCompressibleImage } from '@/lib/imageCompress';

async function rpc(name, params) {
 const {data,error}=await supabase.rpc(name,params);
 if(error) throw error;
 return data;
}
export const mediaUrl = (item) => supabase.storage.from(item.bucket).getPublicUrl(item.path).data.publicUrl;
export async function listLibrary({search='',bucket='',month='',tournament='',offset=0,limit=48}={}) {
 const r=await rpc('media_library_list',{p_search:search,p_bucket:bucket,p_month:month,p_tournament:tournament,p_offset:offset,p_limit:limit});
 return {...r,items:(r.items||[]).map(x=>({...x,url:mediaUrl(x)}))};
}
export const saveMediaDetails=(item,metadata)=>rpc('media_library_save',{p_object_id:item.id,p_metadata:metadata});
export const attachLibraryPhoto=(item,scope,{caption=item.caption||'',credit=item.credit||''}={})=>rpc('media_library_attach',{p_object_id:item.id,p_scope:{match_id:scope.matchId||null,tournament_id:scope.tournamentId||null,competition_id:scope.competitionId||null,club_id:scope.clubId||null},p_caption:caption,p_credit:credit});

// Hash the original bytes, not the filename. A repeated upload by the same user
// resolves to the same immutable object, including when the previous form was abandoned.
export async function uploadLibraryImage(file) {
 if(!file?.type?.startsWith('image/')) throw new Error('Choose an image. Add videos as links on the competition page.');
 if(file.size>40*1024*1024) throw new Error('Choose an image smaller than 40 MB.');
 const {data,error}=await supabase.auth.getUser();
 if(error||!data?.user) throw new Error('Sign in to upload images.');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))).map(x=>x.toString(16).padStart(2,'0')).join('');
 // A stable extension permits reuse before processing the image again.
 const bucket=isCompressibleImage(file)?'skor-media':'uploads';
 const path=`${data.user.id}/library/${hash}`;
 let item=await rpc('media_library_find',{p_bucket:bucket,p_path:path});
 if(item) return {...item,url:mediaUrl(item),reused:true};
 const full=isCompressibleImage(file)?await compressImage(file,{maxEdge:2000,quality:0.82,maxBytes:950*1024}):{blob:file,type:file.type};
 if(full.blob.size>1024*1024 && bucket==='skor-media') throw new Error('Could not reduce this photo below 1 MB. Export a smaller JPG and retry.');
 const up=await supabase.storage.from(bucket).upload(path,full.blob,{contentType:full.type,cacheControl:'31536000',upsert:false});
 if(up.error && !['409','400'].includes(String(up.error.statusCode))) throw up.error;
 item=await rpc('media_library_find',{p_bucket:bucket,p_path:path});
 if(!item) throw up.error||new Error('Upload was not found. Please retry.');
 // The uploaded object remains discoverable even if saving its label fails.
 let warning='';
 try {await saveMediaDetails(item,{original_name:file.name,original_sha256:hash});}
 catch {warning='Image uploaded, but its filename could not be saved. You can still find it by upload date.';}
 return {...item,url:mediaUrl(item),reused:Boolean(up.error),warning,saved:Math.max(0,file.size-full.blob.size)};
}
export function downloadBlob(blob,name) {
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export async function exportLibraryManifest(filters,onProgress) {
 const items=[]; let total=1;
 while(items.length<total) {
  const page=await listLibrary({...filters,offset:items.length,limit:500});total=page.total;
  if(!page.items.length)break;
  items.push(...page.items);onProgress?.(`${items.length} of ${total} records`);
 }
 downloadBlob(new Blob([JSON.stringify({format:'skor-media-library-v1',exported_at:new Date().toISOString(),filters,items},null,2)],{type:'application/json'}),'skor-media-manifest.json');
}
export async function exportLibraryFiles(items,onProgress) {
 if(!items.length)throw new Error('Select photos to export.');
 if(items.length>100 || items.reduce((n,x)=>n+Number(x.bytes||0),0)>100*1024*1024)throw new Error('Export up to 100 photos or 100 MB per ZIP. Use smaller batches for the rest.');
 const {zipSync,strToU8}=await import('fflate');
 const files={},manifest=[];let total=0;
 for(const [index,item] of items.entries()) {
  onProgress?.(`Downloading ${index+1} of ${items.length}`);
  const r=await fetch(item.url,{credentials:'omit',signal:AbortSignal.timeout(60000)});
  if(!r.ok)throw new Error(`Could not download ${item.filename}. No ZIP was created; retry this batch.`);
  const bytes=new Uint8Array(await r.arrayBuffer());total+=bytes.byteLength;
  if(total>100*1024*1024)throw new Error('This batch exceeds 100 MB. Select fewer photos.');
  const ext=({'image/jpeg':'jpg','image/webp':'webp','image/png':'png','image/gif':'gif','image/svg+xml':'svg'})[item.mime_type]||'img';
  const name=`photos/${item.id}.${ext}`;files[name]=[bytes,{level:0}];manifest.push({...item,export_path:name});
 }
 files['manifest.json']=strToU8(JSON.stringify({format:'skor-media-library-v1',exported_at:new Date().toISOString(),items:manifest},null,2));
 downloadBlob(new Blob([zipSync(files)],{type:'application/zip'}),'skor-media-export.zip');
}
