import React from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

const LABEL = { quarter: "Q", set: "S", game: "G", half: "H", period: "P", overtime: "OT" };

/** Score by quarter / set / game for non-football matches (from the Games record or the sport engine). */
export default function PeriodScoreTable({ matchId, className = "" }) {
  const { data } = useQuery({
    queryKey: ["match-period-scores", matchId], enabled: !!matchId, staleTime: 60000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_match_period_scores", { p_match_id: matchId }); if (error) throw error; return data; },
  });
  const units = data?.units || [];
  if (!units.length) return null;
  const head = (u, i) => {
    const t = String(u.type || "period").toLowerCase();
    if (t === "quarter" && u.n > 4) return u.n === 5 ? "OT" : `OT${u.n - 4}`;
    return `${LABEL[t] || "P"}${u.n ?? i + 1}`;
  };
  const isSets = units.some((u) => ["set", "game"].includes(String(u.type).toLowerCase()));
  const won = (u, side) => Number(u[side]) > Number(u[side === "home" ? "away" : "home"]);
  const title = isSets ? "Set scores" : "Score by quarter";
  const rows = [["home", data.home_name, data.home_total], ["away", data.away_name, data.away_total]];
  return (
    <section className={`rounded-2xl border border-border bg-card p-4 ${className}`}>
      <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">{title}</h3>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[320px] text-sm tabular-nums">
          <thead><tr className="text-[11px] uppercase tracking-wider text-muted-foreground"><th className="py-1.5 pr-3 text-left font-bold">Team</th>{units.map((u, i) => <th key={i} className="px-2 py-1.5 text-center font-bold">{head(u, i)}</th>)}<th className="py-1.5 pl-3 text-right font-black text-foreground">{isSets ? "Sets" : "Total"}</th></tr></thead>
          <tbody>
            {rows.map(([side, name, total]) => (
              <tr key={side} className="border-t border-border/60">
                <td className="max-w-[160px] truncate py-2 pr-3 font-semibold">{name}</td>
                {units.map((u, i) => <td key={i} className={`px-2 py-2 text-center ${isSets && won(u, side) ? "font-black text-primary" : ""}`}>{u[side] ?? "–"}</td>)}
                <td className="py-2 pl-3 text-right font-heading text-lg">{total ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
