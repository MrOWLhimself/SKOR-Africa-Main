import {footballGoalSummary} from '@/lib/footballResults';
import { completedMatch } from "@/lib/competitionWorkspace";
import React, { useMemo } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend
} from "recharts";
import { Trophy, Target, TrendingUp, Zap } from "lucide-react";

const COLORS = ["#BFFE00", "#22c55e", "#3b82f6", "#f59e0b", "#ec4899", "#a855f7"];

export default function TournamentInsightsDashboard({ standings, players, matches }) {
  const completedMatches = useMemo(() => matches.filter(completedMatch), [matches]);

  // Top 8 scorers
  const topScorers = useMemo(() =>
    [...players]
      .filter(p => (p.goals || 0) > 0)
      .sort((a, b) => (b.goals || 0) - (a.goals || 0))
      .slice(0, 8),
    [players]
  );

  // Standing chart data (top 8 by points)
  const standingsData = useMemo(() =>
    [...standings]
      .sort((a, b) => (b.points || 0) - (a.points || 0))
      .slice(0, 8)
      .map(s => ({
        name: s.team_name?.split(" ").slice(0, 2).join(" ") || "?",
        pts: s.points || 0,
        gf: s.goals_for || 0,
        ga: s.goals_against || 0,
      })),
    [standings]
  );

  // Win rate pie data per team (top 6 by matches played)
  const winRateData = useMemo(() => {
    const teamMap = {};
    completedMatches.forEach(m => {
      const homeWin = (m.home_score || 0) > (m.away_score || 0);
      const awayWin = (m.away_score || 0) > (m.home_score || 0);

      if (!teamMap[m.home_team_name]) teamMap[m.home_team_name] = { w: 0, d: 0, l: 0 };
      if (!teamMap[m.away_team_name]) teamMap[m.away_team_name] = { w: 0, d: 0, l: 0 };

      if (homeWin) { teamMap[m.home_team_name].w++; teamMap[m.away_team_name].l++; }
      else if (awayWin) { teamMap[m.away_team_name].w++; teamMap[m.home_team_name].l++; }
      else { teamMap[m.home_team_name].d++; teamMap[m.away_team_name].d++; }
    });

    return Object.entries(teamMap)
      .map(([name, r]) => ({ name: name.split(" ").slice(0, 2).join(" "), wins: r.w, draws: r.d, losses: r.l }))
      .sort((a, b) => (b.wins + b.draws + b.losses) - (a.wins + a.draws + a.losses))
      .slice(0, 6);
  }, [completedMatches]);

  const totalGoals = footballGoalSummary(matches).playedGoals;
  const avgGoals = footballGoalSummary(matches).playedMatches > 0 ? (totalGoals / Math.max(1, footballGoalSummary(matches).playedMatches)).toFixed(1) : "—";

  const kpis = [
    ...(footballGoalSummary(matches).awardedMatches ? [{label:"Walkover Awards",value:footballGoalSummary(matches).awardedMatches,icon:Zap,color:"#f59e0b"},{label:"Awarded Goals",value:footballGoalSummary(matches).awardedGoals,icon:Target,color:"#f59e0b"}]:[]),
    { label: "Matches Played", value: footballGoalSummary(matches).playedMatches, icon: Zap, color: "#BFFE00" },
    { label: "Played Goals", value: totalGoals, icon: Target, color: "#22c55e" },
    { label: "Avg Goals/Match", value: avgGoals, icon: TrendingUp, color: "#3b82f6" },
    { label: "Top Scorer Goals", value: topScorers[0]?.goals || 0, icon: Trophy, color: "#f59e0b" },
  ];

  if (completedMatches.length === 0 && standings.length === 0) return null;

  return (
    <div className="mb-8 space-y-5">
      <div className="flex items-center gap-2 mb-1">
        <TrendingUp className="w-4 h-4 text-primary" />
        <p className="text-xs font-extrabold uppercase tracking-widest text-primary">Live Tournament Insights</p>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {kpis.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="rounded-xl border border-border/50 bg-card p-3 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: `${color}18` }}>
              <Icon className="w-4 h-4" style={{ color }} />
            </div>
            <div>
              <p className="font-heading text-2xl leading-none">{value}</p>
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider mt-0.5">{label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid sm:grid-cols-2 gap-5">
        {/* Standings chart */}
        {standingsData.length > 0 && (
          <div className="rounded-xl border border-border/50 bg-card p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">Points Table</p>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={standingsData} barSize={14}>
                <XAxis dataKey="name" tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis hide />
                <Tooltip
                  contentStyle={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "#fff", fontSize: 12 }}
                  cursor={{ fill: "rgba(191,254,0,0.05)" }}
                />
                <Bar dataKey="pts" fill="#BFFE00" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Top scorers chart */}
        {topScorers.length > 0 && (
          <div className="rounded-xl border border-border/50 bg-card p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">Top Scorers</p>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={topScorers.map(p => ({ name: p.display_name?.split(" ")[0] || "?", goals: p.goals || 0 }))} barSize={14} layout="vertical">
                <XAxis type="number" hide />
                <YAxis dataKey="name" type="category" tick={{ fill: "rgba(255,255,255,0.5)", fontSize: 10 }} axisLine={false} tickLine={false} width={64} />
                <Tooltip
                  contentStyle={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "#fff", fontSize: 12 }}
                  cursor={{ fill: "rgba(191,254,0,0.05)" }}
                />
                <Bar dataKey="goals" fill="#22c55e" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Win rate chart */}
        {winRateData.length > 0 && (
          <div className="rounded-xl border border-border/50 bg-card p-4 sm:col-span-2">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">Win / Draw / Loss per Team</p>
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={winRateData} barSize={12}>
                <XAxis dataKey="name" tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis hide />
                <Tooltip
                  contentStyle={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8, color: "#fff", fontSize: 12 }}
                  cursor={{ fill: "rgba(191,254,0,0.05)" }}
                />
                <Legend wrapperStyle={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }} />
                <Bar dataKey="wins" name="Wins" fill="#BFFE00" stackId="a" />
                <Bar dataKey="draws" name="Draws" fill="#3b82f6" stackId="a" />
                <Bar dataKey="losses" name="Losses" fill="#ef4444" stackId="a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}