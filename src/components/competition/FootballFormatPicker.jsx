import React, { useState } from "react";
import { Check, RefreshCw, SlidersHorizontal } from "lucide-react";
import { FOOTBALL_FORMATS, mergeFormat, formatSummary } from "@/lib/footballFormats";

const input = "mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm";
const L = ({ label, children }) => <label className="block text-xs font-bold">{label}{children}</label>;
const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));

/**
 * Football format cards plus a "Customise" panel. value = { code, overrides }.
 * Only overrides that differ from the format default are kept, so the defaults can change later.
 */
export default function FootballFormatPicker({ value, onChange, disabled = false }) {
  const code = value?.code || "11s";
  const overrides = value?.overrides || {};
  const rules = mergeFormat(code, overrides);
  const [open, setOpen] = useState(code === "custom" || Object.keys(overrides).some((k) => k !== "legacy"));

  const pick = (c) => { if (disabled) return; onChange({ code: c, overrides: c === "custom" ? { players_on_field: rules.players_on_field || 6 } : {} }); if (c === "custom") setOpen(true); };
  const set = (k, v) => {
    const base = mergeFormat(code, {});
    const next = { ...overrides, [k]: v };
    if (code !== "custom" && JSON.stringify(base[k]) === JSON.stringify(v)) delete next[k];
    if (v === null || v === undefined || Number.isNaN(v)) delete next[k];
    onChange({ code, overrides: next });
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-3">
        {FOOTBALL_FORMATS.map((f) => {
          const active = f.code === code;
          const r = f.code === "custom" ? null : mergeFormat(f.code, {});
          return (
            <button type="button" key={f.code} disabled={disabled} onClick={() => pick(f.code)} aria-pressed={active}
              className={`min-h-[84px] rounded-2xl border p-3 text-left transition disabled:opacity-60 ${active ? "border-primary bg-primary/[.08]" : "border-border hover:border-primary/40"}`}>
              <span className="flex items-start justify-between gap-2">
                <span className="font-black leading-tight">{f.name}</span>
                {active && <Check size={16} className="shrink-0 text-primary" />}
              </span>
              <span className="mt-1 block text-[11px] leading-4 text-muted-foreground">{r ? formatSummary(r) : "Set your own rules"}</span>
              {f.sub_mode === "rolling" && f.code !== "custom" && <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-black text-primary"><RefreshCw size={10} /> Rolling subs</span>}
            </button>
          );
        })}
      </div>

      <button type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm font-bold disabled:opacity-60">
        <SlidersHorizontal size={15} /> {open ? "Hide format details" : "Customise"}
      </button>

      {open && (
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border p-4 sm:grid-cols-3">
          {code === "custom" && <L label="Players on the pitch"><input type="number" min="3" max="11" className={input} value={rules.players_on_field ?? ""} onChange={(e) => set("players_on_field", num(e.target.value))} disabled={disabled} /></L>}
          <L label="Goalkeeper"><select className={input} value={rules.goalkeeper_mode} onChange={(e) => set("goalkeeper_mode", e.target.value)} disabled={disabled}>
            <option value="required">Required</option><option value="optional">Optional</option><option value="none">No goalkeeper</option></select></L>
          <L label="Squad: at least"><input type="number" min="1" max="40" className={input} value={rules.squad_min ?? ""} onChange={(e) => set("squad_min", num(e.target.value))} disabled={disabled} /></L>
          <L label="Squad: at most"><input type="number" min="1" max={rules.squad_max_cap || 40} className={input} value={rules.squad_max ?? ""} onChange={(e) => set("squad_max", num(e.target.value))} disabled={disabled} /></L>
          <L label="Substitutes shown"><input type="number" min="0" max="30" className={input} value={rules.default_subs ?? ""} onChange={(e) => set("default_subs", num(e.target.value))} disabled={disabled} /></L>
          <L label="Substitutions"><select className={input} value={rules.sub_mode} onChange={(e) => set("sub_mode", e.target.value)} disabled={disabled}>
            <option value="rolling">Rolling (players can come back on)</option><option value="limited">Limited (no coming back)</option></select></L>
          {rules.sub_mode === "limited" && <L label="Most substitutions"><input type="number" min="0" max="30" className={input} value={rules.max_subs ?? ""} placeholder="No limit" onChange={(e) => set("max_subs", num(e.target.value))} disabled={disabled} /></L>}
          <L label="Offside"><select className={input} value={rules.offside ? "yes" : "no"} onChange={(e) => set("offside", e.target.value === "yes")} disabled={disabled}><option value="no">No offside</option><option value="yes">Offside applies</option></select></L>
          <L label="Sin bin (minutes)"><input type="number" min="1" max="20" className={input} value={rules.sin_bin_minutes ?? ""} placeholder="Not used" onChange={(e) => set("sin_bin_minutes", num(e.target.value))} disabled={disabled} /></L>
          <L label="After a red card"><select className={input} value={rules.red_card_replacement || "none"} onChange={(e) => set("red_card_replacement", e.target.value)} disabled={disabled}>
            <option value="none">Team plays short</option><option value="after_minutes:2">Replace after 2 minutes</option><option value="after_goal_conceded">Replace after conceding</option></select></L>
          <L label="Shootout takers"><select className={input} value={rules.penalty_takers || (rules.sub_mode === "rolling" ? "on_pitch" : "squad")} onChange={(e) => set("penalty_takers", e.target.value)} disabled={disabled}>
            <option value="on_pitch">Players on the pitch at the final whistle</option><option value="squad">Anyone in the matchday squad</option></select></L>
          <L label="Shapes (outfield players)"><input className={input} value={(rules.formations || []).join(", ")} placeholder="e.g. 2-1, 1-2" disabled={disabled}
            onChange={(e) => set("formations", e.target.value.split(",").map((s) => s.trim()).filter((s) => /^\d(-\d){0,3}$/.test(s)))} /></L>
        </div>
      )}
    </div>
  );
}
