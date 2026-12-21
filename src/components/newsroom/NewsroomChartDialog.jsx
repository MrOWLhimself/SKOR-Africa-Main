import React, { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import ImageUploadOrUrl from "@/components/media/ImageUploadOrUrl";
import { ScoreChart, chartShortcode, parseChart } from "@/components/news/ScoreChart";
import { parseAttrs } from "@/components/news/NewsWidgets";
import { rpc } from "@/lib/news";
import "@/components/news/news.css";

export const CHART_LINE_RE = /^\s*\[score-chart\b[^\]]*\]\s*$/i;
const PRESETS = [
  { label: "Quarters", labels: ["Q1", "Q2", "Q3", "Q4"] },
  { label: "Halves", labels: ["1st half", "2nd half"] },
  { label: "Halves + extra time", labels: ["1st half", "2nd half", "Extra time"] },
  { label: "Sets (3)", labels: ["Set 1", "Set 2", "Set 3"] },
];
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const blank = () => ({ title: "", home: "", away: "", home_logo: "", away_logo: "", home_score: "", away_score: "", home_note: "", away_note: "", labels: ["Q1", "Q2", "Q3", "Q4"], home_values: ["", "", "", ""], away_values: ["", "", "", ""], caption: "" });

export function fieldsFromShortcode(text) {
  const m = String(text || "").match(/\[score-chart\b([^\]]*)\]/i);
  if (!m) return blank();
  const a = parseAttrs(m[1]);
  const labels = String(a.labels || "").split(",").map((s) => s.trim()).filter(Boolean);
  const vals = (v) => labels.map((_, i) => (String(v || "").split(",")[i] || "").trim());
  return { ...blank(), ...a, labels: labels.length ? labels : ["Q1"], home_values: vals(a.home_values), away_values: vals(a.away_values) };
}

const toShortcode = (f) => chartShortcode({ ...f, labels: f.labels.join(","), home_values: f.home_values.map((v) => v || 0).join(","), away_values: f.away_values.map((v) => v || 0).join(",") });

export default function NewsroomChartDialog({ open, initial, existing, onClose, onInsert, onRemove }) {
  const [f, setF] = useState(initial || blank());
  const [matchRef, setMatchRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const set = (k, v) => setF((cur) => ({ ...cur, [k]: v }));
  const preview = useMemo(() => parseChart(fieldsFromShortcode(toShortcode(f))), [f]);

  function setLabels(labels) {
    setF((cur) => ({ ...cur, labels, home_values: labels.map((_, i) => cur.home_values[i] || ""), away_values: labels.map((_, i) => cur.away_values[i] || "") }));
  }
  function setCell(side, i, v) {
    if (v !== "" && !/^\d{0,4}$/.test(v)) return;
    setF((cur) => ({ ...cur, [side]: cur[side].map((x, k) => (k === i ? v : x)) }));
  }

  async function fillFromMatch() {
    const id = (matchRef.match(UUID_RE) || [])[0];
    setNote(""); setError("");
    if (!id) { setError("Paste a SKOR match link or match ID."); return; }
    setBusy(true);
    try {
      const b = await rpc("news_match_bundle", { p_match_id: id });
      const m = b?.match;
      if (!m?.home) throw new Error("That match could not be found.");
      const date = m.date ? new Date(`${m.date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : "";
      const goals = (b.events || []).filter((e) => ["goal", "penalty_goal", "own_goal"].includes(e.type));
      const half = (e) => { const p = String(e.period || "").toLowerCase(); return /first|^1h/.test(p) ? 0 : /second|^2h/.test(p) ? 1 : null; };
      const known = goals.length > 0 && goals.every((e) => half(e) != null);
      const forSide = (teamId) => [0, 1].map((h) => String(goals.filter((e) => half(e) === h && ((e.type === "own_goal") !== (e.team_id === teamId))).length));
      const hs = Number(m.home_score), as = Number(m.away_score);
      const decided = Number.isFinite(hs) && Number.isFinite(as) && hs !== as;
      const final = /final/i.test(`${m.round || ""} ${m.stage || ""}`) && !/semi|quarter/i.test(`${m.round || ""} ${m.stage || ""}`);
      setF((cur) => ({
        ...cur,
        title: [b.competition?.name, m.round].filter(Boolean).join(" ") + (date ? ` | ${date}` : ""),
        home: m.home, away: m.away, home_logo: /^https:/.test(m.home_logo || "") ? m.home_logo : "", away_logo: /^https:/.test(m.away_logo || "") ? m.away_logo : "",
        home_score: m.home_score ?? "", away_score: m.away_score ?? "",
        home_note: final && decided ? (hs > as ? "Champions" : "Runners-up") : "", away_note: final && decided ? (as > hs ? "Champions" : "Runners-up") : "",
        labels: ["1st half", "2nd half"],
        home_values: known ? forSide(m.home_id) : ["", ""], away_values: known ? forSide(m.away_id) : ["", ""],
        caption: cur.caption || "Goals scored in each half. Source: SKOR match centre.",
      }));
      setNote(known ? "Filled from the match centre, including goals per half. Check the numbers before inserting." : "Teams and score filled. Goals per half are not recorded for this match, so type them in.");
    } catch (e) { setError(e.message || "Could not load the match."); }
    finally { setBusy(false); }
  }

  function submit(e) {
    e.preventDefault();
    if (!f.home.trim() || !f.away.trim()) { setError("Enter both team names."); return; }
    if (f.labels.some((l) => !l.trim())) { setError("Every period needs a label."); return; }
    if ([...f.home_values, ...f.away_values].some((v) => v === "")) { setError("Fill in every number (use 0 for none)."); return; }
    onInsert(toShortcode(f));
  }

  return <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
    <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
      <DialogTitle>{existing ? "Edit chart" : "Insert score chart"}</DialogTitle>
      <DialogDescription>A bar chart comparing two teams period by period, with the final score on top. Works for matches on SKOR and matches elsewhere.</DialogDescription>
      <form className="space-y-5" onSubmit={submit}>
        <div className="rounded-xl border p-3 space-y-2">
          <label className="block text-sm font-semibold">Fill from a SKOR match (optional)</label>
          <div className="flex gap-2"><Input value={matchRef} onChange={(e) => setMatchRef(e.target.value)} placeholder="Paste the match link, e.g. skor.africa/matches/…" /><Button type="button" variant="outline" disabled={busy} onClick={fillFromMatch}>{busy ? "Loading…" : "Fill"}</Button></div>
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
        <label className="block space-y-1 text-sm">Title line<Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="2026 WBLA final | December 20" /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          {["home", "away"].map((side) => <fieldset key={side} className="rounded-xl border p-3 space-y-2">
            <legend className="px-1 text-sm font-bold">{side === "home" ? "Team 1" : "Team 2"}</legend>
            <Input value={f[side]} onChange={(e) => set(side, e.target.value)} placeholder="Team name" aria-label={`${side} team name`} />
            <div className="grid grid-cols-2 gap-2">
              <Input value={f[`${side}_score`]} onChange={(e) => set(`${side}_score`, e.target.value.replace(/[^\d]/g, "").slice(0, 4))} placeholder="Final score" inputMode="numeric" aria-label={`${side} final score`} />
              <Input value={f[`${side}_note`]} onChange={(e) => set(`${side}_note`, e.target.value)} placeholder="e.g. Champions" aria-label={`${side} note`} />
            </div>
            <ImageUploadOrUrl label="Crest (optional)" preview={false} value={f[`${side}_logo`]} onChange={(url) => set(`${side}_logo`, url)} />
          </fieldset>)}
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">Periods:</span>{PRESETS.map((p) => <Button key={p.label} type="button" size="sm" variant={p.labels.join() === f.labels.join() ? "default" : "outline"} onClick={() => setLabels(p.labels)}>{p.label}</Button>)}
            <Button type="button" size="sm" variant="ghost" disabled={f.labels.length >= 12} onClick={() => setLabels([...f.labels, `P${f.labels.length + 1}`])}>+ Add</Button>
            <Button type="button" size="sm" variant="ghost" disabled={f.labels.length <= 1} onClick={() => setLabels(f.labels.slice(0, -1))}>− Remove</Button></div>
          <div className="overflow-x-auto"><table className="border-separate border-spacing-1 text-sm">
            <thead><tr><th className="text-left pr-2">Period</th>{f.labels.map((l, i) => <th key={i}><Input className="w-24" value={l} onChange={(e) => setLabels(f.labels.map((x, k) => (k === i ? e.target.value.slice(0, 16) : x)))} aria-label={`Period ${i + 1} label`} /></th>)}</tr></thead>
            <tbody>{["home_values", "away_values"].map((side) => <tr key={side}><th className="text-left pr-2 whitespace-nowrap">{(side === "home_values" ? f.home : f.away) || (side === "home_values" ? "Team 1" : "Team 2")}</th>{f.labels.map((_, i) => <td key={i}><Input className="w-24" inputMode="numeric" value={f[side][i] ?? ""} onChange={(e) => setCell(side, i, e.target.value)} aria-label={`${side === "home_values" ? "Team 1" : "Team 2"} ${f.labels[i]}`} /></td>)}</tr>)}</tbody>
          </table></div>
        </div>
        <label className="block space-y-1 text-sm">Caption and source<Input value={f.caption} onChange={(e) => set("caption", e.target.value)} placeholder="Points scored in each quarter. Source: …" /></label>
        <div className="sn rounded-xl" style={{ minHeight: 0, padding: 1 }}><ScoreChart chart={preview} /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {existing && <Button type="button" variant="destructive" onClick={onRemove}>Remove chart</Button>}
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit">{existing ? "Save chart" : "Insert chart"}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
