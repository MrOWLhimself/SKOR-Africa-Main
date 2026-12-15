import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, ClipboardList, Loader2, Target } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { setGoalAssist } from "@/lib/matchDesk";
import { formationLabel, formationsFor } from "@/lib/teamOfWeekRules";
import { playsWithoutKeeper, useFormatRules } from "@/lib/footballFormats";
import AssistStep from "@/components/matchdesk/AssistStep";
import LateLineupSheet from "@/components/matchdesk/LateLineupSheet";

const rpc = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw new Error(error.message); return data; };
const fmtDate = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "");

/** Organiser "Match data": assist coverage and the queue to fix, matches missing a lineup, and the lineup / Team of the Week settings. */
export default function MatchDataPanel({ tournamentId }) {
  if (!tournamentId) return <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Choose a season with a tournament first.</p>;
  return (
    <div className="space-y-6">
      <div className="max-w-2xl"><h2 className="font-heading text-2xl">Match data</h2><p className="text-sm text-muted-foreground">Assists and lineups decide how fair ratings, Man of the Match and Team of the Week are. Fix the gaps here in a tap.</p></div>
      <Settings tournamentId={tournamentId} />
      <AssistQueue tournamentId={tournamentId} />
      <MissingLineups tournamentId={tournamentId} />
    </div>
  );
}

function Settings({ tournamentId }) {
  const qc = useQueryClient();
  const key = ["match-data-settings", tournamentId];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => rpc("skor_competition_data_settings", { p_tournament_id: tournamentId }) });
  const { data: fmtRules } = useFormatRules(tournamentId);
  const [saving, setSaving] = useState(false);
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-primary" />;
  if (error) return <p className="text-sm text-muted-foreground">{error.message}</p>;
  const save = async (patch) => {
    setSaving(true);
    try { const next = await rpc("skor_set_competition_data_settings", { p_tournament_id: tournamentId, p_settings: patch }); qc.setQueryData(key, next); toast.success("Saved"); }
    catch (e) { toast.error(e.message); } finally { setSaving(false); }
  };
  const cov = data.assist_coverage || {};
  const formations = formationsFor(fmtRules?.players_on_field || data.players_on_field, fmtRules?.formations, !playsWithoutKeeper(fmtRules));
  const Toggle = ({ k, label, hint }) => (
    <label className="flex items-start gap-3 rounded-xl border border-border p-3">
      <input type="checkbox" className="mt-1 h-5 w-5" checked={!!data[k]} disabled={saving} onChange={(e) => save({ [k]: e.target.checked })} />
      <span><span className="block text-sm font-bold">{label}</span>{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
    </label>
  );
  return (
    <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div className="rounded-2xl border border-border bg-card p-4">
        <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Assists answered · last 4 weeks</p>
        <p className="mt-1 font-heading text-4xl">{cov.percent == null ? "–" : `${cov.percent}%`}</p>
        <p className="text-sm text-muted-foreground">{cov.answered ?? 0} of {cov.open_play_goals ?? 0} open-play goals have an assist or a "no assist" answer. Target {cov.target ?? 70}%.</p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${Math.min(100, Number(cov.percent) || 0)}%` }} /></div>
      </div>
      <div className="grid gap-2 rounded-2xl border border-border bg-card p-4">
        <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Lineups</p>
        <Toggle k="require_lineup_to_complete" label="Require a lineup before a match can be completed" hint="The match desk asks for who started at full time either way. Walkovers, forfeits and Games matches are exempt." />
        <p className="mt-2 text-xs font-black uppercase tracking-widest text-muted-foreground">Team of the Week</p>
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-2 text-sm font-bold">Group by
            <select value={data.totw_period} disabled={saving} onChange={(e) => save({ totw_period: e.target.value })} className="min-h-10 rounded-xl border border-border bg-background px-3"><option value="round">Round</option><option value="week">Week (Mon–Sun)</option></select>
          </label>
          <label className="flex items-center gap-2 text-sm font-bold">Formation
            <select value={data.totw_formation || formations[0]} disabled={saving} onChange={(e) => save({ totw_formation: e.target.value })} className="min-h-10 rounded-xl border border-border bg-background px-3">{formations.map((f) => <option key={f} value={f}>{formationLabel(f)}</option>)}</select>
          </label>
        </div>
        <Toggle k="totw_auto" label="Automatic Team of the Week" hint="Built 20 minutes after a round's last match." />
        <Toggle k="totw_fan_vote" label="Fan voting on Team of the Week" hint="48 hours, one vote per signed-in fan." />
        <Toggle k="fan_motm_enabled" label="Fans' Player of the Match vote" hint="Opens at full time for 48 hours." />
      </div>
    </section>
  );
}

function AssistQueue({ tournamentId }) {
  const qc = useQueryClient();
  const key = ["assists-to-check", tournamentId];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => rpc("skor_assists_to_check", { p_tournament_id: tournamentId, p_days: 30 }) });
  const [fix, setFix] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data: squad } = useQuery({
    queryKey: ["assist-squad", fix?.team_id], enabled: !!fix,
    queryFn: async () => { const { data: rows } = await supabase.from("tournament_players").select("id,display_name,jersey_number,team_id").eq("team_id", fix.team_id).eq("tournament_id", tournamentId).limit(80); return (rows || []).map((p) => ({ ...p, tournament_player_id: p.id, onPitch: true })); },
  });
  const choose = async (p, status) => {
    let reason = null;
    if (fix.locked) { reason = window.prompt("This match is locked. Reason for the change?"); if (!reason || reason.trim().length < 3) return; }
    setBusy(true);
    try { await setGoalAssist(fix.goal_id, status, p, reason); toast.success(status === "set" ? `Assist: ${p.display_name}` : "Marked: no assist"); setFix(null); qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ["match-data-settings", tournamentId] }); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const rows = Array.isArray(data) ? data : [];
  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="flex items-center gap-2 border-b border-border p-4"><Target className="h-4 w-4 text-primary" /><h3 className="font-bold">Assists to check</h3><span className="text-xs text-muted-foreground">open-play goals in the last 30 days with no answer</span></div>
      {isLoading ? <Loader2 className="m-4 h-5 w-5 animate-spin text-primary" /> : error ? <p className="p-4 text-sm text-muted-foreground">{error.message}</p> : !rows.length ? <p className="p-4 text-sm text-muted-foreground">Nothing to check. Every recent goal has an answer.</p> : (
        <ul className="divide-y divide-border">
          {rows.slice(0, 60).map((g) => (
            <li key={g.goal_id} className="flex flex-wrap items-center gap-3 p-3 sm:px-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{g.scorer || "Unknown scorer"} · {g.minute ?? "?"}'<span className="font-normal text-muted-foreground"> for {g.team_name}</span></p>
                <p className="truncate text-xs text-muted-foreground">{fmtDate(g.match_date)} · {g.home} {g.home_score ?? ""}–{g.away_score ?? ""} {g.away}{g.status === "skipped" ? " · skipped at the desk" : ""}</p>
              </div>
              <button type="button" onClick={() => setFix(g)} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground">Fix</button>
            </li>
          ))}
        </ul>
      )}
      {fix && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Set assist">
          <div className="w-full rounded-t-3xl border border-white/10 bg-[#0d1410] p-4 text-white sm:max-w-xl sm:rounded-3xl sm:p-5">
            {!squad ? <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin" /> : (
              <AssistStep players={squad} scorer={{ display_name: fix.scorer, tournament_player_id: fix.scorer_id }} teamId={fix.team_id} busy={busy}
                subtitle={`${fix.team_name} · ${fix.minute ?? "?"}' · ${fmtDate(fix.match_date)}`} cancelLabel="Close" onCancel={() => setFix(null)}
                onChoose={(p, status) => (status === "skipped" ? setFix(null) : choose(p, status))} />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function MissingLineups({ tournamentId }) {
  const qc = useQueryClient();
  const key = ["missing-lineups", tournamentId];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => rpc("skor_matches_missing_lineup", { p_tournament_id: tournamentId }) });
  const [sheet, setSheet] = useState(null);
  const { data: side } = useQuery({ queryKey: ["tournament-side", tournamentId], staleTime: 300000,
    queryFn: async () => { const { data: t } = await supabase.from("tournaments").select("players_on_field").eq("id", tournamentId).maybeSingle(); return Number(t?.players_on_field) || 11; } });
  const open = async (row, teamName) => {
    const { data: m } = await supabase.from("matches").select("id,tournament_id,home_team_id,away_team_id,home_team_name,away_team_name").eq("id", row.match_id).maybeSingle();
    if (!m) return;
    setSheet({ match: m, teamId: teamName === m.home_team_name ? m.home_team_id : m.away_team_id, teamName });
  };
  const remind = async (row, teamName) => {
    const { data: m } = await supabase.from("matches").select("home_team_id,away_team_id,home_team_name").eq("id", row.match_id).maybeSingle();
    if (!m) return;
    try { const r = await rpc("skor_remind_lineup", { p_match: row.match_id, p_team: teamName === m.home_team_name ? m.home_team_id : m.away_team_id }); toast.success(r?.sent ? `Reminder sent to ${r.sent} team manager${r.sent === 1 ? "" : "s"}` : "No team manager to remind yet"); }
    catch (e) { toast.error(e.message); }
  };
  const rows = Array.isArray(data) ? data : [];
  return (
    <section className="rounded-2xl border border-border bg-card">
      <div className="flex items-center gap-2 border-b border-border p-4"><ClipboardList className="h-4 w-4 text-primary" /><h3 className="font-bold">Missing lineups</h3><span className="text-xs text-muted-foreground">finished matches where a team has no lineup, so minutes are estimated</span></div>
      {isLoading ? <Loader2 className="m-4 h-5 w-5 animate-spin text-primary" /> : error ? <p className="p-4 text-sm text-muted-foreground">{error.message}</p> : !rows.length ? <p className="p-4 text-sm text-muted-foreground">Every finished match has both lineups.</p> : (
        <ul className="divide-y divide-border">
          {rows.slice(0, 80).map((r) => (
            <li key={r.match_id} className="p-3 sm:px-4">
              <p className="text-sm font-bold">{r.home_team} {r.score} {r.away_team}</p>
              <p className="text-xs text-muted-foreground">{fmtDate(r.match_date)}{r.round ? ` · ${r.round}` : ""}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(r.missing_for || []).map((t) => (
                  <span key={t} className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-border p-1.5 pl-3 text-xs font-bold">{t}
                    <button type="button" onClick={() => open(r, t)} className="min-h-9 rounded-lg bg-primary px-3 font-black text-primary-foreground">Add lineup</button>
                    <button type="button" onClick={() => remind(r, t)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-3"><Bell className="h-3.5 w-3.5" />Remind</button>
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {sheet && <LateLineupSheet match={sheet.match} teamId={sheet.teamId} teamName={sheet.teamName} sideSize={side || 11} onClose={() => setSheet(null)}
        onSaved={() => { toast.success(`Lineup saved for ${sheet.teamName}. Ratings recalculated.`); setSheet(null); qc.invalidateQueries({ queryKey: key }); }} />}
    </section>
  );
}
