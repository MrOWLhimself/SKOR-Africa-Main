import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {transform} from 'esbuild';
const source=readFileSync(new URL('../../src/lib/mediaLibrary.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
async function harness({existing=false,metadataError=false,uploadError=null}={}) {
 let item=existing?{id:'id',bucket:'skor-media',path:'existing'}:null;const calls=[];
 const supabase={auth:{getUser:async()=>({data:{user:{id:'user'}}})},rpc:async(name,args)=>{calls.push([name,args]);return name==='media_library_find'?{data:item}:name==='media_library_save'?{error:metadataError?new Error('metadata failed'):null}:{}},storage:{from:bucket=>({getPublicUrl:path=>({data:{publicUrl:`https://storage/${bucket}/${path}`}}),upload:async(path)=>{calls.push(['upload',path]);if(!uploadError)item={id:'id',bucket,path};return {error:uploadError}}})}};
 const c=vm.createContext({supabase,crypto,Uint8Array,Blob,AbortSignal,URL,setTimeout,compressImage:async()=>({blob:new Blob(['small']),type:'image/webp'}),isCompressibleImage:()=>true,zipSync:()=>{},strToU8:()=>{}});
 vm.runInContext((await transform(source+'\nglobalThis.api={uploadLibraryImage,exportLibraryFiles}',{format:'iife'})).code,c);
 const file=new Blob(['photo'],{type:'image/jpeg'});file.name='photo.jpg';
 return {api:c.api,file,calls};
}
test('repeat photo resolves existing file before uploading',async()=>{const h=await harness({existing:true});assert.equal((await h.api.uploadLibraryImage(h.file)).reused,true);assert.equal(h.calls.filter(x=>x[0]==='upload').length,0)});
test('new upload uses content hash and retains original filename',async()=>{const h=await harness();const r=await h.api.uploadLibraryImage(h.file);assert.equal(r.reused,false);assert.match(h.calls.find(x=>x[0]==='upload')[1],/^user\/library\/[a-f0-9]{64}$/);assert.equal(h.calls.find(x=>x[0]==='media_library_save')[1].p_metadata.original_name,'photo.jpg')});
test('metadata failure does not discard an uploaded photo',async()=>{const h=await harness({metadataError:true});assert.match((await h.api.uploadLibraryImage(h.file)).warning,/filename/) });
test('upload rejection is not mistaken for a reused file',async()=>{const h=await harness({uploadError:{statusCode:400,message:'invalid image'}});await assert.rejects(h.api.uploadLibraryImage(h.file))});
test('export refuses oversized batches before fetching',async()=>{const h=await harness();await assert.rejects(h.api.exportLibraryFiles([{bytes:101*1024*1024}]),/100 MB/)});
