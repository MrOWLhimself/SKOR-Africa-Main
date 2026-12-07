import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Loader2, Plus, Save, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";

export const AWARD_PRESETS = [
  ["golden_boot", "Golden Boot"], ["player_of_tournament", "Player of the Tournament"], ["best_goalkeeper", "Best Goalkeeper"],
  ["most_assists", "Most Assists"], ["best_defender", "Best Defender"], ["best_young_player", "Best Young Player"],
  ["fair_play", "Fair Play Award"], ["coach_of_tournament", "Coach of the Tournament"], ["custom", "Other (type a name)"],
];
const input = "min-h-10 w-full rounded-xl border border-border bg-background px-3 text-sm";
const blank = () => ({ award_key: "golden_boot", label: "Golden Boot", tournament_player_id: "", player_name: "", value_text: "" });

export async function fetchTournamentAwards(tournamentId) {
  const { data, error } = await supabase.from("tournament_awards").select("*").eq("tournament_id", tournamentId).order("sort_order");
  if (error) throw error;
  return data || [];
}

function PlayerPicker({ players, value, typedName, onPick, onType }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const chosen = players.find((p) => p.id === value);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (s ? players.filter((p) => `${p.display_name} ${p.team_name || ""} ${p.jersey_number ?? ""}`.toLowerCase().includes(s)) : players).slice(0, 40);
  }, [players, q]);
  if (chosen) return <div className="flex min-h-10 items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/5 px-3 text-sm"><span className="min-w-0 truncate"><b>{chosen.display_name}</b><span className="text-muted-foreground"> · {chosen.team_name || "Team"}</span></span><button type="button" onClick={() => onPick(null)} className="text-xs font-bold text-primary">Change</button></div>;
  return (
    <div className="relative min-w-0">
      <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input className={`${input} pl-9`} value={q || typedName} placeholder="Search registered players, or type a name" onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => { setQ(e.target.value); onType(e.target.value); setOpen(true); }} /></label>
      {open && list.length > 0 && <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-border bg-card shadow-xl">{list.map((p) => <li key={p.id}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(p); setQ(""); setOpen(false); }} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-primary/10"><span className="truncate">{p.jersey_number != null && <span className="mr-1 text-muted-foreground">#{p.jersey_number}</span>}{p.display_name}</span><span className="shrink-0 text-xs text-muted-foreground">{p.team_name}{Number(p.goals) > 0 ? ` · ${p.goals} goals` : ""}</span></button></li>)}</ul>}
      {typedName && !value && <p className="mt-1 text-[11px] text-amber-400">Not linked to a registered player. Pick from the list so the award appears on their profile.</p>}
    </div>
  );
}

/** Organiser: official individual awards. Pick from registered players or type a name if the winner is not on SKOR. */
export default function OfficialAwardsEditor({ tournamentId }) {
  const qc = useQueryClient();
  const { data: saved = [], isLoading } = useQuery({ queryKey: ["tournament-awards", tournamentId], enabled: !!tournamentId, queryFn: () => fetchTournamentAwards(tournamentId) });
  const { data: players = [] } = useQuery({
    queryKey: ["awards-players", tournamentId], enabled: !!tournamentId, staleTime: 300000,
    queryFn: async () => {
      const { data, error } = await supabase.from("tournament_players").select("id,display_name,jersey_number,goals,team_id,status").eq("tournament_id", tournamentId).order("goals", { ascending: false, nullsFirst: false }).limit(2000);
      if (error) throw error;
      const teamIds = [...new Set((data || []).map((p) => p.team_id).filter(Boolean))];
      const { data: teams } = teamIds.length ? await supabase.from("teams").select("id,name").in("id", teamIds.slice(0, 300)) : { data: [] };
      const names = Object.fromEntries((teams || []).map((t) => [t.id, t.name]));
      return (data || []).filter((p) => !["withdrawn", "rejected", "released"].includes(String(p.status || "").toLowerCase())).map((p) => ({ ...p, team_name: names[p.team_id] || "" }));
    },
  });
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (isLoading || rows) return;
    setRows(saved.length ? saved.map((a) => ({ award_key: a.award_key, label: a.label, tournament_player_id: a.tournament_player_id || "", player_name: a.tournament_player_id ? "" : a.player_name, value_text: a.value_text || "" }))
      : [blank(), { ...blank(), award_key: "player_of_tournament", label: "Player of the Tournament" }, { ...blank(), award_key: "best_goalkeeper", label: "Best Goalkeeper" }]);
  }, [isLoading, saved, rows]);
  const set = (i, patch) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async () => {
    const payload = rows.filter((r) => r.tournament_player_id || r.player_name.trim());
    setBusy(true);
    try {
      const { error } = await supabase.rpc("skor_set_tournament_awards", { p_tournament_id: tournamentId, p_awards: payload });
      if (error) throw error;
      toast.success(`${payload.length} official award${payload.length === 1 ? "" : "s"} saved`);
      qc.invalidateQueries({ queryKey: ["tournament-awards", tournamentId] });
      qc.invalidateQueries({ queryKey: ["player-competition-awards"] });
      qc.invalidateQueries({ queryKey: ["player-cv"] });
    } catch (e) { toast.error(e.message || "Could not save the awards"); } finally { setBusy(false); }
  };

  if (!rows) return <div className="h-32 animate-pulse rounded-2xl bg-secondary" />;
  return (
    <section className="rounded-2xl border border-border bg-card/70 p-5">
      <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-primary"><Award className="h-4 w-4" />Official individual awards</p>
      <h2 className="mt-1 font-heading text-2xl">Who won the awards?</h2>
      <p className="mt-1 text-sm text-muted-foreground">Enter the awards your committee decided. They show on the competition page and on each winner's player profile, even if they differ from the statistics.</p>
      <div className="mt-4 space-y-3">
        {rows.map((r, i) => (
          <div key={i} className="grid gap-2 rounded-xl border border-border/60 p-3 sm:grid-cols-[190px_minmax(0,1fr)_120px_auto]">
            <div className="space-y-1.5">
              <select className={input} value={AWARD_PRESETS.some(([k]) => k === r.award_key) ? r.award_key : "custom"} onChange={(e) => { const p = AWARD_PRESETS.find(([k]) => k === e.target.value); set(i, { award_key: e.target.value, label: e.target.value === "custom" ? "" : p[1] }); }}>{AWARD_PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              {r.award_key === "custom" && <input className={input} value={r.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="Award name" maxLength={80} />}
            </div>
            <PlayerPicker players={players} value={r.tournament_player_id} typedName={r.player_name} onPick={(p) => set(i, { tournament_player_id: p?.id || "", player_name: "", value_text: r.value_text || (r.award_key === "golden_boot" && Number(p?.goals) > 0 ? `${p.goals} goals` : "") })} onType={(v) => set(i, { player_name: v, tournament_player_id: "" })} />
            <input className={input} value={r.value_text} onChange={(e) => set(i, { value_text: e.target.value })} placeholder="e.g. 6 goals" maxLength={60} aria-label="Detail" />
            <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="grid h-10 w-10 place-items-center rounded-lg text-red-300 hover:bg-red-500/10" aria-label="Remove award"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setRows((x) => [...x, { ...blank(), award_key: "custom", label: "" }])} className="gap-1.5"><Plus className="h-4 w-4" />Add award</Button>
        <Button type="button" onClick={save} disabled={busy} className="gap-1.5">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save awards</Button>
      </div>
    </section>
  );
}
