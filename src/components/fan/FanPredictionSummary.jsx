import React from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Target, Trophy, Flame, ChevronRight, Star } from "lucide-react";

const safe = (p, fb) => p.catch(() => fb);

const LEVELS = [
  { name: "Rookie Fan", color: "text-gray-400", bg: "bg-gray-400/10", min: 0 },
  { name: "True Supporter", color: "text-blue-400", bg: "bg-blue-400/10", min: 100 },
  { name: "Ultra", color: "text-purple-400", bg: "bg-purple-400/10", min: 300 },
  { name: "Legend", color: "text-yellow-400", bg: "bg-yellow-400/10", min: 700 },
  { name: "Prophet", color: "text-primary", bg: "bg-primary/10", min: 1500 },
];

function getNextLevel(points) {
  const current = [...LEVELS].reverse().find(l => points >= l.min) || LEVELS[0];
  const idx = LEVELS.findIndex(l => l.name === current.name);
  const next = LEVELS[idx + 1];
  return { current, next };
}

export default function FanPredictionSummary({ userId }) {
  const { data: profile = null } = useQuery({
    queryKey: ["fan-profile-summary", userId],
    queryFn: async () => {
      if (!userId) return null;
      const r = await safe(skor.entities.FanProfile.filter({ user_id: userId }), []);
      return r?.[0] ?? null;
    },
    enabled: !!userId,
    staleTime: 60000,
    gcTime: 300000,
    refetchOnWindowFocus: false,
  });

  const { data: leaderboard = [] } = useQuery({
    queryKey: ["fan-leaderboard-global"],
    queryFn: async () => {
      const r = await safe(skor.entities.FanLeaderboard.filter({ scope: "global" }, "-points", 100), []);
      return r ?? [];
    },
    staleTime: 60000,
    gcTime: 300000,
    refetchOnWindowFocus: false,
  });

  if (!profile) return null;

  const points = profile.points || 0;
  const total = profile.total_predictions || 0;
  const correct = profile.correct_predictions || 0;
  const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
  const rank = leaderboard.findIndex(e => e.user_id === userId) + 1;
  const { current: lvl, next } = getNextLevel(points);
  const progressPct = next ? Math.min(100, Math.round(((points - lvl.min) / (next.min - lvl.min)) * 100)) : 100;

  return (
    <Card className="border border-border bg-card">
      <CardContent className="p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-heading text-lg flex items-center gap-2">
            <Target className="w-4 h-4 text-primary" /> PREDICTION STATS
          </h3>
          <Link to="/predict">
            <Button size="sm" variant="outline" className="text-xs gap-1">
              Predict <ChevronRight className="w-3 h-3" />
            </Button>
          </Link>
        </div>

        {/* Level badge */}
        <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium mb-4 ${lvl.bg} ${lvl.color}`}>
          <Star className="w-3.5 h-3.5" /> {lvl.name}
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-3 gap-3 mb-4">
          <div className="text-center p-3 rounded-xl bg-secondary/50">
            <p className="font-heading text-2xl text-primary">{points}</p>
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Points</p>
          </div>
          <div className="text-center p-3 rounded-xl bg-secondary/50">
            <p className="font-heading text-2xl">{accuracy}%</p>
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Accuracy</p>
          </div>
          <div className="text-center p-3 rounded-xl bg-secondary/50">
            <p className="font-heading text-2xl">{rank > 0 ? `#${rank}` : "—"}</p>
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Rank</p>
          </div>
        </div>

        {/* Streak */}
        {profile.current_streak > 1 && (
          <div className="flex items-center gap-2 mb-4 px-3 py-2 rounded-lg bg-orange-500/10 border border-orange-500/20">
            <Flame className="w-4 h-4 text-orange-400" />
            <span className="text-sm text-orange-400 font-medium">{profile.current_streak} correct predictions in a row!</span>
          </div>
        )}

        {/* Level progress */}
        {next && (
          <div>
            <div className="flex justify-between text-xs text-muted-foreground mb-1">
              <span>{lvl.name}</span>
              <span>{next.name} at {next.min} pts</span>
            </div>
            <div className="h-2 rounded-full bg-secondary overflow-hidden">
              <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${progressPct}%` }} />
            </div>
            <p className="text-xs text-muted-foreground mt-1">{next.min - points} points to next level</p>
          </div>
        )}
        {!next && (
          <div className="text-center py-2">
            <Badge className="bg-primary/20 text-primary border-0">
              <Trophy className="w-3 h-3 mr-1" /> Max Level Reached!
            </Badge>
          </div>
        )}

        <div className="mt-4 pt-4 border-t border-border flex justify-between text-xs text-muted-foreground">
          <span>{total} total predictions</span>
          <span>{correct} correct</span>
          <Link to="/fan-leaderboard" className="text-primary hover:underline flex items-center gap-1">
            Leaderboard <ChevronRight className="w-3 h-3" />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}