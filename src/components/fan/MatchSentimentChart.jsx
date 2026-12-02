import React from "react";
import { useQuery } from "@tanstack/react-query";
import { getPublicMatchPredictionSentiment } from "@/lib/publicFanData";

const safe = (p, fb) => p.catch(() => fb);

export default function MatchSentimentChart({ matchId, homeTeam, awayTeam }) {
  const { data: sentiment } = useQuery({
    queryKey: ["match-sentiment", matchId],
    queryFn: () => safe(getPublicMatchPredictionSentiment(matchId), { total: 0, home: 0, draw: 0, away: 0 }),
    enabled: !!matchId,
  });

  const total = Number(sentiment?.total || 0);
  if (total === 0) return null;
  const homeWins = Number(sentiment?.home || 0);
  const draws = Number(sentiment?.draw || 0);
  const awayWins = Number(sentiment?.away || 0);

  const homePct = Math.round((homeWins / total) * 100);
  const drawPct = Math.round((draws / total) * 100);
  const awayPct = 100 - homePct - drawPct;

  return (
    <div className="mt-3 pt-3 border-t border-border/50">
      <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1">
        👥 {total} fan{total !== 1 ? "s" : ""} predicted
      </p>

      {/* Bar */}
      <div className="flex h-2 rounded-full overflow-hidden gap-px mb-2">
        {homePct > 0 && <div className="bg-primary transition-all" style={{ width: `${homePct}%` }} />}
        {drawPct > 0 && <div className="bg-muted-foreground/40 transition-all" style={{ width: `${drawPct}%` }} />}
        {awayPct > 0 && <div className="bg-blue-400/70 transition-all" style={{ width: `${awayPct}%` }} />}
      </div>

      {/* Labels */}
      <div className="flex justify-between text-[10px]">
        <span className="text-primary font-medium">{homeTeam.split(" ").slice(-1)[0]} {homePct}%</span>
        <span className="text-muted-foreground">Draw {drawPct}%</span>
        <span className="text-blue-400 font-medium">{awayPct}% {awayTeam.split(" ").slice(-1)[0]}</span>
      </div>
    </div>
  );
}
