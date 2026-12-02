import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Plus, Save, Trophy, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { evaluate, sportRules } from "@/lib/sportRules";

const cell = "h-12 w-16 rounded-xl border bg-background text-center font-heading text-2xl tabular-nums outline-none focus:border-primary";

/**
 * Organiser score entry for basketball (by quarter) and set sports (volleyball, table tennis, badminton, squash, tennis).
 * Saves through skor_record_sport_score, which re-checks the sport rules and sets the match result.
 */
export default function SportScoreEntry({ match, sport, onSaved, className = "" }) {
  const rules = sportRules(sport || match?.sport);
  const qc = useQueryClient();
  const saved = Array.isArray(match?.games_score_units) ? match.games_score_units : [];
  const [bestOf, setBestOf] = useState(rules?.bestOf || 3);
  const [tiebreak, setTiebreak] = useState(false);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (!rules) return;
    const base = saved.map((u) => ({ home: String(u.home_score ?? ""), away: String(u.away_score ?? "") }));
    const min = rules.kind === "points" ? 4 : Math.max(Math.floor((rules.bestOf || 3) / 2) + 1, base.length);
    while (base.length < min) base.push({ home: "", away: "" });
    setRows(base);
    if (rules.kind !== "points" && saved.length > (rules.bestOf || 3)) setBestOf(saved.length >= 6 ? 7 : 5);
  }, [match?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const ev = useMemo(() => evaluate(rules, rows, bestOf, tiebreak), [rules, rows, bestOf, tiebreak]);
  if (!rules) return null;
  if (match?.waug_event_id) return null;
  const isPoints = rules.kind === "points";
  const label = (i) => (isPoints ? (i < 4 ? `Q${i + 1}` : i === 4 ? "OT" : `OT${i - 3}`) : `${rules.unit === "game" ? "Game" : "Set"} ${i + 1}`);
  const setCell = (i, side, v) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [side]: v.replace(/\D/g, "").slice(0, 3) } : x)));
  const visible = rows;
  const usedRows = rows.filter((r) => r.home !== "" && r.away !== "");

  const save = async (final) => {
    if (final && !window.confirm(`Confirm full time: ${match.home_team_name} ${ev.home} - ${ev.away} ${match.away_team_name}?`)) return;
    setBusy(final ? "final" : "save");
    try {
      const { data, error } = await supabase.rpc("skor_record_sport_score", {
        p_match_id: match.id, p_units: usedRows.map((r) => ({ home: Number(r.home), away: Number(r.away) })),
        p_best_of: isPoints ? null : bestOf, p_final: final, p_match_tiebreak: rules.kind === "tennis" && tiebreak,
      });
      if (error) throw error;
      toast.success(final ? `Full time: ${data.summary}` : `Saved: ${data.summary}`);
      ["match", "match-period-scores", "basketball-game", "shared-sport-match", "sport-match-public-details"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onSaved?.(data);
    } catch (e) { toast.error(e.message || "Could not save the score"); } finally { setBusy(null); }
  };

  return (
    <section className={`rounded-2xl border border-primary/30 bg-card p-4 text-foreground ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">Record result</p>
          <h3 className="font-heading text-xl">{isPoints ? "Score by quarter" : `${rules.unit === "game" ? "Game" : "Set"} scores`}</h3>
        </div>
        {!isPoints && (
          <label className="flex items-center gap-2 text-xs font-bold">Best of
            <select value={bestOf} onChange={(e) => { const b = Number(e.target.value); setBestOf(b); setRows((r) => r.slice(0, b)); }} className="h-9 rounded-lg border bg-background px-2">
              {[1, 3, 5, 7].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
      </div>

      <div className="mt-3 grid grid-cols-[72px_1fr_1fr] items-center gap-x-3 gap-y-2">
        <span />
        <span className="truncate text-center text-xs font-bold text-muted-foreground">{match.home_team_name}</span>
        <span className="truncate text-center text-xs font-bold text-muted-foreground">{match.away_team_name}</span>
        {visible.map((r, i) => (
          <React.Fragment key={i}>
            <span className="text-sm font-bold">{label(i)}</span>
            <input aria-label={`${label(i)} ${match.home_team_name}`} inputMode="numeric" className={`${cell} justify-self-center ${ev.errors[i] ? "border-red-500" : "border-border"}`} value={r.home} onChange={(e) => setCell(i, "home", e.target.value)} />
            <input aria-label={`${label(i)} ${match.away_team_name}`} inputMode="numeric" className={`${cell} justify-self-center ${ev.errors[i] ? "border-red-500" : "border-border"}`} value={r.away} onChange={(e) => setCell(i, "away", e.target.value)} />
            {ev.errors[i] && <p className="col-span-3 -mt-1 text-xs text-red-400">{ev.errors[i]}</p>}
          </React.Fragment>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {isPoints && <button type="button" onClick={() => setRows((r) => [...r, { home: "", away: "" }])} disabled={rows.length >= 10} className="inline-flex min-h-10 items-center gap-1 rounded-xl border px-3 text-sm font-bold"><Plus className="h-4 w-4" />Add overtime</button>}
        {isPoints && rows.length > 4 && <button type="button" onClick={() => setRows((r) => r.slice(0, -1))} className="inline-flex min-h-10 items-center gap-1 rounded-xl border px-3 text-sm font-bold"><X className="h-4 w-4" />Remove last overtime</button>}
        {!isPoints && rows.length > 1 && rows[rows.length - 1].home === "" && rows[rows.length - 1].away === "" && <button type="button" onClick={() => setRows((r) => r.slice(0, -1))} className="inline-flex min-h-10 items-center gap-1 rounded-xl border px-3 text-sm font-bold"><X className="h-4 w-4" />Remove empty {rules.unit}</button>}
        {!isPoints && rows.length < bestOf && !ev.decided && <button type="button" onClick={() => setRows((r) => (r.length < bestOf ? [...r, { home: "", away: "" }] : r))} className="inline-flex min-h-10 items-center gap-1 rounded-xl border px-3 text-sm font-bold"><Plus className="h-4 w-4" />Add {rules.unit}</button>}
        {rules.kind === "tennis" && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={tiebreak} onChange={(e) => setTiebreak(e.target.checked)} />Deciding set is a match tiebreak (to 10)</label>}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary/60 p-3">
        <p className="text-sm"><b className="font-heading text-2xl tabular-nums">{ev.home} - {ev.away}</b> <span className="text-muted-foreground">{isPoints ? "points" : `${rules.unit}s won${ev.need ? ` · first to ${ev.need}` : ""}`}</span></p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!!busy || !usedRows.length || ev.gap || Object.keys(ev.errors).length > 0} onClick={() => save(false)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-4 text-sm font-bold disabled:opacity-50">{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save progress</button>
          <button type="button" disabled={!!busy || !ev.canFinish} onClick={() => save(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50">{busy === "final" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trophy className="h-4 w-4" />}Full time</button>
        </div>
      </div>
      {String(match.status).toLowerCase() === "completed" && <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><CheckCircle2 className="h-3.5 w-3.5 text-primary" />Result recorded. Saving again corrects it and updates the table.</p>}
    </section>
  );
}
