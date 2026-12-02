import React, { useState } from "react";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RefreshCw, Trash2, AlertTriangle, CheckCircle2, Database } from "lucide-react";
import { toast } from "sonner";

export default function AdminClubSync() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  const runReport = async () => {
    setLoading(true);
    try {
      const res = await skor.functions.invoke("syncClubDatabase", { action: "report" });
      setReport(res.data);
    } catch (e) {
      toast.error(e?.message || "Failed to run report");
    } finally {
      setLoading(false);
    }
  };

  const runCleanup = async () => {
    if (!confirm("This will permanently delete all orphaned records linked to non-existent clubs. Continue?")) return;
    setCleaning(true);
    try {
      const res = await skor.functions.invoke("syncClubDatabase", { action: "cleanup" });
      const d = res.data?.deleted || {};
      toast.success(`Cleanup complete: ${d.team_players || 0} team players, ${d.teams || 0} teams, ${d.claims || 0} claims, ${d.followers || 0} followers removed.`);
      setReport(null);
    } catch (e) {
      toast.error(e?.message || "Cleanup failed");
    } finally {
      setCleaning(false);
    }
  };

  const totalOrphans = report
    ? (report.orphaned_team_players + report.orphaned_teams + report.orphaned_claims + report.orphaned_followers)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-heading text-2xl flex items-center gap-2">
            <Database className="w-5 h-5 text-primary" /> Club Database Sync
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Find and remove orphaned records (TeamPlayers, Teams, Claims, Followers) linked to deleted clubs.
          </p>
        </div>
        <Button onClick={runReport} disabled={loading} className="gap-2">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Scanning..." : "Run Report"}
        </Button>
      </div>

      {report && (
        <div className="space-y-4">
          {/* Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: "Total Clubs", value: report.clubs_total, color: "text-primary" },
              { label: "Orphaned Team Players", value: report.orphaned_team_players, color: report.orphaned_team_players > 0 ? "text-red-400" : "text-green-400" },
              { label: "Orphaned Teams", value: report.orphaned_teams, color: report.orphaned_teams > 0 ? "text-red-400" : "text-green-400" },
              { label: "Orphaned Claims", value: report.orphaned_claims, color: report.orphaned_claims > 0 ? "text-amber-400" : "text-green-400" },
            ].map(({ label, value, color }) => (
              <div key={label} className="p-4 rounded-xl bg-card border border-border/50 text-center">
                <p className={`font-heading text-3xl ${color}`}>{value}</p>
                <p className="text-xs text-muted-foreground mt-1">{label}</p>
              </div>
            ))}
          </div>

          {totalOrphans === 0 ? (
            <div className="flex items-center gap-3 p-4 rounded-xl bg-green-500/10 border border-green-500/30">
              <CheckCircle2 className="w-5 h-5 text-green-400 shrink-0" />
              <p className="text-sm text-green-300 font-medium">Database is clean — no orphaned records found.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/30">
                <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
                <p className="text-sm text-red-300">
                  Found <strong>{totalOrphans} orphaned records</strong> linked to clubs that no longer exist in the database.
                </p>
                <Button
                  size="sm"
                  className="ml-auto gap-2 bg-red-600 hover:bg-red-700 text-white"
                  onClick={runCleanup}
                  disabled={cleaning}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {cleaning ? "Cleaning..." : "Delete All Orphans"}
                </Button>
              </div>

              {/* Orphaned Teams detail */}
              {report.details?.teams?.length > 0 && (
                <div className="p-4 rounded-xl bg-card border border-border/50">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">Orphaned Teams ({report.details.teams.length})</p>
                  <div className="space-y-1 max-h-48 overflow-y-auto">
                    {report.details.teams.map(t => (
                      <div key={t.id} className="flex items-center justify-between text-sm py-1 border-b border-border/30">
                        <span className="font-medium">{t.name}</span>
                        <Badge variant="outline" className="text-xs font-mono">{t.club_id?.slice(0, 10)}…</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Orphaned Claims detail */}
              {report.details?.claims?.length > 0 && (
                <div className="p-4 rounded-xl bg-card border border-border/50">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">Orphaned Claims ({report.details.claims.length})</p>
                  <div className="space-y-1 max-h-48 overflow-y-auto">
                    {report.details.claims.map(c => (
                      <div key={c.id} className="flex items-center justify-between text-sm py-1 border-b border-border/30">
                        <span className="font-medium">{c.club_name || "Unknown"}</span>
                        <Badge variant="outline" className="text-xs font-mono">{c.club_id?.slice(0, 10)}…</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!report && !loading && (
        <div className="text-center py-12 text-muted-foreground">
          <Database className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="text-sm">Click "Run Report" to scan the database for orphaned records.</p>
        </div>
      )}
    </div>
  );
}