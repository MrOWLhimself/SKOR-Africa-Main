import React, { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";

// Match format for a tournament: players on the pitch (11-a-side down to 5-a-side) and match length.
// Lineups, kick-off checks and full time follow these settings.
export default function MatchFormatCard({ tournament }) {
  const qc = useQueryClient();
  const [players, setPlayers] = useState(Number(tournament?.players_on_field) || 11);
  const [half, setHalf] = useState(Number(tournament?.period_duration_minutes) || 45);
  const [periods, setPeriods] = useState(Number(tournament?.regulation_periods) || 2);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPlayers(Number(tournament?.players_on_field) || 11);
    setHalf(Number(tournament?.period_duration_minutes) || 45);
    setPeriods(Number(tournament?.regulation_periods) || 2);
  }, [tournament?.id, tournament?.players_on_field, tournament?.period_duration_minutes, tournament?.regulation_periods]);
  const save = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.rpc("skor_apply_competition_template", { p_tournament: tournament.id, p_rules: { players, half_minutes: half, periods } });
      if (error) throw error;
      toast.success("Match format saved");
      qc.invalidateQueries();
    } catch (e) { toast.error(e.message || "Could not save the match format"); } finally { setBusy(false); }
  };
  return (
    <section className="rounded-2xl border border-border bg-card/70 p-5">
      <p className="text-xs font-black uppercase tracking-widest text-primary">Match format</p>
      <p className="mt-1 text-sm text-muted-foreground">Used by lineups (how many starters), the kick-off check and full time. Set this before teams submit lineups.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-bold">Players on the pitch
          <select value={players} onChange={(e) => setPlayers(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm">
            <option value={11}>11-a-side</option><option value={10}>10-a-side (9 + keeper)</option><option value={9}>9-a-side (8 + keeper)</option><option value={8}>8-a-side (7 + keeper)</option><option value={7}>7-a-side (6 + keeper)</option><option value={6}>6-a-side (5 + keeper)</option><option value={5}>5-a-side (4 + keeper)</option>
          </select>
        </label>
        <label className="text-xs font-bold">Minutes per half
          <input type="number" min="5" max="60" value={half} onChange={(e) => setHalf(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm" />
        </label>
        <label className="text-xs font-bold">Halves
          <select value={periods} onChange={(e) => setPeriods(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm"><option value={2}>2 halves</option><option value={1}>1 period (no half-time)</option></select>
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">Full time at <b className="text-foreground">{half * periods}'</b> · squad up to {players >= 11 ? 23 : players === 7 ? 15 : 12} players · at least {players >= 11 ? 7 : players === 7 ? 5 : 4} to start</p>
        <button type="button" onClick={save} disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-black text-primary-foreground disabled:opacity-60">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save format</button>
      </div>
    </section>
  );
}
