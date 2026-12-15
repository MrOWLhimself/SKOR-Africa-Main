import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import FootballFormatPicker from "@/components/competition/FootballFormatPicker";
import { mergeFormat, formatLabel, saveCompetitionFormat } from "@/lib/footballFormats";

// Match format for a competition: the football format (players, squad, substitutions, shapes)
// plus match length. Lineups, kick-off checks, the match desk and Team of the Week follow it.
// After a match has kicked off the format is locked; a super-admin can change it with a reason.
export default function MatchFormatCard({ tournament }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const isSuper = String(user?.role || "").toLowerCase() === "super_admin";
  const id = tournament?.id;
  const { data: saved } = useQuery({
    queryKey: ["tournament-format", id], enabled: !!id,
    queryFn: async () => {
      const [{ data: t, error }, { count }] = await Promise.all([
        supabase.from("tournaments").select("football_format_code, format_overrides, period_duration_minutes, regulation_periods, halftime_interval_minutes, min_players_per_team, max_players_per_team").eq("id", id).maybeSingle(),
        supabase.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", id).or("actual_kickoff_at.not.is.null,status.in.(live,in_progress,halftime,completed,finished,ft,full_time,ended)"),
      ]);
      if (error) throw error;
      return { ...t, played: (count || 0) > 0 };
    },
  });
  const [fmt, setFmt] = useState({ code: "11s", overrides: {} });
  const [half, setHalf] = useState(45);
  const [periods, setPeriods] = useState(2);
  const [halftime, setHalftime] = useState(15);
  const [reason, setReason] = useState("");
  // Registered players per team. Organisers can change these at any time, even after kick-off.
  const [regMin, setRegMin] = useState("");
  const [regMax, setRegMax] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!saved) return;
    const { legacy, ...rest } = saved.format_overrides || {};
    setFmt({ code: saved.football_format_code || "11s", overrides: rest, legacy: !!legacy });
    setHalf(Number(saved.period_duration_minutes) || 45);
    setPeriods(Number(saved.regulation_periods) || 2);
    setHalftime(saved.halftime_interval_minutes ?? 15);
    setRegMin(saved.min_players_per_team ?? "");
    setRegMax(saved.max_players_per_team ?? "");
  }, [saved]);

  const locked = !!saved?.played;
  const rules = mergeFormat(fmt.code, fmt.overrides);
  const changeFormat = (next) => {
    const r = mergeFormat(next.code, next.overrides);
    // Limits nobody changed follow the new format (the server does the same).
    const prev = mergeFormat(fmt.code, {});
    const untouched = regMin === "" || regMax === "" || (Number(regMin) === 7 && Number(regMax) === 25) || (Number(regMin) === prev.registration_min && Number(regMax) === prev.registration_max);
    if (next.code !== fmt.code && untouched && r.registration_min) { setRegMin(r.registration_min); setRegMax(r.registration_max); }
    if (next.code !== fmt.code && r.period_minutes) { setHalf(r.period_minutes); setPeriods(r.periods || 2); setHalftime(r.halftime_minutes ?? halftime); }
    setFmt({ ...next, legacy: false });
  };

  const regDirty = String(regMin) !== String(saved?.min_players_per_team ?? "") || String(regMax) !== String(saved?.max_players_per_team ?? "");
  const regError = regMin === "" || regMax === "" ? "Enter both numbers" : Number(regMin) < 1 || Number(regMax) > 100 ? "Use 1 to 100" : Number(regMin) > Number(regMax) ? "The minimum is higher than the maximum" : null;
  const saveRegistration = async () => {
    const { error } = await supabase.rpc("skor_set_registration_limits", { p_tournament: id, p_min: Number(regMin), p_max: Number(regMax) });
    if (error) throw error;
  };

  const save = async () => {
    if (regDirty && regError) { toast.error(`Registered players per team: ${regError}`); return; }
    // After kick-off only the registration limits can change (unless a super-admin gives a reason).
    if (locked && !(isSuper && reason.trim())) {
      if (!regDirty) { toast.error("Give a reason for changing the format after kick-off"); return; }
      setBusy(true);
      try { await saveRegistration(); toast.success("Registration limits saved"); qc.invalidateQueries({ queryKey: ["tournament-format", id] }); }
      catch (e) { toast.error(e.message || "Could not save the registration limits"); } finally { setBusy(false); }
      return;
    }
    setBusy(true);
    try {
      // Legacy competitions keep their old squad and substitution rules until the organiser touches the format.
      if (!fmt.legacy) await saveCompetitionFormat(id, fmt.code, fmt.overrides, locked ? reason.trim() : null);
      if (regDirty) await saveRegistration();
      const { error } = await supabase.rpc("skor_apply_competition_template", { p_tournament: id, p_rules: { half_minutes: half, periods } });
      if (error) throw error;
      if (halftime !== saved?.halftime_interval_minutes) await supabase.from("tournaments").update({ halftime_interval_minutes: Number(halftime) }).eq("id", id);
      toast.success("Match format saved");
      qc.invalidateQueries();
    } catch (e) { toast.error(e.message || "Could not save the match format"); } finally { setBusy(false); }
  };

  return (
    <section className="rounded-2xl border border-border bg-card/70 p-5">
      <p className="text-xs font-black uppercase tracking-widest text-primary">Match format</p>
      <p className="mt-1 text-sm text-muted-foreground">Used by lineups, the kick-off check, the match desk, full time and Team of the Week. Set this before teams submit lineups.</p>
      <p className="mt-2 text-sm font-black">{formatLabel(rules)}</p>
      {fmt.legacy && <p className="mt-1 text-xs text-muted-foreground">This competition started before formats existed. It keeps its original squad size and limited substitutions until you choose a format.</p>}
      {locked && <p className="mt-2 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs"><Lock size={14} className="mt-0.5 shrink-0" />A match has kicked off, so the format is locked to protect results and minutes.{isSuper ? " As a super-admin you can change it with a reason, which is logged." : " Contact SKOR support if it must change."}</p>}
      <div className="mt-4"><FootballFormatPicker value={fmt} onChange={changeFormat} disabled={locked && !isSuper} /></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-bold">Minutes per half
          <input type="number" min="1" max="60" value={half} onChange={(e) => setHalf(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm" />
        </label>
        <label className="text-xs font-bold">Halves
          <select value={periods} onChange={(e) => setPeriods(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm"><option value={2}>2 halves</option><option value={1}>1 period (no half-time)</option></select>
        </label>
        <label className="text-xs font-bold">Half-time (minutes)
          <input type="number" min="0" max="30" value={halftime ?? ""} onChange={(e) => setHalftime(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm" />
        </label>
      </div>
      <div className="mt-4 rounded-xl border border-border p-3">
        <p className="text-xs font-black">Registered players per team</p>
        <p className="text-[11px] text-muted-foreground">How many players each team must and can register for the competition.{rules.registration_min ? ` ${rules.name} default: ${rules.registration_min} to ${rules.registration_max}.` : ""} You can change this at any time.</p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <label className="text-xs font-bold">At least
            <input type="number" inputMode="numeric" min="1" max="100" value={regMin} onChange={(e) => setRegMin(e.target.value === "" ? "" : Number(e.target.value))} className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm" /></label>
          <label className="text-xs font-bold">At most
            <input type="number" inputMode="numeric" min="1" max="100" value={regMax} onChange={(e) => setRegMax(e.target.value === "" ? "" : Number(e.target.value))} className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm" /></label>
        </div>
        {regDirty && regError && <p className="mt-1 text-xs text-red-400">{regError}</p>}
      </div>
      {locked && isSuper && <label className="mt-3 block text-xs font-bold">Reason for changing after kick-off
        <input value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm" placeholder="e.g. Organiser registered the wrong format" /></label>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">Full time at <b className="text-foreground">{half * periods}'</b> · squad {rules.squad_min}–{rules.squad_max} · {rules.players_on_field} on the pitch{rules.goalkeeper_mode === "none" ? ", no goalkeeper" : " including a goalkeeper"}</p>
        <button type="button" onClick={save} disabled={busy || (locked && !isSuper && !regDirty)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-black text-primary-foreground disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save format</button>
      </div>
    </section>
  );
}
