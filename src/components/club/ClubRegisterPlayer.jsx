import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, Loader2, UserPlus, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addClubPlayer } from "@/lib/clubHub";
import { compressImage } from "@/lib/mediaUtils";
import { skor } from "@/api/skorClient";

const POSITIONS = ["Goalkeeper", "Defender", "Midfielder", "Forward"];
const input = "mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";

/** Club dashboard → Squad: the club registers a player. Name, email, phone (WhatsApp) and photo are required. */
export default function ClubRegisterPlayer({ club }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", email: "", phone: "", position: "Midfielder", jersey: "" });
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const pick = (fl) => {
    if (!fl) return;
    if (!/^image\//.test(fl.type)) { toast.error("Choose a photo (JPG or PNG)"); return; }
    if (fl.size > 15 * 1024 * 1024) { toast.error("Photo must be under 15 MB"); return; }
    setFile(fl); setPreview(URL.createObjectURL(fl));
  };
  const submit = async (e) => {
    e.preventDefault();
    if (!file) { toast.error("A player photo is required"); return; }
    setBusy(true);
    try {
      const small = await compressImage(file, 900, 0.85);
      const { file_url: photo } = await skor.integrations.Core.UploadFile({ file: small });
      await addClubPlayer(club.id, { ...f, photo });
      toast.success(`${f.name.trim()} registered to ${club.name}`);
      setF({ name: "", email: "", phone: "", position: f.position, jersey: "" }); setFile(null); setPreview(null);
      ["club-permanent-player-roster", "manager-panel-squad", "manager-club-players"].forEach((k) => qc.invalidateQueries({ queryKey: [k, club.id] }));
    } catch (err) { toast.error(err.message || "Could not register the player"); } finally { setBusy(false); }
  };
  const ready = file && f.name.trim().length >= 2 && /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(f.email.trim()) && f.phone.replace(/\D/g, "").length >= 10;
  return (
    <section className="rounded-2xl border border-border/50 bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="flex items-center gap-2 text-sm font-black"><UserPlus className="h-4 w-4 text-primary" />Register a player</h2><p className="text-xs text-muted-foreground">Add a player to your club squad yourself. Email, phone number and photo are required.</p></div>
        {!open && <Button size="sm" onClick={() => setOpen(true)}><UserPlus className="mr-1.5 h-4 w-4" />Register player</Button>}
      </div>
      {open && (
        <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-[auto_1fr]">
          <label className="mx-auto grid h-36 w-28 cursor-pointer place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-border text-center text-[11px] text-muted-foreground">
            {preview ? <img src={preview} alt="Player" className="h-full w-full object-cover" /> : <span className="flex flex-col items-center gap-1 px-2"><UserRound className="h-8 w-8" /><span className="inline-flex items-center gap-1 font-bold"><Camera className="h-3.5 w-3.5" />Photo *</span>Clear, front-facing</span>}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold sm:col-span-2">Full name *<input className={input} value={f.name} onChange={(e) => set("name", e.target.value)} required minLength={2} /></label>
            <label className="text-xs font-bold">Email *<input type="email" className={input} value={f.email} onChange={(e) => set("email", e.target.value)} required placeholder="player@example.com" /></label>
            <label className="text-xs font-bold">Phone (WhatsApp) *<input type="tel" className={input} value={f.phone} onChange={(e) => set("phone", e.target.value)} required placeholder="080..." /></label>
            <label className="text-xs font-bold">Position<select className={input} value={f.position} onChange={(e) => set("position", e.target.value)}>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select></label>
            <label className="text-xs font-bold">Shirt number<input type="number" min={0} max={99} className={input} value={f.jersey} onChange={(e) => set("jersey", e.target.value)} /></label>
            <p className="text-[11px] text-muted-foreground sm:col-span-2">Contact details are private to the club and organisers. The photo is used on the player's pass and cards.</p>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busy || !ready}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Register player"}</Button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
