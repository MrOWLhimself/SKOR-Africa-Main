import React, { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, CheckCircle2, ImagePlus, Loader2, UserRound, X } from "lucide-react";
import { addMyPlayerPhoto } from "@/lib/matchday";

/**
 * Player cards need a photo. Without one:
 * - the player themself (canUpload) taps the button, adds a photo, then gets the share/download buttons;
 * - anyone else sees a disabled "No photo yet" button.
 * children(photoUrl) renders the real buttons; photoUrl is the new photo once added (null when one already existed).
 */
export default function PhotoGate({ hasPhoto, canUpload, label = "Share card", className = "", children }) {
  const [open, setOpen] = useState(false);
  if (hasPhoto) return children(null);
  if (!canUpload) {
    return <button type="button" disabled title="This player has no photo yet" className={`inline-flex min-h-10 cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-white/10 px-3 text-xs font-bold text-white/40 ${className}`}><UserRound className="h-4 w-4" />No photo yet</button>;
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-black ${className}`}><Camera className="h-4 w-4" />{label}</button>
      {open && <AddPhotoSheet onClose={() => setOpen(false)}>{children}</AddPhotoSheet>}
    </>
  );
}

function AddPhotoSheet({ onClose, children }) {
  const qc = useQueryClient();
  const cam = useRef(null);
  const lib = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(null);
  const pick = (f) => {
    if (!f) return;
    if (!/^image\//.test(f.type)) { toast.error("Choose a photo (JPG or PNG)"); return; }
    if (f.size > 15 * 1024 * 1024) { toast.error("That photo is too large. Choose one under 15 MB."); return; }
    setFile(f); setPreview(URL.createObjectURL(f));
  };
  const save = async () => {
    setBusy(true);
    try {
      const r = await addMyPlayerPhoto(file);
      setSaved(r.photo_url);
      toast.success("Photo added to your player profile");
      ["my-player-passes", "player-page", "pass-scan", "player-profile"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    } catch (e) { toast.error(e.message || "Could not save the photo"); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[10000] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Add your photo">
      <div className="w-full max-w-sm rounded-t-3xl border border-white/10 bg-[#0D1310] p-5 text-left text-white sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">{saved ? "All set" : "One step first"}</p><h2 className="mt-1 text-xl font-black">{saved ? "Your card is ready" : "Add your photo"}</h2></div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full bg-white/[.06]"><X className="h-4 w-4" /></button>
        </div>
        {!saved ? (
          <>
            <p className="mt-2 text-sm text-white/60">Player cards show your face. Use a clear, front-facing photo of you alone, like an ID photo. Officials compare it with you at the gate, and only your organiser can change it later.</p>
            <div className="mt-4 grid place-items-center">
              {preview ? <img src={preview} alt="Your new photo" className="h-48 w-40 rounded-2xl object-cover" /> : <div className="grid h-48 w-40 place-items-center rounded-2xl border-2 border-dashed border-white/15 text-white/30"><UserRound className="h-14 w-14" /></div>}
            </div>
            <input ref={cam} type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
            <input ref={lib} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => cam.current?.click()} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-white/[.08] text-sm font-bold"><Camera className="h-4 w-4" />Take photo</button>
              <button type="button" onClick={() => lib.current?.click()} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-white/[.08] text-sm font-bold"><ImagePlus className="h-4 w-4" />Gallery</button>
            </div>
            <button type="button" disabled={!file || busy} onClick={save} className="mt-2 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-40">{busy ? <><Loader2 className="h-4 w-4 animate-spin" />Saving…</> : "Save photo & continue"}</button>
          </>
        ) : (
          <>
            <div className="mt-3 flex items-center gap-3"><img src={saved} alt="" className="h-16 w-14 rounded-xl object-cover" /><p className="flex items-center gap-1.5 text-sm text-white/70"><CheckCircle2 className="h-4 w-4 text-[#BFFE00]" />Photo saved. Share or download your card.</p></div>
            <div className="mt-4 grid gap-2">{children(saved)}</div>
          </>
        )}
      </div>
    </div>
  );
}
