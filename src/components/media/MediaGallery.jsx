import { MediaLibraryPicker } from './MediaLibrary';
import { attachLibraryPhoto } from '@/lib/mediaLibrary';
import React, { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ChevronLeft, ChevronRight, EyeOff, ImagePlus, Link2, Loader2, PlayCircle, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { addVideoLink, canUploadMedia, listMedia, MAX_FILES_PER_BATCH, updateMedia, uploadPhotos, videoEmbed } from "@/lib/skorMedia";
import { formatBytes } from "@/lib/imageCompress";

const field = "min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm";

function Lightbox({ items, index, onClose, onMove }) {
  const it = items[index];
  useEffect(() => {
    const key = (e) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowRight") onMove(1); if (e.key === "ArrowLeft") onMove(-1); };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, [onClose, onMove]);
  if (!it) return null;
  const embed = it.kind === "video" ? videoEmbed(it.url) : null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Media viewer" className="fixed inset-0 z-[9999] flex flex-col bg-black/95 text-white" onClick={onClose}>
      <div className="flex items-center justify-between p-3 text-sm text-white/70"><span>{index + 1} / {items.length}</span><button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full hover:bg-white/10" aria-label="Close"><X className="h-5 w-5" /></button></div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2" onClick={(e) => e.stopPropagation()}>
        {it.kind === "photo" ? <img src={it.url} alt={it.caption || "Photo"} className="max-h-full max-w-full object-contain" />
          : embed ? <iframe title={it.caption || "Video"} src={embed} className="aspect-video w-full max-w-4xl rounded-xl" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowFullScreen />
          : <a href={it.url} target="_blank" rel="noopener noreferrer" className="rounded-2xl bg-white/10 px-5 py-4 font-bold">Watch on {it.video_provider || "the video site"}</a>}
        {items.length > 1 && <>
          <button type="button" onClick={() => onMove(-1)} className="absolute left-2 grid h-11 w-11 place-items-center rounded-full bg-black/50 hover:bg-black/70" aria-label="Previous"><ChevronLeft /></button>
          <button type="button" onClick={() => onMove(1)} className="absolute right-2 grid h-11 w-11 place-items-center rounded-full bg-black/50 hover:bg-black/70" aria-label="Next"><ChevronRight /></button>
        </>}
      </div>
      {(it.caption || it.credit) && <div className="p-4 text-center text-sm" onClick={(e) => e.stopPropagation()}>{it.caption}{it.credit && <span className="text-white/50"> · Photo: {it.credit}</span>}</div>}
    </div>
  );
}

function UploadPanel({ scope, onDone }) {
  const input = useRef(null);
  const [libraryOpen,setLibraryOpen]=useState(false);
  const [caption, setCaption] = useState("");
  const [credit, setCredit] = useState("");
  const [video, setVideo] = useState("");
  const [progress, setProgress] = useState(null);
  const pick = async (files) => {
    const list = [...(files || [])].filter((f) => /^image\//.test(f.type));
    if (!list.length) return;
    if (files.length > MAX_FILES_PER_BATCH) toast.message(`Uploading the first ${MAX_FILES_PER_BATCH} photos. Add the rest in another batch.`);
    setProgress({ done: 0, total: Math.min(list.length, MAX_FILES_PER_BATCH), saved: 0 });
    try {
      const r = await uploadPhotos(scope, list, { caption, credit, onProgress: setProgress });
      toast.success(`${r.added} photo${r.added === 1 ? "" : "s"} added${r.saved > 0 ? ` · ${formatBytes(r.saved)} saved by compression` : ""}`);
      setCaption(""); onDone();
    } catch (e) { toast.error(e.message || "Upload failed"); } finally { setProgress(null); if (input.current) input.current.value = ""; }
  };
  const addVideo = async () => {
    try { await addVideoLink(scope, video.trim()); setVideo(""); toast.success("Video added"); onDone(); } catch (e) { toast.error(e.message || "Could not add the video"); }
  };
  return (
    <div className="mt-3 rounded-2xl border border-dashed border-primary/40 bg-primary/[.04] p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <input className={field} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption (optional)" maxLength={300} />
        <input className={field} value={credit} onChange={(e) => setCredit(e.target.value)} placeholder="Photographer credit (optional)" maxLength={120} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => pick(e.target.files)} />
        <button type="button" disabled={!!progress} onClick={() => input.current?.click()} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60">
          {progress ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}{progress ? `Uploading ${progress.done}/${progress.total}` : "Add photos"}
        </button>
        <span className="text-[11px] text-muted-foreground">Photos are shrunk before upload (max 2000 px, under 1 MB each). Up to {MAX_FILES_PER_BATCH} at a time.</span>
      </div>
      <button type="button" disabled={!!progress} className="text-sm text-primary underline mt-3" onClick={()=>setLibraryOpen(true)}>Choose from media library</button>
      <MediaLibraryPicker open={libraryOpen} onClose={()=>setLibraryOpen(false)} onSelect={async item=>{try{await attachLibraryPhoto(item,scope,{caption:caption||item.caption,credit:credit||item.credit});toast.success('Photo added without another upload');onDone()}catch(e){toast.error(e.message)}}}/>
      {progress && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>}
      <div className="mt-3 flex gap-2">
        <input className={field} value={video} onChange={(e) => setVideo(e.target.value)} placeholder="Video link: YouTube, TikTok, Instagram or Facebook" inputMode="url" />
        <button type="button" disabled={!video.trim()} onClick={addVideo} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-border px-3 text-sm font-bold disabled:opacity-50"><Link2 className="h-4 w-4" />Add</button>
      </div>
    </div>
  );
}

/**
 * Photos and video links for a match, competition edition, competition, club or player.
 * Organisers / club managers see an upload panel; visitors only see the gallery (hidden when empty).
 */
export default function MediaGallery({ matchId, tournamentId, competitionId, clubId, playerId, title = "Media", limit = 60, className = "" }) {
  const scope = { matchId, tournamentId, competitionId, clubId, playerId };
  const key = ["skor-media", matchId || "", tournamentId || "", competitionId || "", clubId || "", playerId || ""];
  const qc = useQueryClient();
  const [visibleLimit,setVisibleLimit]=useState(limit);
  const { data: items = [] } = useQuery({ queryKey: [...key,visibleLimit], queryFn: () => listMedia(scope, visibleLimit), staleTime: 60000 });
  const { data: canUpload = false } = useQuery({ queryKey: [...key, "can"], queryFn: () => canUploadMedia(scope), staleTime: 300000, enabled: !playerId });
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(-1);
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  if (!items.length && !canUpload) return null;
  const act = async (it, action) => {
    if (action === "delete" && !window.confirm("Remove this photo from this gallery? Its file will stay in the media library.")) return;
    try { await updateMedia(it.id, action); toast.success(action === "hide" ? "Hidden from the public" : "Deleted"); refresh(); } catch (e) { toast.error(e.message || "Could not update"); }
  };
  return (
    <section className={`rounded-3xl border border-border bg-card p-4 sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-heading text-xl"><Camera className="h-5 w-5 text-primary" />{title}{items.length > 0 && <span className="text-sm font-normal text-muted-foreground">({items.length})</span>}</h2>
        {canUpload && <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-sm font-bold">{open ? <X className="h-4 w-4" /> : <ImagePlus className="h-4 w-4" />}{open ? "Close" : "Add media"}</button>}
      </div>
      {canUpload && open && <UploadPanel scope={scope} onDone={refresh} />}
      {items.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No photos yet. Add the first ones from the match or the trophy moment.</p> : (
        <div className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
          {items.map((it, i) => (
            <div key={it.id} className="group relative aspect-square overflow-hidden rounded-xl bg-secondary">
              <button type="button" onClick={() => setView(i)} className="block h-full w-full" aria-label={it.caption || (it.kind === "video" ? "Play video" : "Open photo")}>
                {it.kind === "photo" ? <img src={it.thumb_url || it.url} alt={it.caption || ""} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
                  : <span className="grid h-full w-full place-items-center bg-gradient-to-br from-zinc-800 to-black text-white"><PlayCircle className="h-9 w-9" /><span className="absolute bottom-1.5 left-2 text-[10px] font-bold uppercase tracking-wider opacity-80">{it.video_provider}</span></span>}
              </button>
              {canUpload && <div className="absolute right-1 top-1 hidden gap-1 group-hover:flex group-focus-within:flex">
                <button type="button" onClick={() => act(it, "hide")} className="grid h-8 w-8 place-items-center rounded-lg bg-black/60 text-white" aria-label="Hide"><EyeOff className="h-4 w-4" /></button>
                <button type="button" onClick={() => act(it, "delete")} className="grid h-8 w-8 place-items-center rounded-lg bg-black/60 text-red-300" aria-label="Delete"><Trash2 className="h-4 w-4" /></button>
              </div>}
            </div>
          ))}
        </div>
      )}
      {items.length === visibleLimit && <button type="button" className="mt-4 text-sm text-primary underline" onClick={()=>setVisibleLimit(v=>v+60)}>Load more photos</button>}
      {view >= 0 && <Lightbox items={items} index={view} onClose={() => setView(-1)} onMove={(d) => setView((v) => (v + d + items.length) % items.length)} />}
    </section>
  );
}
