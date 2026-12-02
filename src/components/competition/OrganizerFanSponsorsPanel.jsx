import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Loader2, MousePointerClick, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { sponsorsAdmin } from "@/lib/engagement";

const FEATURES = [["all", "Whole Fan Zone"], ["totw", "Team of the Week"], ["fan_motm", "Fan Man of the Match"], ["predict", "Predictions"], ["fantasy", "Fantasy"], ["awards", "Awards & Player of the Month"]];
const EMPTY = { feature: "totw", sponsor_name: "", logo_url: "", link_url: "", tagline: "", starts_at: "", ends_at: "" };

/** Organiser: sell fan features to sponsors ("Team of the Week presented by …") and report impressions and clicks. */
export default function OrganizerFanSponsorsPanel({ tournamentId }) {
  const qc = useQueryClient();
  const key = ["fan-sponsors", tournamentId];
  const { data = [], isLoading, error } = useQuery({ queryKey: key, queryFn: () => sponsorsAdmin(tournamentId), enabled: !!tournamentId });
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  if (!tournamentId) return <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Choose a season with a tournament.</p>;
  const run = async (action, row, ok) => { setBusy(true); try { qc.setQueryData(key, await sponsorsAdmin(tournamentId, action, row)); toast.success(ok); if (action === "save" && !row.id) setForm(EMPTY); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  const totals = data.reduce((a, s) => ({ impressions: a.impressions + Number(s.impressions || 0), clicks: a.clicks + Number(s.clicks || 0) }), { impressions: 0, clicks: 0 });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <div className="space-y-5">
      <div><h2 className="font-heading text-2xl">Fan feature sponsors</h2><p className="text-sm text-muted-foreground">Sell "presented by" spots on Team of the Week, Fan Man of the Match, Predict, Fantasy and Awards. The sponsor shows on the page and on share images, and you get impressions and clicks to report back.</p></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-4"><p className="text-2xl font-black">{data.filter((s) => s.active).length}</p><p className="text-xs text-muted-foreground">Active sponsors</p></div>
        <div className="rounded-2xl border border-border bg-card p-4"><Eye className="h-4 w-4 text-primary" /><p className="mt-1 text-2xl font-black tabular-nums">{totals.impressions.toLocaleString()}</p><p className="text-xs text-muted-foreground">Impressions</p></div>
        <div className="rounded-2xl border border-border bg-card p-4"><MousePointerClick className="h-4 w-4 text-primary" /><p className="mt-1 text-2xl font-black tabular-nums">{totals.clicks.toLocaleString()}</p><p className="text-xs text-muted-foreground">Clicks{totals.impressions ? ` · ${((100 * totals.clicks) / totals.impressions).toFixed(1)}%` : ""}</p></div>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (form.sponsor_name.trim().length < 2) { toast.error("Enter the sponsor name"); return; } run("save", form, "Sponsor added"); }} className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
        <label className="text-sm font-bold">Feature<select value={form.feature} onChange={set("feature")} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-normal">{FEATURES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-sm font-bold">Sponsor name<input value={form.sponsor_name} onChange={set("sponsor_name")} maxLength={80} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-normal" /></label>
        <label className="text-sm font-bold">Logo URL (optional)<input value={form.logo_url} onChange={set("logo_url")} placeholder="https://…" className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-normal" /></label>
        <label className="text-sm font-bold">Sponsor website (optional)<input value={form.link_url} onChange={set("link_url")} placeholder="https://…" className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-normal" /></label>
        <label className="text-sm font-bold sm:col-span-2">Tagline (optional)<input value={form.tagline} onChange={set("tagline")} maxLength={120} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-normal" /></label>
        <label className="text-sm font-bold">Starts (optional)<input type="date" value={form.starts_at} onChange={set("starts_at")} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-normal" /></label>
        <label className="text-sm font-bold">Ends (optional)<input type="date" value={form.ends_at} onChange={set("ends_at")} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 font-normal" /></label>
        <button disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-black text-primary-foreground sm:col-span-2">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Add sponsor</button>
      </form>
      {isLoading ? <Loader2 className="mx-auto h-5 w-5 animate-spin text-primary" /> : error ? <p className="text-sm text-muted-foreground">{error.message}</p> : data.length > 0 && (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">{data.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 p-4">
            {s.logo_url ? <img src={s.logo_url} alt="" className="h-10 w-16 rounded object-contain" /> : <span className="grid h-10 w-16 place-items-center rounded bg-muted text-xs font-black">{s.sponsor_name.slice(0, 3).toUpperCase()}</span>}
            <div className="min-w-0 flex-1"><p className="truncate font-bold">{s.sponsor_name} <span className="text-xs font-normal text-muted-foreground">· {FEATURES.find((f) => f[0] === s.feature)?.[1]}</span></p><p className="text-xs text-muted-foreground">{Number(s.impressions).toLocaleString()} impressions · {Number(s.clicks).toLocaleString()} clicks{s.ends_at ? ` · until ${String(s.ends_at).slice(0, 10)}` : ""}</p></div>
            <button type="button" disabled={busy} onClick={() => run("save", { ...s, active: !s.active }, s.active ? "Paused" : "Activated")} className={`min-h-9 rounded-lg px-3 text-xs font-bold ${s.active ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground"}`}>{s.active ? "Active" : "Paused"}</button>
            <button type="button" aria-label={`Delete ${s.sponsor_name}`} disabled={busy} onClick={() => { if (window.confirm(`Delete ${s.sponsor_name}?`)) run("delete", { id: s.id }, "Deleted"); }} className="grid h-9 w-9 place-items-center rounded-lg border border-border text-muted-foreground hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
          </li>))}</ul>
      )}
    </div>
  );
}
