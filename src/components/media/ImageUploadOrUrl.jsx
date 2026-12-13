import { MediaLibraryPicker } from './MediaLibrary';
import React,{useId,useState}from'react';
import{Image as ImageIcon,Link2,Upload,Loader2,X}from'lucide-react';
import{skor}from'@/api/skorClient';

export default function ImageUploadOrUrl({label='Image',value='',onChange,help='',className='',preview=true,required=false,accept='image/*'}){
  const id=useId();
  const[libraryOpen,setLibraryOpen]=useState(false);
  const[busy,setBusy]=useState(false);
  const[error,setError]=useState('');
  const upload=async(file)=>{
    if(!file)return;
    if(!file.type?.startsWith('image/')){setError('Please choose an image file.');return;}
    setBusy(true);setError('');
    try{const res=await skor.integrations.Core.UploadFile({file});onChange?.(res.file_url||res.url||'');}
    catch(e){setError(e?.message||'Image upload failed.');}
    finally{setBusy(false);}
  };
  return <div className={`space-y-2 ${className}`}>
    <div className="flex items-center justify-between gap-3"><label htmlFor={`${id}-url`} className="text-xs text-muted-foreground">{label}{required?' *':''}</label>{value&&<button type="button" onClick={()=>onChange?.('')} className="text-[11px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1"><X className="w-3 h-3"/>Clear</button>}</div>
    <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
      <div className="relative"><Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground"/><input id={`${id}-url`} required={required} type="url" value={value||''} onChange={e=>{setError('');onChange?.(e.target.value)}} placeholder="Paste image URL" className="w-full rounded-xl border border-border bg-background py-3 pl-10 pr-3 text-sm text-foreground outline-none focus:border-primary/60"/></div>
      <label htmlFor={`${id}-file`} className="cursor-pointer rounded-xl border border-primary/35 bg-primary/10 px-4 py-3 text-sm font-bold text-primary hover:bg-primary/15 inline-flex items-center justify-center gap-2 whitespace-nowrap">{busy?<Loader2 className="w-4 h-4 animate-spin"/>:<Upload className="w-4 h-4"/>}{busy?'Uploading...':'Upload image'}<input id={`${id}-file`} type="file" accept={accept} className="hidden" disabled={busy} onChange={e=>upload(e.target.files?.[0])}/></label>
    </div>
    <button type="button" className="text-sm text-primary underline underline-offset-4" onClick={()=>setLibraryOpen(true)}>Choose from media library</button>
    <MediaLibraryPicker open={libraryOpen} onClose={()=>setLibraryOpen(false)} onSelect={item=>onChange?.(item.url)}/>
    {help&&<p className="text-[11px] text-muted-foreground">{help}</p>}
    {error&&<p className="text-xs text-destructive">{error}</p>}
    {preview&&value&&<div className="relative overflow-hidden rounded-xl border border-border/60 bg-black/20 min-h-24 grid place-items-center"><img src={value} alt={`${label} preview`} className="max-h-40 w-full object-contain" onError={e=>{e.currentTarget.style.display='none';e.currentTarget.nextElementSibling?.classList.remove('hidden')}}/><div className="hidden p-5 text-xs text-muted-foreground text-center"><ImageIcon className="w-5 h-5 mx-auto mb-2"/>Preview unavailable. The saved URL can still be used.</div></div>}
  </div>
}
