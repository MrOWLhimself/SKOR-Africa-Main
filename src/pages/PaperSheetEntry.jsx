import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, FileText, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { skor } from "@/api/skorClient";
import { SHEET_PAGES, metricLabel, summariseEntries, validateEntry } from "@/lib/paperSheetRules";

// Type the tallies from a completed SKOR Match Analysis Sheet: pick the metric and team, then shirt number + minute, Enter.
export default function PaperSheetEntry() {
  const [params] = useSearchParams();
  const matchId = params.get("match");
  const submissionId = params.get("submission") || null;
  const [metric, setMetric] = useState("SHOT_ATTEMPT");
  const [team, setTeam] = useState(null);
  const [shirt, setShirt] = useState("");
  const [minute, setMinute] = useState("");
  const [rows, setRows] = useState([]);
  const [problems, setProblems] = useState([]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const shirtRef = useRef(null);

  const { data: match } = useQuery({ queryKey: ["sheet-match", matchId], queryFn: () => skor.entities.Match.get(matchId), enabled: !!matchId });
  useEffect(() => { if (match && !team) setTeam(match.home_team_id); }, [match, team]);

  const { data: lineup = [] } = useQuery({
    queryKey: ["sheet-lineup", matchId],
    queryFn: async () => {
      const { data, error } = await supabase.from("match_lineup_players").select("team_id,jersey_number,display_name").eq("match_id", matchId);
      if (error) throw error;
      return data || [];
    },
    enabled: !!matchId,
  });
  const { data: submission } = useQuery({
    queryKey: ["sheet-submission", submissionId],
    queryFn: async () => {
      const { data, error } = await supabase.from("match_document_submissions").select("id,storage_path,original_filename,mime_type,status,review_note").eq("id", submissionId).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { data: signed } = await supabase.storage.from("official-documents").createSignedUrl(data.storage_path, 3600);
      return { ...data, url: signed?.signedUrl || null };
    },
    enabled: !!submissionId,
  });
  const { isLoading: loadingRows } = useQuery({
    queryKey: ["sheet-rows", matchId, submissionId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("skor_get_paper_sheet_entries", { p_match_id: matchId, p_submission_id: submissionId });
      if (error) throw error;
      setRows((data || []).map((r, i) => ({ key: `s${i}`, metric: r.metric, team_id: r.team_id, shirt: r.shirt ?? "", minute: r.minute ?? "" })));
      return data;
    },
    enabled: !!matchId,
    refetchOnWindowFocus: false,
  });

  const nameFor = (teamId, no) => lineup.find((p) => p.team_id === teamId && Number(p.jersey_number) === Number(no))?.display_name;
  const teamName = (id) => (id === match?.home_team_id ? match?.home_team_name : match?.away_team_name);
  const summary = useMemo(() => summariseEntries(rows, match), [rows, match]);

  const add = (e) => {
    e?.preventDefault();
    const entry = { metric, team_id: team, shirt: shirt.trim(), minute: minute.trim() };
    const err = validateEntry(entry);
    if (err) { toast.error(err); return; }
    setRows((r) => [...r, { ...entry, key: `n${Date.now()}${Math.random()}` }]);
    setShirt(""); setMinute(""); setDirty(true);
    shirtRef.current?.focus();
  };
  const remove = (key) => { setRows((r) => r.filter((x) => x.key !== key)); setDirty(true); };
  const save = async () => {
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc("skor_save_paper_sheet_entries", {
        p_match_id: matchId, p_submission_id: submissionId,
        p_entries: rows.map(({ metric: mt, team_id, shirt: s, minute: mn }) => ({ metric: mt, team_id, shirt: s === "" ? null : Number(s), minute: Number(mn) })),
      });
      if (error) throw error;
      setProblems(data?.problems || []);
      setDirty(false);
      const bad = (data?.problems || []).length;
      if (bad) toast.warning(`${data.saved + data.corners} saved, ${bad} row${bad === 1 ? "" : "s"} need attention`);
      else toast.success(`${data.saved + data.corners} entries saved. Stats, ratings and rankings update within a minute.`);
    } catch (e) { toast.error(e.message || "Could not save"); } finally { setSaving(false); }
  };

  if (!matchId) return <div className="p-8">Match ID is required.</div>;
  const problemFor = (i) => problems.find((p) => Number(p.row) === i + 1)?.error;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <Link to={`/match-documents?match=${encodeURIComponent(matchId)}`} className="mb-3 inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" />Document Centre</Link>
      <p className="text-xs font-black uppercase tracking-widest text-primary">Match analysis sheet</p>
      <h1 className="font-heading text-3xl sm:text-4xl">Enter sheet data</h1>
      <p className="mt-1 text-sm text-muted-foreground">{match ? `${match.home_team_name} vs ${match.away_team_name}` : "Loading…"}. Type each box from the paper sheet: shirt number and minute. Saved entries appear in the match's Detailed match analysis, on each player's profile, in the Analysis rankings and in the Recorded Analysis Report. Corners also count as official match events. Goals, cards, the table and player ratings stay on the official match record.</p>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.1fr]">
        {/* Uploaded sheet */}
        <section className="order-last rounded-2xl border border-border bg-card p-3 lg:order-none">
          <div className="mb-2 flex items-center gap-2 text-sm font-bold"><FileText className="h-4 w-4 text-primary" />{submission?.original_filename || "Uploaded sheet"}</div>
          {!submissionId ? <p className="p-6 text-sm text-muted-foreground">No uploaded sheet selected. Upload the completed sheet in the Document Centre to see it here while typing.</p>
            : !submission?.url ? <p className="p-6 text-sm text-muted-foreground">Loading the uploaded sheet…</p>
            : String(submission.mime_type || "").startsWith("image/") ? <img src={submission.url} alt="Uploaded analysis sheet" className="max-h-[75vh] w-full rounded-xl object-contain" />
            : <iframe title="Uploaded analysis sheet" src={submission.url} className="h-[75vh] w-full rounded-xl border-0 bg-white" />}
        </section>

        {/* Entry */}
        <section className="space-y-4">
          <form onSubmit={add} className="rounded-2xl border border-border bg-card p-4">
            <label className="block text-xs font-bold text-muted-foreground">Metric (as on the sheet)
              <select value={metric} onChange={(e) => setMetric(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground">
                {SHEET_PAGES.map((pg) => <optgroup key={pg.title} label={pg.title}>{pg.metrics.map((mt) => <option key={mt} value={mt}>{metricLabel(mt)}</option>)}</optgroup>)}
              </select>
            </label>
            <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Team">
              {match && [match.home_team_id, match.away_team_id].map((id) => (
                <button key={id} type="button" onClick={() => setTeam(id)} aria-pressed={team === id} className={`min-h-11 truncate rounded-xl border px-3 text-sm font-bold ${team === id ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"}`}>{teamName(id)}</button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-[1fr_1fr_auto] gap-2">
              <label className="text-xs font-bold text-muted-foreground"># Shirt
                <input ref={shirtRef} value={shirt} onChange={(e) => setShirt(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" placeholder={metric === "CORNER" ? "optional" : "10"} className="mt-1 min-h-12 w-full rounded-xl border border-border bg-background px-3 text-lg font-bold" />
              </label>
              <label className="text-xs font-bold text-muted-foreground">Minute
                <input value={minute} onChange={(e) => setMinute(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" placeholder="23" className="mt-1 min-h-12 w-full rounded-xl border border-border bg-background px-3 text-lg font-bold" />
              </label>
              <button type="submit" className="mt-5 inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground"><Plus className="h-4 w-4" />Add</button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">{shirt && team ? (nameFor(team, shirt) ? `#${shirt} ${nameFor(team, shirt)}` : `#${shirt} is not in this match's line-up; the competition squad will be checked when you save.`) : "Press Enter after the minute to add the next box quickly."}</p>
          </form>

          <div className="rounded-2xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4">
              <div><h2 className="font-black">Entries ({rows.length})</h2><p className="text-xs text-muted-foreground">{summary}</p></div>
              <button type="button" onClick={save} disabled={saving || (!dirty && rows.length === 0)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : dirty ? <Save className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}{dirty ? "Save entries" : "Saved"}</button>
            </div>
            {loadingRows ? <p className="p-4 text-sm text-muted-foreground">Loading saved entries…</p> : !rows.length ? <p className="p-6 text-center text-sm text-muted-foreground">No entries yet.</p> : (
              <ul className="max-h-[55vh] divide-y divide-border overflow-y-auto">
                {rows.map((r, i) => {
                  const err = problemFor(i);
                  return (
                    <li key={r.key} className={`flex items-center gap-3 px-4 py-2 text-sm ${err ? "bg-red-500/10" : ""}`}>
                      <span className="w-6 text-xs text-muted-foreground">{i + 1}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{metricLabel(r.metric)}</span><span className="block truncate text-xs text-muted-foreground">{teamName(r.team_id)}{err ? <span className="text-red-300"> · {err}</span> : null}</span></span>
                      <span className="font-mono font-black">#{r.shirt || "–"}</span>
                      <span className="w-12 text-right font-mono">{r.minute}'</span>
                      <button type="button" onClick={() => remove(r.key)} aria-label="Remove entry" className="grid h-9 w-9 place-items-center rounded-lg text-red-300 hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <p className="text-xs text-muted-foreground">Goals typed here are analysis only; the official score comes from the match centre. Corners are added to the official match record.</p>
        </section>
      </div>
    </div>
  );
}
