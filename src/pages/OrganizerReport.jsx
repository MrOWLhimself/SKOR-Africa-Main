import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { Link } from "react-router-dom";
import { ChevronLeft, Trophy, Users, DollarSign, Calendar, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";

const safe = (p, f = []) => p.catch(() => f);

const STATUS_COLORS = {
  Draft: "bg-muted text-muted-foreground",
  Open: "bg-blue-500/20 text-blue-400",
  Live: "bg-green-500/20 text-green-400",
  Ended: "bg-yellow-500/20 text-yellow-400",
};

export default function OrganizerReport() {
  const { user } = useAuth();

  const { data: competitions = [], isLoading: loadingComps } = useQuery({
    queryKey: ["my-competitions", user?.id],
    queryFn: () => user?.id ? skor.entities.Competition.filter({ created_by: user.id }).catch(() => []) : [],
    enabled: !!user?.id,
  });

  const { data: tournaments = [], isLoading: loadingTourns } = useQuery({
    queryKey: ["my-tournaments", user?.id],
    queryFn: () => user?.id ? skor.entities.Tournament.filter({ created_by: user.id }).catch(() => []) : [],
    enabled: !!user?.id,
  });

  const allTournamentIds = tournaments.map(t => t.id);

  const { data: allTeams = [] } = useQuery({
    queryKey: ["report-teams", allTournamentIds.join(",")],
    queryFn: async () => (await Promise.all(
      allTournamentIds.slice(0, 20).map(id => safe(skor.entities.Team.filter({ tournament_id: id }), []))
    )).flat(),
    enabled: allTournamentIds.length > 0,
  });

  const { data: allRegistrations = [] } = useQuery({
    queryKey: ["report-regs", allTournamentIds.join(",")],
    queryFn: async () => (await Promise.all(
      allTournamentIds.slice(0, 20).map(id => safe(skor.entities.TeamRegistration.filter({ tournament_id: id }), []))
    )).flat(),
    enabled: allTournamentIds.length > 0,
  });

  const { data: allMatches = [] } = useQuery({
    queryKey: ["report-matches", allTournamentIds.join(",")],
    queryFn: async () => (await Promise.all(
      allTournamentIds.slice(0, 20).map(id => safe(skor.entities.Match.filter({ tournament_id: id }), []))
    )).flat(),
    enabled: allTournamentIds.length > 0,
  });

  const reportRows = useMemo(() => {
    return tournaments.map(t => {
      const teams = allTeams.filter(tm => tm.tournament_id === t.id);
      const regs = allRegistrations.filter(r => r.tournament_id === t.id);
      const matches = allMatches.filter(m => m.tournament_id === t.id);
      const completed = matches.filter(m => m.status === "Completed" || m.status === "completed").length;
      const totalPaid = regs.reduce((s, r) => s + Number(r.amount_paid || 0), 0);
      const totalDue = regs.reduce((s, r) => s + Number(r.amount_due || t.registration_fee || 0), 0);
      return { tournament: t, teams, regs, completed, totalMatches: matches.length, totalPaid, totalDue };
    });
  }, [tournaments, allTeams, allRegistrations, allMatches]);

  const totals = useMemo(() => ({
    registrations: allRegistrations.length,
    teams: allTeams.length,
    revenue: allRegistrations.reduce((s, r) => s + Number(r.amount_paid || 0), 0),
    completedMatches: allMatches.filter(m => m.status === "Completed" || m.status === "completed").length,
  }), [allTeams, allRegistrations, allMatches]);

  const isLoading = loadingComps || loadingTourns;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <button onClick={() => window.history.back()} className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
        <ChevronLeft className="w-5 h-5" />
        <span className="text-sm">Back</span>
      </button>

      <div className="mb-8">
        <p className="text-xs font-bold uppercase tracking-widest text-primary mb-1">Organizer</p>
        <h1 className="font-heading text-4xl">TOURNAMENT REPORT</h1>
        <p className="text-muted-foreground text-sm mt-1">Overview of your tournaments, registrations, and payments</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        {[
          { label: "Total Registrations", value: totals.registrations, icon: Users, color: "text-blue-400" },
          { label: "Active Teams", value: totals.teams, icon: Trophy, color: "text-primary" },
          { label: "Revenue Collected", value: `₦${totals.revenue.toLocaleString()}`, icon: DollarSign, color: "text-green-400" },
          { label: "Matches Played", value: totals.completedMatches, icon: CheckCircle2, color: "text-purple-400" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-card border border-border/50 rounded-xl p-4">
            <Icon className={`w-5 h-5 ${color} mb-2`} />
            <p className="font-heading text-2xl leading-none">{value}</p>
            <p className="text-xs text-muted-foreground mt-1">{label}</p>
          </div>
        ))}
      </div>

      {/* Per-tournament breakdown */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : reportRows.length === 0 ? (
        <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
          <Calendar className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-medium">No tournaments found</p>
          <p className="text-sm text-muted-foreground mt-1">Create a competition to start tracking progress</p>
        </div>
      ) : (
        <div className="space-y-4">
          <h2 className="font-heading text-xl">PER TOURNAMENT BREAKDOWN</h2>
          {reportRows.map(({ tournament: t, teams, regs, completed, totalMatches, totalPaid, totalDue }) => {
            const paidPercent = totalDue > 0 ? Math.round((totalPaid / totalDue) * 100) : 0;
            return (
              <div key={t.id} className="bg-card border border-border/50 rounded-xl p-5">
                <div className="flex items-start justify-between flex-wrap gap-3 mb-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Badge className={`text-xs ${STATUS_COLORS[t.status] || ""}`}>{t.status}</Badge>
                      <span className="text-xs text-muted-foreground">{t.sport}</span>
                    </div>
                    <h3 className="font-semibold text-lg">{t.name}</h3>
                    {t.start_date && <p className="text-xs text-muted-foreground mt-0.5">Started {t.start_date}</p>}
                  </div>
                  <Link to={`/settings?id=${t.id}`} className="text-xs text-primary font-bold hover:underline">
                    Manage →
                  </Link>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
                  {[
                    { label: "Teams Registered", value: regs.length },
                    { label: "Active Teams", value: teams.length },
                    { label: "Matches Played", value: `${completed}/${totalMatches}` },
                    { label: "Revenue", value: `₦${totalPaid.toLocaleString()}` },
                  ].map(({ label, value }) => (
                    <div key={label} className="text-center">
                      <p className="font-heading text-xl leading-none">{value}</p>
                      <p className="text-xs text-muted-foreground mt-1">{label}</p>
                    </div>
                  ))}
                </div>

                {totalDue > 0 && (
                  <div>
                    <div className="flex justify-between text-xs text-muted-foreground mb-1">
                      <span>Payment collection</span>
                      <span>{paidPercent}% (₦{totalPaid.toLocaleString()} / ₦{totalDue.toLocaleString()})</span>
                    </div>
                    <div className="h-2 bg-secondary rounded-full overflow-hidden">
                      <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${paidPercent}%` }} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}