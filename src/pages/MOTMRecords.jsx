import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Link } from "react-router-dom";
import { Star, Trophy, Search } from "lucide-react";
import { Input } from "@/components/ui/input";

export default function MOTMRecords() {
  const [q, setQ] = useState("");
  const params = new URLSearchParams(window.location.search);
  const tournamentId = params.get("tournament") || null;
  const competitionId = params.get("competition") || null;

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["public-motm-records", tournamentId, competitionId],
    queryFn: async () => {
      const { data, error } = await skor.supabase.rpc("get_motm_leaderboard", {
        p_tournament_id: tournamentId,
        p_competition_id: competitionId,
        p_limit: 500,
      });
      if (error) throw error;
      return data || [];
    },
    staleTime: 30000,
  });

  const filtered = useMemo(() => rows.filter(r => {
    const s = `${r.player_name || ""} ${r.team_name || ""}`.toLowerCase();
    return !q || s.includes(q.toLowerCase());
  }), [rows, q]);

  return <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
    <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
      <div>
        <p className="text-primary text-xs uppercase tracking-[.3em] font-bold">SKOR Records</p>
        <h1 className="font-heading text-5xl">MAN OF THE MATCH</h1>
        <p className="text-muted-foreground mt-2">Official MOTM awards derived from completed match records.</p>
      </div>
      <div className="relative w-full md:w-80"><Search className="w-4 h-4 absolute left-3 top-3 text-muted-foreground"/><Input className="pl-9" value={q} onChange={e=>setQ(e.target.value)} placeholder="Search player or team"/></div>
    </div>

    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
      <div className="rounded-2xl border border-border bg-card p-5"><Star className="text-yellow-400"/><div className="font-heading text-4xl mt-2">{rows.reduce((s,r)=>s+Number(r.motm_awards||0),0)}</div><p className="text-xs text-muted-foreground uppercase">Awards recorded</p></div>
      <div className="rounded-2xl border border-border bg-card p-5"><Trophy className="text-primary"/><div className="font-heading text-4xl mt-2">{rows.length}</div><p className="text-xs text-muted-foreground uppercase">Award winners</p></div>
      <div className="rounded-2xl border border-border bg-card p-5 col-span-2 md:col-span-1"><div className="font-heading text-4xl mt-7">{rows[0]?.motm_awards || 0}</div><p className="text-xs text-muted-foreground uppercase">Current leading total</p></div>
    </div>

    <div className="rounded-2xl border border-border bg-card overflow-hidden">
      {isLoading ? <div className="p-10 text-center text-muted-foreground">Loading MOTM records…</div> : filtered.length === 0 ? <div className="p-10 text-center text-muted-foreground">No MOTM records found.</div> : filtered.map((r,i)=><div key={`${r.tournament_id}-${r.tournament_player_id}-${r.player_name}`} className="flex items-center gap-4 p-4 border-b border-border/50 last:border-0">
        <div className="w-9 text-center font-heading text-lg">{i<3?["🥇","🥈","🥉"][i]:i+1}</div>
        <div className="flex-1 min-w-0">
          {r.profile_id ? <Link to={`/player?id=${r.profile_id}`} className="font-semibold hover:text-primary">{r.player_name}</Link> : <p className="font-semibold">{r.player_name}</p>}
          <p className="text-xs text-muted-foreground">{r.team_name || "Team not linked"}</p>
        </div>
        <div className="text-right"><div className="font-heading text-3xl text-yellow-400">{r.motm_awards}</div><div className="text-[10px] text-muted-foreground uppercase">MOTM</div></div>
      </div>)}
    </div>
  </div>;
}
