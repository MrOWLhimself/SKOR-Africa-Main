import React from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { MATCH_STATUS, normalizeStatus } from "./matchCentreUtils";

export default function MatchStatusPill({ status, className, awarded = "" }) {
  const normalized = normalizeStatus(status);
  const styles = {
    [MATCH_STATUS.LIVE]: "bg-red-500/15 text-red-400 border-red-500/30 animate-pulse",
    [MATCH_STATUS.COMPLETED]: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    [MATCH_STATUS.POSTPONED]: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    [MATCH_STATUS.CANCELLED]: "bg-muted text-muted-foreground border-border",
    [MATCH_STATUS.SCHEDULED]: "bg-primary/10 text-primary border-primary/30",
  };

  return (
    <Badge variant="outline" title={awarded && normalized === MATCH_STATUS.COMPLETED ? "Result awarded by the organiser" : undefined} className={cn("rounded-full px-2.5 py-1 text-[11px] uppercase tracking-wide", styles[normalized] || styles[MATCH_STATUS.SCHEDULED], className)}>
      {normalized === MATCH_STATUS.LIVE ? "● Live" : normalized === MATCH_STATUS.COMPLETED && awarded ? awarded : normalized}
    </Badge>
  );
}
