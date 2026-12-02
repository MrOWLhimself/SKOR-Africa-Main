import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { AlertCircle, CheckCircle2, Clock, Users } from "lucide-react";
import { formatCurrency } from "@/lib/constants";

const safe = (p, f = []) => p.catch(() => f);

export default function PaymentStatusDashboard({ tournamentId, registrationFee = 0, currencyCode, locale = "en" }) {
  const { data: tournamentRows = [] } = useQuery({ queryKey:["payment-dashboard-tournament",tournamentId], queryFn:()=>safe(skor.entities.Tournament.filter({id:tournamentId}),[]), enabled:!!tournamentId });
  const tournament=tournamentRows?.[0]; const money=(v)=>formatCurrency(v,currencyCode||tournament?.currency_code,locale||tournament?.locale||"en");
  const { data: teams = [], isLoading } = useQuery({
    queryKey: ["payment-dashboard-teams", tournamentId],
    queryFn: () => safe(skor.entities.Team.filter({ tournament_id: tournamentId }, "-created_date", 200), []),
    enabled: !!tournamentId,
    staleTime: 30000,
  });

  const stats = useMemo(() => {
    const total = teams.length;
    const paid = teams.filter(t => {
      const due = Number(t.amount_due ?? registrationFee);
      const p = Number(t.amount_paid ?? 0);
      return due > 0 ? p >= due : t.registration_status === "Paid";
    });
    const outstanding = teams.filter(t => {
      const due = Number(t.amount_due ?? registrationFee);
      const p = Number(t.amount_paid ?? 0);
      return due > 0 && p < due;
    });
    const partPaid = teams.filter(t => {
      const due = Number(t.amount_due ?? registrationFee);
      const p = Number(t.amount_paid ?? 0);
      return p > 0 && p < due;
    });
    const totalCollected = teams.reduce((sum, t) => sum + Number(t.amount_paid ?? 0), 0);
    const totalDue = teams.reduce((sum, t) => sum + Number(t.amount_due ?? registrationFee ?? 0), 0);
    return { total, paid: paid.length, outstanding: outstanding.length, partPaid: partPaid.length, totalCollected, totalDue };
  }, [teams, registrationFee]);

  const paidRate = stats.total ? Math.round((stats.paid / stats.total) * 100) : 0;

  if (isLoading) return (
    <div className="flex items-center justify-center py-10">
      <div className="w-6 h-6 border-2 border-border border-t-primary rounded-full animate-spin" />
    </div>
  );

  if (!teams.length) return (
    <div className="text-center py-10 text-muted-foreground text-sm">No teams registered yet.</div>
  );

  return (
    <div className="space-y-5">
      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Total Teams", value: stats.total, icon: Users, color: "text-foreground" },
          { label: "Fully Paid", value: stats.paid, icon: CheckCircle2, color: "text-green-500" },
          { label: "Part Paid", value: stats.partPaid, icon: Clock, color: "text-yellow-500" },
          { label: "Outstanding", value: stats.outstanding, icon: AlertCircle, color: "text-red-500" },
        ].map(({ label, value, icon: Icon, color }) => (
          <Card key={label}>
            <CardContent className="p-4 flex items-center gap-3">
              <Icon className={`w-5 h-5 ${color} shrink-0`} />
              <div>
                <p className="font-heading text-2xl leading-none">{value}</p>
                <p className="text-xs text-muted-foreground mt-1">{label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Collection Progress */}
      <Card>
        <CardContent className="p-4 space-y-2">
          <div className="flex justify-between text-sm">
            <span className="font-medium">Collection Progress</span>
            <span className="text-muted-foreground">
              {money(stats.totalCollected)} / {money(stats.totalDue)}
            </span>
          </div>
          <Progress value={paidRate} className="h-2" />
          <p className="text-xs text-muted-foreground">{paidRate}% of expected revenue collected</p>
        </CardContent>
      </Card>

      {/* Team List */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="font-heading text-lg">Team Payment Status</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="divide-y divide-border/50">
            {[...teams]
              .sort((a, b) => {
                const aOut = Number(a.amount_due ?? registrationFee) - Number(a.amount_paid ?? 0);
                const bOut = Number(b.amount_due ?? registrationFee) - Number(b.amount_paid ?? 0);
                return bOut - aOut; // outstanding first
              })
              .map(team => {
                const due = Number(team.amount_due ?? registrationFee ?? 0);
                const paid = Number(team.amount_paid ?? 0);
                const balance = due - paid;
                const isPaid = due > 0 ? paid >= due : team.registration_status === "Paid";
                const isPartPaid = paid > 0 && paid < due;
                const isOutstanding = due > 0 && paid < due && paid === 0;

                return (
                  <div key={team.id} className={`flex items-center justify-between px-4 py-3 ${balance > 0 ? "bg-red-500/3" : ""}`}>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{team.name}</p>
                      {team.captain_name && (
                        <p className="text-xs text-muted-foreground truncate">Captain: {team.captain_name}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {due > 0 && (
                        <div className="text-right hidden sm:block">
                          <p className="text-xs text-muted-foreground">Paid / Due</p>
                          <p className="text-sm font-mono">
                            {money(paid)} / {money(due)}
                          </p>
                        </div>
                      )}
                      {balance > 0 && (
                        <p className="text-xs font-bold text-red-400 hidden sm:block">
                          -{money(balance)}
                        </p>
                      )}
                      <Badge
                        className={
                          isPaid
                            ? "bg-green-600/20 text-green-400 border border-green-500/30"
                            : isPartPaid
                            ? "bg-yellow-500/20 text-yellow-400 border border-yellow-500/30"
                            : isOutstanding
                            ? "bg-red-500/20 text-red-400 border border-red-500/30"
                            : "bg-secondary text-muted-foreground"
                        }
                      >
                        {isPaid ? "Paid" : isPartPaid ? "Part Paid" : isOutstanding ? "Outstanding" : team.registration_status || "Pending"}
                      </Badge>
                    </div>
                  </div>
                );
              })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}