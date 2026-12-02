import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import { getPointState, supportsPoints } from "@/lib/pointScoring";
import { PointFeed, PointPlayerTable } from "@/components/matchday/PointScoreboard";
import PremiumScoreboard, { ScoreboardShareButton, modelFromPoints } from "@/components/matchday/PremiumScoreboard";
import { actionLabel } from "@/lib/pointScoring";

export const leadersOf = (state, match) => (state?.players || []).slice(0, 3).map((p) => ({ name: p.name, team: p.side === "home" ? match.home_team_name : match.away_team_name,
  line: Object.entries(p.by_type || {}).filter(([k]) => !/error|fault|handling|conduct/.test(k)).map(([k, v]) => `${actionLabel(k)} ${v}`).join(" · ") || `${p.won} points` }));

/** Public live view of a point-by-point match: scoreboard with server, rally feed and player numbers. Hidden when unused. */
export default function PointByPointLive({ match, className = "" }) {
  const live = String(match?.status || "").toLowerCase() === "live";
  const { data: state } = useQuery({
    queryKey: ["point-state", match?.id], enabled: !!match?.id && supportsPoints(match?.sport),
    queryFn: () => getPointState(match.id), refetchInterval: live ? 5000 : false, staleTime: live ? 3000 : 60000,
  });
  if (!state || !state.points) return null;
  return (
    <section className={`min-w-0 space-y-3 overflow-hidden rounded-3xl border border-border bg-card/60 p-4 ${className}`}>
      <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-primary"><Activity className="h-4 w-4" />{live ? "Live, point by point" : "Point by point"}</p>
      <PremiumScoreboard match={match} model={modelFromPoints(state)} />
      <div className="flex justify-end"><ScoreboardShareButton match={match} model={modelFromPoints(state)} leaders={leadersOf(state, match)} /></div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        {(state.recent || []).length > 0 && <div className="min-w-0"><h3 className="mb-2 text-xs font-black uppercase tracking-widest text-muted-foreground">Last rallies</h3><PointFeed match={match} state={state} limit={10} /></div>}
        {(state.players || []).length > 0 && <div className="min-w-0"><h3 className="mb-2 text-xs font-black uppercase tracking-widest text-muted-foreground">Players</h3><PointPlayerTable match={match} state={state} /></div>}
      </div>
    </section>
  );
}
