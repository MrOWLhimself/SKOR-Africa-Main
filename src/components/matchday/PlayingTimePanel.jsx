import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { minsLabel, spellsLabel, stintTotals } from "@/lib/rollingSubs";

/** Rolling-sub formats: minutes and spells per player, from the stints the server keeps. */
export default function PlayingTimePanel({ match, nowSecond = 0 }) {
  const { data: stints = [] } = useQuery({
    queryKey: ["public-match-stints", match.id], refetchInterval: /live/i.test(match.status || "") ? 30000 : false,
    queryFn: async () => {
      const { data, error } = await supabase.from("match_player_stints").select("player_id,player_name,team_id,role,on_second,off_second,ended_by,continues_previous").eq("match_id", match.id);
      if (error) throw error;
      return data || [];
    },
  });
  const finished = /completed|finished|ft|ended/i.test(match.status || "");
  const teams = useMemo(() => {
    const totals = stintTotals(stints, nowSecond);
    const names = new Map(stints.map((s) => [s.player_id, { name: s.player_name, team: s.team_id }]));
    return [match.home_team_id, match.away_team_id].map((id) => ({
      id, name: id === match.home_team_id ? match.home_team_name : match.away_team_name,
      rows: [...totals.entries()].filter(([pid]) => names.get(pid)?.team === id)
        .map(([pid, t]) => ({ pid, name: names.get(pid)?.name || "Player", ...t }))
        .sort((a, b) => b.secs - a.secs),
    }));
  }, [stints, nowSecond, match]);
  if (!stints.length) return null;
  return (
    <section className="mt-5 rounded-2xl border border-white/[0.08] bg-[#111923]/85 p-4 sm:p-5">
      <p className="font-heading text-xl tracking-wide">PLAYING TIME</p>
      <p className="mt-1 text-[10px] text-white/35">Rolling substitutions: minutes on the pitch and each spell.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {teams.map((t) => (
          <div key={t.id}>
            <p className="mb-2 truncate text-[10px] font-black uppercase tracking-[.12em] text-primary">{t.name}</p>
            <ul className="divide-y divide-white/[0.06]">
              {t.rows.map((r) => (
                <li key={r.pid} className="flex items-start justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-white">{r.name}{r.gkSecs > 0 && <span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-black text-white/60">GK {minsLabel(r.gkSecs)}</span>}{r.sentOff && <span className="ml-1.5 text-[10px] font-black text-rose-300">Sent off</span>}</p>
                    <p className="text-[11px] text-white/40">{r.spells} {r.spells === 1 ? "spell" : "spells"} · {spellsLabel(r.list, finished)}</p>
                  </div>
                  <span className="shrink-0 font-heading text-base tabular-nums text-white">{minsLabel(r.secs)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
