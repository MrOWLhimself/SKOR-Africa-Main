import React from "react";
import { Link } from "react-router-dom";
import { Target } from "lucide-react";
import { canPredictMatch } from '@/lib/predictionEligibility';
export { canPredictMatch } from '@/lib/predictionEligibility';

export default function PredictionButton({ match, compact = false, className = "" }) {
  if (!match?.id || !canPredictMatch(match)) return null;
  return (
    <Link
      to={match.sport && match.sport.toLowerCase()!=="football" ? `/predict/sports?kind=match&id=${encodeURIComponent(match.id)}` : `/predict?match=${encodeURIComponent(match.id)}${match.waug_event_id?'&games=waug-2026':''}`}
      onClick={event => event.stopPropagation()}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 transition-colors ${compact ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs"} ${className}`}
    >
      <Target className={compact ? "w-3 h-3" : "w-3.5 h-3.5"} />
      Predict
    </Link>
  );
}
