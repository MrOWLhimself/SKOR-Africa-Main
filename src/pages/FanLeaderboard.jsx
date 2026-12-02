import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Trophy, Zap, Target, Flame, Medal, Crown } from "lucide-react";

const safe = (p, fb = []) => p.catch(() => fb);

// Monthly title badges awarded to top 3 in monthly leaderboard
const MONTHLY_TITLES = [
  { rank: 1, title: "Oracle of the Month", emoji: "🔮", color: "text-yellow-400", bg: "bg-yellow-400/10 border-yellow-400/30" },
  { rank: 2, title: "Tactical Genius", emoji: "🧠", color: "text-purple-400", bg: "bg-purple-400/10 border-purple-400/30" },
  { rank: 3, title: "Sharp Shooter", emoji: "🎯", color: "text-blue-400", bg: "bg-blue-400/10 border-blue-400/30" },
];

function MonthlyTitleBadge({ rank }) {
  const title = MONTHLY_TITLES.find(t => t.rank === rank);
  if (!title) return null;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${title.bg} ${title.color}`}>
      {title.emoji} {title.title}
    </span>
  );
}

const LEVELS = [
  { name: "Rookie Fan", color: "text-gray-400", bg: "bg-gray-400/10" },
  { name: "True Supporter", color: "text-blue-400", bg: "bg-blue-400/10" },
  { name: "Ultra", color: "text-purple-400", bg: "bg-purple-400/10" },
  { name: "Legend", color: "text-yellow-400", bg: "bg-yellow-400/10" },
  { name: "Prophet", color: "text-primary", bg: "bg-primary/10" },
];

function levelStyle(level) {
  return LEVELS.find(l => l.name === level) || LEVELS[0];
}

function RankBadge({ rank }) {
  if (rank === 1) return <span className="text-yellow-400 font-bold text-lg">🥇</span>;
  if (rank === 2) return <span className="text-gray-300 font-bold text-lg">🥈</span>;
  if (rank === 3) return <span className="text-amber-600 font-bold text-lg">🥉</span>;
  return <span className="text-muted-foreground font-bold text-sm w-6 text-center">{rank}</span>;
}

export default function FanLeaderboard() {
  const { user } = useAuth();
  const [scope, setScope] = useState("global");

  const { data: entries = [], isLoading } = useQuery({
    queryKey: ["fan-leaderboard", scope],
    queryFn: () => safe(skor.entities.FanLeaderboard.filter({ scope }, "-points", 50)),
  });

  const { data: myProfile = null } = useQuery({
    queryKey: ["fan-profile", user?.id],
    queryFn: async () => {
      const results = await skor.entities.FanProfile.filter({ user_id: user.id }).catch(() => []);
      return results?.[0] ?? null;
    },
    enabled: !!user,
  });

  const myRank = myProfile ? entries.findIndex(e => e.user_id === user?.id) + 1 : null;
  const currentMonth = new Date().toLocaleString("en-GB", { month: "long", year: "numeric" });

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex items-center gap-3 mb-8">
        <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
          <Trophy className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="font-heading text-4xl leading-none">FAN LEADERBOARD</h1>
          <p className="text-muted-foreground text-sm">Top predictors across African football</p>
        </div>
      </div>

      {/* My stats */}
      {myProfile && (
        <Card className="border border-primary/30 bg-primary/5 mb-6">
          <CardContent className="p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center font-bold text-primary">
              {(myProfile.display_name || user?.full_name || "?")[0]?.toUpperCase()}
            </div>
            <div className="flex-1">
              <p className="font-semibold text-sm">{myProfile.display_name || user?.full_name}</p>
              <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${levelStyle(myProfile.supporter_level).bg} ${levelStyle(myProfile.supporter_level).color}`}>
                {myProfile.supporter_level || "Rookie Fan"}
              </div>
            </div>
            <div className="text-right">
              <p className="font-heading text-2xl text-primary">{myProfile.points || 0}</p>
              <p className="text-xs text-muted-foreground">points</p>
            </div>
            {myRank > 0 && (
              <div className="text-right pl-3 border-l border-border">
                <p className="font-heading text-2xl">#{myRank}</p>
                <p className="text-xs text-muted-foreground">rank</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Monthly title winners banner */}
      {scope === "monthly" && entries.length >= 3 && (
        <div className="mb-6 p-4 rounded-2xl bg-gradient-to-br from-yellow-400/5 via-card to-purple-400/5 border border-yellow-400/20">
          <div className="flex items-center gap-2 mb-3">
            <Crown className="w-4 h-4 text-yellow-400" />
            <p className="font-heading text-sm">{currentMonth.toUpperCase()} TITLE HOLDERS</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            {entries.slice(0, 3).map((entry, i) => (
              <div key={entry.id} className="flex items-center gap-2 flex-1">
                <span className="text-lg">{MONTHLY_TITLES[i].emoji}</span>
                <div>
                  <p className="text-xs font-semibold">{entry.display_name}</p>
                  <p className={`text-[10px] font-medium ${MONTHLY_TITLES[i].color}`}>{MONTHLY_TITLES[i].title}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Scope tabs */}
      <div className="flex gap-2 mb-6 border-b border-border">
        {[
          { key: "global", label: "All Time" },
          { key: "weekly", label: "This Week" },
          { key: "monthly", label: "This Month" },
        ].map(({ key, label }) => (
          <button key={key} onClick={() => setScope(key)}
            className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${scope === key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            {label}
          </button>
        ))}
      </div>

      {/* Leaderboard list */}
      {isLoading && <p className="text-center text-muted-foreground py-12">Loading rankings...</p>}

      {!isLoading && entries.length === 0 && (
        <div className="text-center py-20 text-muted-foreground">
          <Medal className="w-12 h-12 mx-auto mb-4 opacity-20" />
          <p className="text-lg font-medium mb-2">No rankings yet</p>
          <p className="text-sm mb-6">Be the first to make predictions and claim the top spot!</p>
          <Button asChild><Link to="/predict">Start Predicting</Link></Button>
        </div>
      )}

      <div className="space-y-2">
        {entries.map((entry, i) => {
          const rank = i + 1;
          const lvl = levelStyle(entry.supporter_level);
          const isMe = entry.user_id === user?.id;
          return (
            <Card key={entry.id} className={`border transition-all ${isMe ? "border-primary/40 bg-primary/5" : "border-border"}`}>
              <CardContent className="p-4 flex items-center gap-4">
                <div className="w-8 text-center shrink-0">
                  <RankBadge rank={rank} />
                </div>
                <div className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center font-bold text-sm shrink-0">
                  {(entry.display_name || "?")[0]?.toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-sm truncate">{entry.display_name || "Anonymous"}</p>
                    {isMe && <Badge className="text-[10px] bg-primary/20 text-primary border-0 shrink-0">You</Badge>}
                    {scope === "monthly" && rank <= 3 && <MonthlyTitleBadge rank={rank} />}
                  </div>
                  <div className="flex items-center gap-3 mt-0.5">
                    <span className={`text-[10px] font-medium ${lvl.color}`}>{entry.supporter_level || entry.tier || "Rookie Fan"}</span>
                    {entry.current_streak > 1 && (
                      <span className="text-[10px] text-orange-400 flex items-center gap-0.5">
                        <Flame className="w-3 h-3" />{entry.current_streak ?? entry.streak ?? 0} streak
                      </span>
                    )}
                    {entry.accuracy_pct > 0 && (
                      <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
                        <Target className="w-3 h-3" />{entry.accuracy_pct}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-heading text-xl text-primary">{entry.points ?? entry.total_points ?? 0}</p>
                  <p className="text-[10px] text-muted-foreground">{entry.correct_predictions || 0} correct</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* CTA */}
      {!user && (
        <div className="mt-10 p-5 rounded-2xl bg-card border border-border text-center">
          <p className="font-heading text-xl mb-2">JOIN THE COMPETITION</p>
          <p className="text-sm text-muted-foreground mb-4">Sign in and start predicting to appear on the leaderboard</p>
          <Button asChild><Link to="/login">Sign In to Predict</Link></Button>
        </div>
      )}

      <div className="mt-6 text-center">
        <Link to="/predict" className="text-primary text-sm font-medium hover:underline flex items-center justify-center gap-1">
          <Zap className="w-4 h-4" /> Make Predictions
        </Link>
      </div>
    </div>
  );
}