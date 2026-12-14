import React, { useEffect, useState } from "react";
import { Camera, Loader2, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fetchPlayerContacts } from "@/lib/playerContacts";
import { POSITIONS, diffFields, editClubPlayer, editCompetitionEntry, uploadPlayerPhoto } from "@/lib/playerEdits";

const input = "mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";

/**
 * Edit a player registration.
 * mode "club": club squad entry (name, position, shirt, WhatsApp, email, photo, status) with optional copy to competitions.
 * mode "competition": one competition entry; when `locked` the change goes to the organiser for approval.
 */
// Leaving players keep status "released"; the dialog offers the reason directly and the server maps it.
const clubStatusValue = (p) => {
  const s = String(p.status || "active").toLowerCase();
  return s === "released" ? (p.departure_reason || "released") : s;
};
const PAST_REASONS = [["graduated", "Graduated (finished school)"], ["transferred", "Transferred to another club"], ["left", "Left the club"], ["retired", "Retired"]];

export default function PlayerEditDialog({ mode = "club", player, clubId, locked = false, onClose, onSaved }) {
  const club = mode === "club";
  const [start, setStart] = useState(() => ({
    display_name: player.display_name || "",
    position: player.position || "",
    jersey_number: player.jersey_number ?? "",
    player_phone: player.player_phone || "",
    ...(club ? { player_email: player.player_email || "", status: clubStatusValue(player) } : {}),
  }));
  const [f, setF] = useState(start);
  // Contacts are private: load them through the club-only function (the player list itself no longer carries them).
  useEffect(() => {
    let live = true;
    fetchPlayerContacts(club ? "team_players" : "tournament_players", [player.id]).then((m) => {
      const c = m.get(String(player.id));
      if (!live || !c || c.access !== "full") return;
      const known = { player_phone: c.phone || "", ...(club ? { player_email: c.email || "" } : {}) };
      setStart((s) => ({ ...s, ...known }));
      setF((x) => ({ ...x, player_phone: x.player_phone || known.player_phone, ...(club ? { player_email: x.player_email || known.player_email } : {}) }));
    });
    return () => { live = false; };
  }, [player.id, club]);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(player.photo_url || null);
  const [sync, setSync] = useState(true);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const keys = club ? ["display_name", "position", "jersey_number", "player_phone", "player_email", "status"] : ["display_name", "position", "jersey_number", "player_phone"];

  const pick = (fl) => {
    if (!fl) return;
    if (!/^image\//.test(fl.type)) { toast.error("Choose a photo (JPG or PNG)"); return; }
    setFile(fl); setPreview(URL.createObjectURL(fl));
  };

  const save = async (e) => {
    e.preventDefault();
    const changes = diffFields(start, f, keys);
    // Blank phone/email on records that never had them are not changes.
    if (!start.player_phone && !f.player_phone) delete changes.player_phone;
    if (club && !start.player_email && !f.player_email) delete changes.player_email;
    setBusy(true);
    try {
      if (file) changes.photo_url = await uploadPlayerPhoto(file);
      if (!Object.keys(changes).length) { toast.info("Nothing changed"); onClose?.(); return; }
      if (club) {
        const r = await editClubPlayer(clubId, player.id, changes, sync);
        const bits = [];
        if (r?.competitions_updated) bits.push(`${r.competitions_updated} competition ${r.competitions_updated === 1 ? "entry" : "entries"} updated`);
        if (r?.competitions_requested) bits.push(`${r.competitions_requested} sent to organisers for approval`);
        if (r?.competitions_skipped) bits.push(`${r.competitions_skipped} not changed (check the competition squad)`);
        toast.success(`${f.display_name.trim() || "Player"} updated${bits.length ? ` · ${bits.join(" · ")}` : ""}`);
      } else {
        const r = await editCompetitionEntry(player.id, changes, reason || null);
        if (r?.requested) toast.success("Change sent to the organiser for approval");
        else if (r?.unchanged) toast.info("Nothing changed");
        else toast.success("Player entry updated");
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      toast.error(err.message || "Could not save the changes");
    } finally { setBusy(false); }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={`Edit ${player.display_name}`} className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={() => !busy && onClose?.()}>
      <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-border bg-card p-5 sm:rounded-3xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black">{club ? "Edit squad player" : locked ? "Request a change" : "Edit competition entry"}</h2>
            <p className="text-xs text-muted-foreground">{club ? "Updates the club squad. Contact details stay private to the club and organisers." : locked ? "This squad is approved, so the organiser must approve the change before it shows." : "Changes apply straight away while the squad is open."}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-secondary"><X className="h-4 w-4" /></button>
        </div>
        <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
          <label className="mx-auto grid h-36 w-28 cursor-pointer place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-border text-center text-[11px] text-muted-foreground">
            {preview ? <img src={preview} alt="Player" className="h-full w-full object-cover" /> : <span className="flex flex-col items-center gap-1 px-2"><UserRound className="h-8 w-8" />Add photo</span>}
            <span className="sr-only">Change photo</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold sm:col-span-2">Full name<input className={input} value={f.display_name} onChange={(e) => set("display_name", e.target.value)} required minLength={2} /></label>
            <label className="text-xs font-bold">Position<select className={input} value={f.position} onChange={(e) => set("position", e.target.value)}><option value="">Not set</option>{[...new Set([...POSITIONS, f.position].filter(Boolean))].map((p) => <option key={p}>{p}</option>)}</select></label>
            <label className="text-xs font-bold">Shirt number<input type="number" min={club ? 0 : 1} max={club ? 99 : 999} className={input} value={f.jersey_number} onChange={(e) => set("jersey_number", e.target.value)} /></label>
            <label className="text-xs font-bold">WhatsApp<input type="tel" className={input} value={f.player_phone} onChange={(e) => set("player_phone", e.target.value)} placeholder="080..." /></label>
            {club && <label className="text-xs font-bold">Email<input type="email" className={input} value={f.player_email} onChange={(e) => set("player_email", e.target.value)} placeholder="player@example.com" /></label>}
            {club && <label className="text-xs font-bold">Status<select className={input} value={f.status} onChange={(e) => set("status", e.target.value)}><option value="active">Active</option><option value="injured">Injured</option>{start.status === "released" && <option value="released">Past player (no reason given)</option>}<optgroup label="Past player (stays on the club page)">{PAST_REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</optgroup></select><span className="mt-1 block text-[11px] font-normal text-muted-foreground">Past players leave the squad but stay listed on the club page with their record.</span></label>}
            <p className="flex items-center gap-1 text-[11px] text-muted-foreground sm:col-span-2"><Camera className="h-3 w-3" /> Tap the photo to replace it.</p>
          </div>
        </div>
        {club && <label className="mt-4 flex items-start gap-2 rounded-xl border border-border p-3 text-sm"><input type="checkbox" className="mt-1" checked={sync} onChange={(e) => setSync(e.target.checked)} /><span><span className="font-bold">Also update this player in competition squads</span><span className="block text-xs text-muted-foreground">Open squads change straight away; approved squads send the change to the organiser.</span></span></label>}
        {!club && locked && <label className="mt-4 block text-xs font-bold">Reason for the organiser (optional)<input className={input} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="e.g. Name was misspelled at registration" /></label>}
        <div className="mt-5 flex gap-2">
          <Button type="submit" disabled={busy || f.display_name.trim().length < 2} className="flex-1">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : !club && locked ? "Send for approval" : "Save changes"}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </div>
  );
}
