import React, { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Palette } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { DEFAULT_TAGLINES, DESIGNS, KIND_LABELS, PALETTES, defaultDesign } from "@/lib/cardTemplates";

const field = "mt-1 w-full rounded-lg border border-border bg-background px-2 py-2 text-sm";

/**
 * Card designs for one competition: default design per card type (used by the automatic full-time cards and as the
 * starting choice in Card Studio), colours and taglines. SKOR admins can switch the designs on for a competition.
 */
export default function CardDesignSettings({ tournamentId, tpl }) {
  const qc = useQueryClient();
  const [s, setS] = useState(null), [busy, setBusy] = useState("");
  useEffect(() => {
    if (!tpl) return;
    const t = tpl.templates || {};
    setS({ palette: t.palette || "skor", defaults: Object.fromEntries(Object.keys(DESIGNS).map((k) => [k, defaultDesign(k, t)])),
      taglines: Object.fromEntries(Object.keys(DESIGNS).map((k) => [k, t.taglines?.[k] ?? ""])) });
  }, [tpl]);
  if (!tpl) return null;
  const refresh = () => qc.invalidateQueries({ queryKey: ["card-templates", tournamentId] });
  const toggle = async (on) => {
    setBusy("toggle");
    try { const { error } = await supabase.rpc("skor_card_templates_enable", { p_tournament_id: tournamentId, p_on: on }); if (error) throw error; toast.success(on ? "Card designs switched on for this competition" : "Card designs switched off"); refresh(); }
    catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  if (!tpl.enabled) {
    return tpl.is_admin ? (
      <section className="rounded-2xl border border-border bg-card p-4"><p className="font-bold">Card designs</p><p className="mt-1 text-sm text-muted-foreground">New full-time, half-time, match day and results designs are not switched on for this competition.</p>
        <button type="button" disabled={!!busy} onClick={() => toggle(true)} className="mt-3 rounded-xl bg-primary px-4 py-2 text-sm font-black text-black">Switch on</button></section>
    ) : null;
  }
  if (!s) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  const save = async () => {
    setBusy("save");
    try { const { error } = await supabase.rpc("skor_card_templates_save", { p_tournament_id: tournamentId, p_templates: s }); if (error) throw error; toast.success("Card designs saved"); refresh(); }
    catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  const can = tpl.can_manage;
  return (
    <section className="space-y-4 rounded-2xl border border-primary/30 bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="flex items-center gap-2 font-bold"><Palette className="h-4 w-4 text-primary" />Card designs</p>
          <p className="mt-1 max-w-2xl text-xs text-muted-foreground">The default design for each card type. Automatic full-time cards use these, and Card Studio starts with them. Anyone making a card can still switch design, colours and tagline.</p></div>
        {tpl.is_admin && tpl.switched_on && <button type="button" disabled={!!busy} onClick={() => toggle(false)} className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted-foreground">Switch off for this competition</button>}
      </div>
      <div>
        <p className="text-xs font-bold">Colours</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">{PALETTES.map(([k, l]) => <button key={k} type="button" disabled={!can} onClick={() => setS({ ...s, palette: k })} className={`rounded-full border px-3 py-1.5 text-xs font-bold ${s.palette === k ? "border-primary bg-primary text-black" : "border-border text-muted-foreground"}`}>{l}</button>)}</div>
        <p className="mt-1 text-[11px] text-muted-foreground">Competition colour: <span className="inline-block h-3 w-3 translate-y-0.5 rounded-full" style={{ background: tpl.accent }} /> {tpl.accent}. Change it in the competition settings.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.keys(DESIGNS).map((k) => (
          <div key={k} className="rounded-xl border border-border p-3">
            <p className="text-sm font-black">{KIND_LABELS[k]}</p>
            <label className="mt-2 block text-xs font-bold">Default design<select disabled={!can} value={s.defaults[k]} onChange={(e) => setS({ ...s, defaults: { ...s.defaults, [k]: e.target.value } })} className={field}>{DESIGNS[k].map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select></label>
            {DEFAULT_TAGLINES[k] !== "" && <label className="mt-2 block text-xs font-bold">Tagline<input disabled={!can} maxLength={80} value={s.taglines[k]} onChange={(e) => setS({ ...s, taglines: { ...s.taglines, [k]: e.target.value } })} placeholder={DEFAULT_TAGLINES[k]} className={field} /></label>}
          </div>
        ))}
      </div>
      {can && <button type="button" onClick={save} disabled={busy === "save"} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-black text-black">{busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}Save card designs</button>}
    </section>
  );
}
