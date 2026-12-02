import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { skor } from '@/api/skorClient';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Radio, Trophy, Clock, CheckCircle2, TrendingUp, Users } from 'lucide-react';
import PredictionButton from '@/components/fan/PredictionButton';

const safe = (p, f = []) => p.catch(() => f);
const today = new Date().toISOString().slice(0, 10);

function MatchCard({ match, showScore = false }) {
  const isLive = match.status === "Live";
  return (
    <div className="group flex items-center justify-between gap-3 p-3 rounded-xl bg-secondary hover:bg-secondary/80 transition-colors">
      <Link to={`/matches/${match.id}`} className="flex items-center justify-between flex-1 min-w-0">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          {isLive && (
            <span className="flex items-center gap-1 text-[10px] font-black text-red-400 uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" /> LIVE
            </span>
          )}
          <span className="text-xs text-muted-foreground truncate">{match.round_name || match.stage || "Match"}</span>
        </div>
        <p className="text-sm font-semibold truncate">{match.home_team_name} vs {match.away_team_name}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{match.venue || ""}</p>
      </div>
      <div className="text-right shrink-0 ml-3">
        {showScore ? (
          <p className="font-heading text-xl text-primary">{match.home_score ?? 0} : {match.away_score ?? 0}</p>
        ) : (
          <p className="text-sm font-bold text-muted-foreground">{match.match_time || "TBA"}</p>
        )}
        <p className="text-xs text-muted-foreground">{match.match_date || ""}</p>
      </div>
      </Link>
      {!showScore && <PredictionButton match={match} compact />}
    </div>
  );
}

export default function FootballCommand() {
  const { data: liveMatches = [] } = useQuery({
    queryKey: ['fc-live'],
    queryFn: () => safe(skor.entities.Match.filter({ status: "Live" }, "-match_date", 50), []),
    refetchInterval: 15000,
  });

  const { data: scheduledMatches = [] } = useQuery({
    queryKey: ['fc-scheduled'],
    queryFn: () => safe(skor.entities.Match.filter({ status: "Scheduled" }, "match_date", 100), []),
    refetchInterval: 60000,
  });

  const { data: completedMatches = [] } = useQuery({
    queryKey: ['fc-completed'],
    queryFn: () => safe(skor.entities.Match.filter({ status: "Completed" }, "-match_date", 30), []),
  });

  const { data: topScorers = [] } = useQuery({
    queryKey: ['fc-scorers'],
    queryFn: () => safe(skor.entities.PlayerProfile.list('-career_goals', 10), []),
  });

  const todayFixtures = useMemo(() =>
    scheduledMatches.filter(m => m.match_date === today),
    [scheduledMatches]
  );

  const upcomingFixtures = useMemo(() =>
    scheduledMatches.filter(m => m.match_date !== today).slice(0, 8),
    [scheduledMatches]
  );

  const recentResults = completedMatches.slice(0, 10);

  return (
    <div className="max-w-7xl mx-auto px-4 py-10 space-y-8">
      {/* Hero */}
      <div className="max-w-3xl">
        <p className="mb-2 text-sm font-bold uppercase tracking-widest text-primary">Live Football Hub</p>
        <h1 className="font-heading text-5xl sm:text-7xl leading-none">SKÔR COMMAND</h1>
        <p className="mt-4 text-muted-foreground">Live scores, today's fixtures, recent results and top goal scorers across all competitions.</p>
      </div>

      {/* Live Matches */}
      {liveMatches.length > 0 && (
        <section>
          <div className="flex items-center gap-2 mb-4">
            <Radio className="w-5 h-5 text-red-400 animate-pulse" />
            <h2 className="font-heading text-2xl">LIVE NOW</h2>
            <Badge className="bg-red-500/15 text-red-400 border-red-500/30">{liveMatches.length} live</Badge>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {liveMatches.map(m => <MatchCard key={m.id} match={m} showScore />)}
          </div>
        </section>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Today's Fixtures */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="font-heading text-xl flex items-center gap-2">
                <Clock className="w-5 h-5 text-primary" /> TODAY'S FIXTURES
                {todayFixtures.length > 0 && <Badge variant="outline">{todayFixtures.length}</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {todayFixtures.length > 0 ? (
                todayFixtures.map(m => <MatchCard key={m.id} match={m} />)
              ) : (
                <p className="text-muted-foreground text-sm py-4 text-center">No fixtures scheduled for today</p>
              )}
            </CardContent>
          </Card>

          {upcomingFixtures.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="font-heading text-xl flex items-center gap-2">
                  <Clock className="w-5 h-5 text-muted-foreground" /> UPCOMING FIXTURES
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {upcomingFixtures.map(m => <MatchCard key={m.id} match={m} />)}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="font-heading text-xl flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-green-400" /> RECENT RESULTS
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {recentResults.length > 0 ? (
                recentResults.map(m => <MatchCard key={m.id} match={m} showScore />)
              ) : (
                <p className="text-muted-foreground text-sm py-4 text-center">No recent results</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Top Scorers */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="font-heading text-xl flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-primary" /> TOP SCORERS
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {topScorers.filter(p => (p.career_goals || 0) > 0).slice(0, 10).map((p, i) => (
                <Link
                  key={p.id}
                  to={`/player?id=${p.id}`}
                  className="flex items-center justify-between p-2 rounded-lg hover:bg-secondary transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground w-5">{i + 1}.</span>
                    <div className="w-8 h-8 rounded-full bg-primary/10 overflow-hidden flex items-center justify-center shrink-0">
                      {p.photo_url ? (
                        <img src={p.photo_url} alt={p.full_name} className="w-full h-full object-cover" />
                      ) : (
                        <Users className="w-4 h-4 text-primary" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-medium leading-tight">{p.full_name}</p>
                      <p className="text-xs text-muted-foreground">{p.primary_position || "Player"}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-heading text-xl text-primary">{p.career_goals || 0}</p>
                    <p className="text-xs text-muted-foreground">goals</p>
                  </div>
                </Link>
              ))}
              {topScorers.filter(p => (p.career_goals || 0) > 0).length === 0 && (
                <p className="text-muted-foreground text-sm py-4 text-center">No scorer data yet</p>
              )}
            </CardContent>
          </Card>

          {/* Quick Nav */}
          <Card>
            <CardHeader><CardTitle className="font-heading text-lg">NAVIGATE</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {[
                { label: "Match Centre", to: "/match-centre", icon: Radio },
                { label: "Competitions", to: "/discover", icon: Trophy },
                { label: "Player Rankings", to: "/rankings", icon: TrendingUp },
                { label: "Scout Dashboard", to: "/scout-dashboard", icon: Users },
              ].map(({ label, to, icon: Icon }) => (
                <Button key={to} asChild variant="outline" className="w-full justify-start gap-2">
                  <Link to={to}><Icon className="w-4 h-4" /> {label}</Link>
                </Button>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
