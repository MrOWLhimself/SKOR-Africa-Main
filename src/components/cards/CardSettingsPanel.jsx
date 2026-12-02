import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { AUDIENCES } from "@/lib/shareCardDelivery";

function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={`flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-border p-3 ${disabled ? "opacity-50" : ""}`}>
      <span><b className="text-sm">{label}</b>{hint && <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>}</span>
      <input type="checkbox" className="mt-1 h-5 w-5 accent-[#BFFE00]" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Card settings for one competition: automatic full-time cards, audiences, channels and the card sponsor. */
export default function CardSettingsPanel({ tournamentId, channels }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["card-settings", tournamentId], enabled: !!tournamentId,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_card_settings", { p_tournament_id: tournamentId }); if (error) throw error; return data; } });
  const [s, setS] = useState(null); const [busy, setBusy] = useState("");
  useEffect(() => { if (data?.settings) setS(data.settings); }, [data]);
  if (isLoading || !s) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  const set = (k, v) => setS((x) => ({ ...x, [k]: v }));
  const toggleIn = (k, v, on) => set(k, on ? [...new Set([...(s[k] || []), v])] : (s[k] || []).filter((x) => x !== v));
  const canManage = data?.can_manage;
  const save = async () => {
    setBusy("save");
    try { const { error } = await supabase.rpc("skor_card_settings_save", { p_tournament_id: tournamentId, p_settings: s }); if (error) throw error; toast.success("Card settings saved"); qc.invalidateQueries({ queryKey: ["card-settings", tournamentId] }); qc.invalidateQueries({ queryKey: ["share-pack-extras", tournamentId] }); }
    catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const uploadLogo = async (file) => {
    if (!file) return; if (file.size > 2 * 1024 * 1024) return toast.error("Use a logo under 2 MB.");
    setBusy("logo");
    try {
      const { data: auth } = await supabase.auth.getUser(); const uid = auth?.user?.id; if (!uid) throw new Error("Sign in again.");
      const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `${uid}/card-sponsors/${String(tournamentId).replace(/[^\w-]/g, "")}-${Date.now()}.${ext}`;
      const up = await supabase.storage.from("skor-media").upload(path, file, { contentType: file.type || "image/png", upsert: false });
      if (up.error) throw up.error;
      set("sponsor_logo_url", supabase.storage.from("skor-media").getPublicUrl(path).data.publicUrl);
      toast.success("Logo uploaded. Save to apply it.");
    } catch (e) { toast.error(e.message || "Upload failed"); } finally { setBusy(""); }
  };
  const r = data?.reach || {};
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <div className="space-y-5">
        {!canManage && <p className="rounded-xl border border-amber-400/25 bg-amber-400/5 px-3 py-2 text-xs text-amber-200">Only the organiser can change these settings.</p>}
        <section className="space-y-2 rounded-2xl border border-border bg-card p-4">
          <h2 className="font-heading text-2xl">Automatic cards at full time</h2>
          <p className="text-xs text-muted-foreground">When a match is completed, SKOR makes the cards and sends them a few minutes later (time to confirm player of the match). The cards are made on an organiser's phone or computer that has SKOR open, usually the Match Desk at full time. If no organiser has SKOR open, they go out the next time one does.</p>
          <Toggle label="Send cards automatically at full time" hint="Result card and player of the match card" checked={s.auto_full_time} onChange={(v) => set("auto_full_time", v)} disabled={!canManage} />
          <Toggle label="Player match cards" hint="A card for every scorer and assist maker, sent to that player" checked={s.auto_player_cards} onChange={(v) => set("auto_player_cards", v)} disabled={!canManage || !s.auto_full_time} />
          <Toggle label="Milestone cards" hint="Hat-tricks, and 5th, 10th, 15th… goal of the season" checked={s.auto_milestones} onChange={(v) => set("auto_milestones", v)} disabled={!canManage || !s.auto_full_time} />
          {data?.pending_jobs > 0 && <p className="text-xs text-primary">{data.pending_jobs} match{data.pending_jobs === 1 ? "" : "es"} waiting for cards.</p>}
        </section>
        <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <h2 className="font-heading text-2xl">Who receives automatic cards</h2>
          <div className="grid gap-1.5 sm:grid-cols-2">{AUDIENCES.map(([k, l, hint]) => <label key={k} className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" disabled={!canManage} checked={(s.audiences || []).includes(k)} onChange={(e) => toggleIn("audiences", k, e.target.checked)} /><span><b>{l}</b><span className="block text-muted-foreground">{hint}</span></span></label>)}</div>
          <p className="text-xs text-muted-foreground">Player match and milestone cards always go to the player and their club manager.</p>
          <div className="flex flex-wrap gap-4 text-sm">{[["email", "Email"], ["telegram", "Telegram"], ["whatsapp", "WhatsApp"]].map(([k, l]) => { const off = channels && channels[k] === false; return <label key={k} className={`flex items-center gap-1.5 ${off ? "opacity-50" : ""}`}><input type="checkbox" disabled={!canManage || off} checked={!off && (s.channels || []).includes(k)} onChange={(e) => toggleIn("channels", k, e.target.checked)} />{l}{off ? " (setup needed)" : ""}</label>; })}</div>
        </section>
        <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <h2 className="font-heading text-2xl">Card sponsor</h2>
          <p className="text-xs text-muted-foreground">"Presented by" with the sponsor's logo on every card from this competition: results, fixtures, player of the match, tables, awards and recaps. A space you can sell.</p>
          <label className="block text-xs text-muted-foreground">Sponsor name<input value={s.sponsor_name || ""} disabled={!canManage} onChange={(e) => set("sponsor_name", e.target.value)} placeholder="e.g. Zenith Bank" className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" /></label>
          <label className="block text-xs text-muted-foreground">Sponsor website (optional)<input value={s.sponsor_url || ""} disabled={!canManage} onChange={(e) => set("sponsor_url", e.target.value)} placeholder="https://" className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" /></label>
          <div className="flex flex-wrap items-center gap-3">
            {s.sponsor_logo_url && <img src={s.sponsor_logo_url} alt="Sponsor logo" className="h-12 rounded-lg bg-white object-contain p-1" />}
            <label className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm font-bold ${!canManage ? "pointer-events-none opacity-50" : ""}`}>{busy === "logo" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{s.sponsor_logo_url ? "Change logo" : "Upload logo"}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => uploadLogo(e.target.files?.[0])} /></label>
            {s.sponsor_logo_url && <button type="button" disabled={!canManage} onClick={() => set("sponsor_logo_url", null)} className="text-xs text-muted-foreground underline">Remove logo</button>}
          </div>
        </section>
        <button type="button" onClick={save} disabled={!canManage || busy === "save"} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-6 font-black text-black disabled:opacity-50">{busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}Save settings</button>
      </div>
      <aside className="h-fit space-y-3 rounded-2xl border border-border bg-card p-4">
        <h2 className="font-heading text-2xl">Card reach</h2>
        <p className="text-xs text-muted-foreground">Every card from this competition. Share this with your sponsor.</p>
        <div className="grid grid-cols-2 gap-2">{[["cards", "Cards made"], ["views", "Card page views"], ["shares", "Shares"], ["downloads", "Downloads"], ["sent", "Messages sent"]].map(([k, l]) => <div key={k} className="rounded-xl border border-border p-3"><p className="font-heading text-3xl text-primary">{Number(r[k] || 0).toLocaleString()}</p><p className="text-[11px] uppercase tracking-widest text-muted-foreground">{l}</p></div>)}</div>
      </aside>
    </div>
  );
}
