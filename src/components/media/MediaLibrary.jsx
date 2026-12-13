import React,{useEffect,useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {listLibrary,uploadLibraryImage,saveMediaDetails,exportLibraryFiles,exportLibraryManifest} from '@/lib/mediaLibrary';
import {formatBytes} from '@/lib/imageCompress';
import {toast} from 'sonner';

const date=s=>new Date(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Lagos'});
export default function MediaLibrary({onSelect,tournamentId=''}) {
 const qc=useQueryClient(),input=useRef(null);
 const [search,setSearch]=useState(''),[query,setQuery]=useState(''),[month,setMonth]=useState(''),[bucket,setBucket]=useState(''),[offset,setOffset]=useState(0);
 const [selected,setSelected]=useState({}),[detail,setDetail]=useState(null),[busy,setBusy]=useState('');
 useEffect(()=>{const t=setTimeout(()=>{setQuery(search);setOffset(0)},250);return()=>clearTimeout(t)},[search]);
 const filters={search:query,month,bucket,tournament:tournamentId};
 const {data,isLoading,error}=useQuery({queryKey:['media-library',filters,offset],queryFn:()=>listLibrary({...filters,offset})});
 const refresh=()=>qc.invalidateQueries({queryKey:['media-library']});
 async function upload(files){setBusy('Preparing images');let uploaded=0,reused=0;try{for(const [i,file] of [...files].entries()){setBusy(`Uploading ${i+1} of ${files.length}`);const r=await uploadLibraryImage(file);r.reused?reused++:uploaded++;if(r.warning)toast.message(r.warning);}toast.success(`${uploaded} uploaded, ${reused} existing files reused.`);}catch(e){toast.error(`${e.message} Completed files remain in your library.`);}finally{setBusy('');if(input.current)input.current.value='';refresh();}}
 async function run(action){setBusy('Preparing export');try{await action(setBusy)}catch(e){toast.error(e.message)}finally{setBusy('')}}
 function toggle(item){setSelected(prev=>{const n={...prev};if(n[item.id])delete n[item.id];else n[item.id]=item;return n})}
 return <div className="space-y-5">
  <div className="flex flex-wrap justify-between gap-3"><div><h2 className="text-2xl font-semibold">Media library</h2><p className="text-sm text-muted-foreground mt-1">Reuse uploaded photos in stories and competition galleries.</p></div><div><Button type="button" disabled={!!busy} onClick={()=>input.current?.click()}>Upload photos</Button><input ref={input} className="hidden" type="file" accept="image/*" multiple onChange={e=>upload(e.target.files)}/></div></div>
  <p className="text-xs text-muted-foreground">Photos are optimised for the web. Keep your camera originals separately. Existing files appear automatically; private documents are excluded.</p>
  <div className="flex flex-wrap gap-2">
   <Input aria-label="Search media" className="flex-1 min-w-44" placeholder="Search filename, caption or credit" value={search} onChange={e=>setSearch(e.target.value)}/>
   <input aria-label="Upload month" type="month" className="rounded-md border border-border bg-background px-3 min-h-10" value={month} onChange={e=>{setMonth(e.target.value);setOffset(0)}}/>
   <select aria-label="Storage location" className="rounded-md border border-border bg-background px-3 min-h-10" value={bucket} onChange={e=>{setBucket(e.target.value);setOffset(0)}}><option value="">All locations</option><option value="uploads">General uploads</option><option value="skor-media">Photos and galleries</option><option value="gatig-athlete-photos">GATIG photos</option><option value="graphics-assets">Graphics</option><option value="institution-public">Institutions</option></select>
  </div>
  <div className="flex flex-wrap items-center gap-2 text-sm"><span className="mr-auto text-muted-foreground">{data?`${data.total.toLocaleString()} photos · ${formatBytes(data.bytes)} stored`:''}</span>
   <Button type="button" size="sm" variant="outline" disabled={!!busy||!data?.total} onClick={()=>run(progress=>exportLibraryManifest(filters,progress))}>Export catalogue (JSON)</Button>
   {!onSelect&&<><Button type="button" size="sm" variant="outline" disabled={!!busy||!data?.items.length} onClick={()=>setSelected(prev=>({...prev,...Object.fromEntries(data.items.map(i=>[i.id,i]))}))}>Select this page</Button><Button type="button" size="sm" variant="outline" disabled={!!busy||!Object.keys(selected).length} onClick={()=>run(progress=>exportLibraryFiles(Object.values(selected),progress))}>Download ZIP ({Object.keys(selected).length})</Button>{Object.keys(selected).length>0&&<Button type="button" size="sm" variant="ghost" onClick={()=>setSelected({})}>Clear selection</Button>}</>}
  </div>
  {busy&&<p role="status" className="rounded-xl bg-primary/10 p-3 text-sm">{busy}</p>}
  {error&&<div role="alert" className="text-destructive"><p>{error.message}</p><Button type="button" variant="outline" onClick={refresh}>Retry</Button></div>}
  {isLoading?<p role="status">Loading photos...</p>:!data?.items.length&&!error?<p className="py-12 text-center text-muted-foreground">No photos match these filters.</p>:<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">{data?.items.map(item=><article key={item.id} className="rounded-xl overflow-hidden border border-border bg-card">
   <button type="button" className="block w-full aspect-square bg-secondary" onClick={()=>setDetail({...item})} aria-label={`View ${item.filename}`}><img loading="lazy" src={item.url} alt={item.alt_text||item.filename} className="h-full w-full object-cover"/></button>
   <div className="p-2 space-y-1"><p title={item.filename} className="truncate text-xs font-medium">{item.filename}</p><p className="text-[11px] text-muted-foreground">{date(item.created_at)} · {formatBytes(item.bytes)}</p>{onSelect?<Button type="button" size="sm" variant="outline" className="w-full" disabled={!!busy} onClick={()=>onSelect(item)}>Use photo</Button>:<label className="flex items-center gap-2 text-xs py-1"><input type="checkbox" checked={!!selected[item.id]} onChange={()=>toggle(item)}/>Select for export</label>}</div>
  </article>)}</div>}
  <div className="flex items-center justify-between gap-3"><Button type="button" variant="outline" disabled={!offset||isLoading} onClick={()=>setOffset(Math.max(0,offset-48))}>Previous</Button><span className="text-xs text-muted-foreground">Page {Math.floor(offset/48)+1} of {Math.max(1,Math.ceil((data?.total||0)/48))}</span><Button type="button" variant="outline" disabled={isLoading||offset+48>=(data?.total||0)} onClick={()=>setOffset(offset+48)}>Next</Button></div>
  <Dialog open={!!detail} onOpenChange={open=>!open&&setDetail(null)}><DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto"><DialogTitle>Photo details</DialogTitle><DialogDescription>Changing this description does not rewrite existing articles.</DialogDescription>{detail&&<div className="grid md:grid-cols-2 gap-5"><div><img src={detail.url} alt={detail.alt_text||detail.filename} className="w-full max-h-80 object-contain rounded-lg"/><p className="text-xs text-muted-foreground mt-3">Uploaded {date(detail.created_at)} · {formatBytes(detail.bytes)}<br/>{detail.mime_type}<br/>{detail.galleries?.length||0} gallery placement(s)</p><Button type="button" variant="outline" className="mt-3" onClick={async()=>{try{await navigator.clipboard.writeText(detail.url);toast.success('Photo link copied')}catch{toast.error('Could not copy. Copy the URL from the field below.')}}}>Copy URL</Button><Input readOnly aria-label="Photo URL" className="mt-2" value={detail.url}/></div><div className="space-y-3">{[['filename','Filename'],['alt_text','Alt text'],['caption','Caption'],['credit','Photo credit']].map(([key,label])=><label key={key} className="block text-sm">{label}<Input className="mt-1" disabled={!detail.can_edit} value={detail[key]||''} onChange={e=>setDetail({...detail,[key]:e.target.value})}/></label>)}<div className="flex flex-wrap gap-2">{detail.can_edit&&<Button type="button" disabled={!!busy} onClick={async()=>{setBusy('Saving details');try{await saveMediaDetails(detail,{original_name:detail.filename,alt_text:detail.alt_text,caption:detail.caption,credit:detail.credit});await refresh();toast.success('Details saved')}catch(e){toast.error(e.message)}finally{setBusy('')}}}>Save details</Button>}{onSelect&&<Button type="button" variant="outline" disabled={!!busy} onClick={()=>{onSelect(detail);setDetail(null)}}>Use photo</Button>}</div></div></div>}</DialogContent></Dialog>
 </div>;
}
export function MediaLibraryPicker({open,onClose,onSelect}) {
 return <Dialog open={open} onOpenChange={v=>!v&&onClose()}><DialogContent className="w-[96vw] max-w-6xl max-h-[92vh] overflow-y-auto"><DialogTitle>Choose an existing photo</DialogTitle><DialogDescription>Use the same file without uploading another copy.</DialogDescription><MediaLibrary onSelect={item=>{onSelect(item);onClose()}}/></DialogContent></Dialog>;
}
