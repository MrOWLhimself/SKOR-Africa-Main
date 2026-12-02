import React from "react";
import { SectionHeader, SettingsCard } from "./SettingsSection";

function SettingsSelect({ label, value, onChange, options }) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-border/40 last:border-0">
      <span className="text-sm text-foreground">{label}</span>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="bg-secondary border border-border rounded-lg px-3 py-1.5 text-sm text-foreground focus:outline-none min-w-[120px] text-right"
      >
        {options.map(o => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

export default function SettingsSportSettings({ form, setForm }) {
  const update = (key, val) => setForm(f => ({ ...f, [key]: val }));

  return (
    <div>
      <SectionHeader label="Sport Settings" />
      <SettingsCard>
        <SettingsSelect
          label="Victory Points"
          value={String(form.victory_points)}
          onChange={v => update("victory_points", +v)}
          options={[{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "3", label: "3" }]}
        />
        <SettingsSelect
          label="Draw Points"
          value={String(form.draw_points)}
          onChange={v => update("draw_points", +v)}
          options={[{ value: "0", label: "0" }, { value: "1", label: "1" }]}
        />
        <SettingsSelect
          label="Points for Defeat"
          value={String(form.defeat_points)}
          onChange={v => update("defeat_points", +v)}
          options={[{ value: "0", label: "0" }, { value: "1", label: "1" }]}
        />
        <SettingsSelect
          label="Suspension (Yellow Cards)"
          value={form.suspension_yellow || "no"}
          onChange={v => update("suspension_yellow", v)}
          options={[
            { value: "no", label: "No" },
            { value: "2", label: "After 2 yellows" },
            { value: "3", label: "After 3 yellows" },
            { value: "5", label: "After 5 yellows" },
          ]}
        />
        <SettingsSelect
          label="Suspension (Red Card)"
          value={form.suspension_red || "1"}
          onChange={v => update("suspension_red", v)}
          options={[
            { value: "no", label: "No" },
            { value: "1", label: "1 match" },
            { value: "2", label: "2 matches" },
            { value: "3", label: "3 matches" },
          ]}
        />
        <SettingsSelect
          label="Card Counting Scope"
          value={form.card_scope || "tournament"}
          onChange={v => update("card_scope", v)}
          options={[
            { value: "tournament", label: "Entire tournament" },
            { value: "stage", label: "Separate per stage" },
          ]}
        />
        <SettingsSelect
          label="Game Count"
          value={form.game_count_mode || "all"}
          onChange={v => update("game_count_mode", v)}
          options={[
            { value: "all", label: "All matches" },
            { value: "starters", label: "Starting players only" },
            { value: "starters_subs", label: "Starters + substitutes" },
          ]}
        />
      </SettingsCard>
    </div>
  );
}