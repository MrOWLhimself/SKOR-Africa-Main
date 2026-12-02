import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { PartyPopper, Trophy, X } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { getMyPredictionResults } from "@/lib/predictions";
import { renderAwardCard } from "@/lib/shareCards";
import { ShareImageButton } from "@/components/engagement/EngagementBits";

// Shows a congratulations pop-up once for each prediction that earned points since the fan last saw one.
// The first time it runs on a device it only celebrates results from the last 2 days, so nobody gets a backlog.
const SEEN_KEY = "skor_prediction_results_seen_v1";
const readSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "null"); } catch { return null; } };
const writeSeen = (ids) => { try { localStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(-300))); } catch { /* private mode */ } };

export default function PredictionResultCelebration() {
  const { user } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const { data: results = [] } = useQuery({
    queryKey: ["my-prediction-results", user?.id],
    queryFn: () => getMyPredictionResults(14),
    enabled: !!user?.id,
    staleTime: 60000,
    refetchInterval: 180000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const fresh = useMemo(() => {
    const seen = readSeen();
    const twoDays = Date.now() - 2 * 86400000;
    return results.filter((r) => Number(r.points) > 0 && (seen ? !seen.includes(r.id) : new Date(r.scored_at).getTime() > twoDays));
  }, [results]);
  useEffect(() => { if (readSeen() === null && results.length) writeSeen(results.filter((r) => !fresh.includes(r)).map((r) => r.id)); }, [results, fresh]);
  useEffect(() => { if (fresh.length) setDismissed(false); }, [fresh.length]);
  if (!user?.id || !fresh.length || dismissed) return null;

  const close = () => { writeSeen([...(readSeen() || []), ...results.map((r) => r.id)]); setDismissed(true); };
  const best = [...fresh].sort((a, b) => Number(b.points) - Number(a.points))[0];
  const total = fresh.reduce((sum, r) => sum + Number(r.points || 0), 0);
  const headline = best.exact ? "Exact score!" : "You called it!";
  const shareImage = () => renderAwardCard({
    competition: best.competition || "SKOR Predict",
    award: best.exact ? "Exact score called" : "Prediction won",
    name: `${best.home} ${best.home_score}-${best.away_score} ${best.away}`,
    team: `My pick: ${best.picked_home}-${best.picked_away}`,
    line: `+${best.points} points on SKOR Predict`,
  });

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="pred-win-title" className="fixed inset-0 z-[90] grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onClick={close}>
      <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-[#BFFE00]/30 bg-[#0B110D] p-6 text-center text-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(191,254,0,.22),transparent_60%)]" />
        <button type="button" onClick={close} aria-label="Close" className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full text-white/60 hover:text-white"><X className="h-5 w-5" /></button>
        <div className="relative">
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#BFFE00] text-black"><PartyPopper className="h-8 w-8" /></span>
          <p className="mt-4 text-xs font-black uppercase tracking-[.2em] text-[#BFFE00]">Congratulations</p>
          <h2 id="pred-win-title" className="mt-1 font-heading text-4xl leading-none">{headline}</h2>
          <p className="mt-3 text-sm text-white/75">{best.home} <b className="text-white">{best.home_score}-{best.away_score}</b> {best.away}</p>
          <p className="text-sm text-white/60">You picked {best.picked_home}-{best.picked_away}</p>
          <p className="mt-4 text-5xl font-black text-[#BFFE00]">+{total}<span className="ml-1 text-base font-bold text-white/70">pts</span></p>
          {fresh.length > 1 && (
            <ul className="mt-4 space-y-1 text-left text-sm">
              {fresh.slice(0, 5).map((r) => <li key={r.id} className="flex justify-between gap-3 rounded-lg bg-white/[.05] px-3 py-2"><span className="truncate">{r.home} {r.home_score}-{r.away_score} {r.away}</span><b className="shrink-0 text-[#BFFE00]">+{r.points}</b></li>)}
            </ul>
          )}
          <div className="mt-5 grid gap-2">
            <ShareImageButton label="Share my win" render={shareImage} title="I called it on SKOR Predict" url={`${window.location.origin}/predict`} filename="skor-prediction-win.png" className="!min-h-11 !border-[#BFFE00]/40 !text-sm" />
            <Link to="/predict?tab=leaderboard" onClick={close} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#BFFE00] text-sm font-black text-black"><Trophy className="h-4 w-4" />See the leaderboard</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
