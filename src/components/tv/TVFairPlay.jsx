import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";

/** Public fair-play table: team discipline ranking (yellow 1 point, red 3). Lower is better. */
export default function TVFairPlay({ tournamentId }) {
  const { data = [], isLoading } = useQuery({
    queryKey: ["fair-play", tournamentId], enabled: !!tournamentId, staleTime: 60000,
    queryFn: async () => { const { data: d, error } = await supabase.rpc("skor_fair_play_table", { p_tournament_id: tournamentId }); if (error) throw error; return d || []; },
  });
  if (isLoading) return <div className="grid place-items-center py-16"><Loader2 className="h-6 w-6 animate-spin text-[#BFFE00]" /></div>;
  if (!data.length) return <p className="py-14 text-center text-white/35">No teams yet.</p>;
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[.03] p-4 sm:p-5">
      <div className="flex items-center gap-3"><div className="rounded-xl bg-[#BFFE00]/10 p-2.5"><ShieldCheck className="h-5 w-5 text-[#BFFE00]" /></div>
        <div><h2 className="text-xl font-black">Fair play table</h2><p className="text-xs text-white/45">Fewest cards at the top. Yellow card 1 point, red card 3 points.</p></div></div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wider text-white/40"><th className="w-8 py-2">#</th><th>Team</th><th className="text-center">P</th><th className="text-center">Yellow</th><th className="text-center">Red</th><th className="text-right">Pts</th></tr></thead>
          <tbody className="divide-y divide-white/[.06]">{data.map((t, i) => (
            <tr key={t.team_id}>
              <td className="py-2.5 text-white/40">{i + 1}</td>
              <td className="py-2.5"><span className="flex items-center gap-2 font-bold">{t.logo ? <img src={t.logo} alt="" className="h-6 w-6 rounded-full object-cover" loading="lazy" /> : <span className="grid h-6 w-6 place-items-center rounded-full bg-white/10 text-[10px] font-black">{String(t.team || "?").slice(0, 2).toUpperCase()}</span>}{t.team}</span></td>
              <td className="text-center text-white/60">{t.played}</td>
              <td className="text-center"><span className="mr-1 inline-block h-3.5 w-2.5 rounded-[2px] bg-yellow-400 align-middle" />{t.yellow}</td>
              <td className="text-center"><span className="mr-1 inline-block h-3.5 w-2.5 rounded-[2px] bg-red-500 align-middle" />{t.red}</td>
              <td className={`text-right font-black ${i === 0 ? "text-[#BFFE00]" : ""}`}>{t.points}</td>
            </tr>))}</tbody>
        </table>
      </div>
    </section>
  );
}
