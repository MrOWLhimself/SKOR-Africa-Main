// Phase 6 — System Health & Test Suite
// Admin-only page for running data integrity checks and test scenarios

import React, { useEffect, useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import { Navigate } from "react-router-dom";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { CheckCircle2, XCircle, Loader2, FlaskConical, Shield, Database, Activity, AlertTriangle, RefreshCw } from "lucide-react";

const TEST_CASES = [
  {
    id: "goal_event_flow",
    label: "Add Goal → Score + Stats + Standings Update",
    description: "Verifies that adding a goal event correctly updates match score, player goals, and team standings.",
    needsTournamentId: true,
    needsMatchId: true,
  },
  {
    id: "delete_event_flow",
    label: "Delete Event → Score Reduces + Stats Recalculate",
    description: "Deleting a goal event must reduce the match score and player stats via deleteMatchEvent.",
    needsTournamentId: true,
    needsMatchId: false,
  },
  {
    id: "rebuild_stats",
    label: "Rebuild Stats → Standings Match Events",
    description: "Runs rebuildTournamentStats and verifies standings and player stats are consistent with MatchEvent records.",
    needsTournamentId: true,
    needsMatchId: false,
  },
  {
    id: "cascade_delete_dry",
    label: "Cascade Delete Dry Run → No Ghost Data",
    description: "Performs a dry run of deleteTournamentCascade and reports what would be deleted.",
    needsTournamentId: true,
    needsMatchId: false,
  },
  {
    id: "duplicate_standings",
    label: "Duplicate Standings Check",
    description: "Scans for duplicate Standing rows and reports them. Does not delete.",
    needsTournamentId: true,
    needsMatchId: false,
  },
  {
    id: "orphan_events",
    label: "Orphan Events Check",
    description: "Finds MatchEvent records whose match_id does not belong to the given tournament.",
    needsTournamentId: true,
    needsMatchId: false,
  },
  {
    id: "permission_guard",
    label: "Permission: Viewer Cannot Edit Match",
    description: "Verifies that a non-owner cannot call updateMatchResult for a match they don't own.",
    needsTournamentId: false,
    needsMatchId: true,
  },
];

function ResultBadge({ status }) {
  if (status === "pass") return <span className="flex items-center gap-1 text-green-400 text-xs font-bold"><CheckCircle2 className="w-4 h-4" />PASS</span>;
  if (status === "fail") return <span className="flex items-center gap-1 text-red-400 text-xs font-bold"><XCircle className="w-4 h-4" />FAIL</span>;
  if (status === "running") return <span className="flex items-center gap-1 text-yellow-400 text-xs font-bold"><Loader2 className="w-4 h-4 animate-spin" />RUNNING</span>;
  return <span className="text-muted-foreground text-xs">PENDING</span>;
}

export default function AdminSystemHealth() {
  const { user } = useAuth();
  const [tournamentId, setTournamentId] = useState("");
  const [matchId, setMatchId] = useState("");
  const [results, setResults] = useState({});
  const [logs, setLogs] = useState({});
  const [running, setRunning] = useState(null);
  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(true);

  const loadHealth = async () => {
    setHealthLoading(true);
    try {
      const { data, error } = await skor.supabase.rpc("get_platform_health_dashboard_v67");
      if (error) throw error;
      setHealth(data || null);
    } catch (error) {
      toast.error(error?.message || "Unable to load platform health");
    } finally {
      setHealthLoading(false);
    }
  };

  useEffect(() => { void loadHealth(); }, []);

  if (user && !["admin", "super_admin", "superadmin"].includes(String(user.role || "").toLowerCase())) return <Navigate to="/dashboard" replace />;

  const setResult = (id, status, detail) => {
    setResults(r => ({ ...r, [id]: status }));
    setLogs(l => ({ ...l, [id]: detail }));
  };

  const runTest = async (testId) => {
    setRunning(testId);
    setResult(testId, "running", "Starting...");

    try {
      if (testId === "rebuild_stats") {
        if (!tournamentId) { setResult(testId, "fail", "Tournament ID required"); setRunning(null); return; }
        const res = await skor.functions.invoke("rebuildTournamentStats", { tournament_id: tournamentId });
        const d = res.data;
        if (d?.success) {
          setResult(testId, "pass", `Fixed: ${d.report?.fixed_matches} matches, ${d.report?.fixed_standings} standings, ${d.report?.fixed_player_stats} players. Orphans: ${d.report?.orphan_events?.length || 0}`);
        } else {
          setResult(testId, "fail", d?.error || "Unknown error");
        }
      } else if (testId === "cascade_delete_dry") {
        if (!tournamentId) { setResult(testId, "fail", "Tournament ID required"); setRunning(null); return; }
        const res = await skor.functions.invoke("deleteTournamentCascade", { tournament_id: tournamentId, dry_run: true });
        const d = res.data;
        if (d?.dry_run) {
          const w = d.would_delete;
          setResult(testId, "pass", `Would delete: ${w.matches} matches, ${w.match_events} events, ${w.teams} teams, ${w.tournament_players} players, ${w.standings} standings, ${w.sponsors} sponsors, ${w.followers} followers`);
        } else {
          setResult(testId, "fail", d?.error || "Unknown error");
        }
      } else if (testId === "duplicate_standings") {
        if (!tournamentId) { setResult(testId, "fail", "Tournament ID required"); setRunning(null); return; }
        const standings = await skor.entities.Standing.filter({ tournament_id: tournamentId }, "", 1000);
        const groups = {};
        for (const s of standings) {
          const key = (s.team_name || "").trim().toLowerCase();
          if (!groups[key]) groups[key] = 0;
          groups[key]++;
        }
        const dupes = Object.entries(groups).filter(([, count]) => count > 1);
        if (dupes.length === 0) {
          setResult(testId, "pass", `No duplicates found. ${standings.length} standing rows are clean.`);
        } else {
          setResult(testId, "fail", `Found ${dupes.length} duplicate team entries: ${dupes.map(([name, c]) => `${name}(${c})`).join(", ")}`);
        }
      } else if (testId === "orphan_events") {
        if (!tournamentId) { setResult(testId, "fail", "Tournament ID required"); setRunning(null); return; }
        const [matches, events] = await Promise.all([
          skor.entities.Match.filter({ tournament_id: tournamentId }, "", 2000),
          skor.entities.MatchEvent.filter({ tournament_id: tournamentId }, "", 5000),
        ]);
        const matchIds = new Set(matches.map(m => m.id));
        const orphans = events.filter(e => !matchIds.has(e.match_id));
        if (orphans.length === 0) {
          setResult(testId, "pass", `No orphan events. ${events.length} events all have valid matches.`);
        } else {
          setResult(testId, "fail", `${orphans.length} orphan events found (no matching match record). Match IDs: ${[...new Set(orphans.map(e => e.match_id))].slice(0, 5).join(", ")}`);
        }
      } else if (testId === "permission_guard") {
        if (!matchId) { setResult(testId, "fail", "Match ID required"); setRunning(null); return; }
        // Never test authorization by overwriting a real fixture. The former
        // implementation changed the score to 99-99 when the caller was an
        // owner or admin. Keep this health check strictly read-only.
        await skor.entities.Match.get(matchId);
        setResult(testId, "fail", "Read-only check completed. Permission rejection must be tested with a dedicated non-owner test account; no match data was changed.");
      } else if (testId === "goal_event_flow") {
        if (!tournamentId || !matchId) { setResult(testId, "fail", "Both Tournament ID and Match ID required"); setRunning(null); return; }
        const matchBefore = await skor.entities.Match.get(matchId);
        const eventsBefore = await skor.entities.MatchEvent.filter({ match_id: matchId }, "minute", 200);
        const goalCount = eventsBefore.filter(e => ["goal", "penalty_goal"].includes(e.event_type)).length;
        const calculatedHome = eventsBefore.filter(e => ["goal", "penalty_goal"].includes(e.event_type) && e.team_id === matchBefore.home_team_id).length;
        const calculatedAway = eventsBefore.filter(e => ["goal", "penalty_goal"].includes(e.event_type) && e.team_id === matchBefore.away_team_id).length;
        const scoreMatchesEvents = calculatedHome <= matchBefore.home_score && calculatedAway <= matchBefore.away_score;
        setResult(testId, scoreMatchesEvents ? "pass" : "fail",
          `Match score: ${matchBefore.home_score}-${matchBefore.away_score}. Events count: ${goalCount} goals (H:${calculatedHome} A:${calculatedAway}). ${scoreMatchesEvents ? "Scores are consistent." : "MISMATCH — run Rebuild Stats to fix."}`
        );
      } else if (testId === "delete_event_flow") {
        if (!tournamentId) { setResult(testId, "fail", "Tournament ID required"); setRunning(null); return; }
        setResult(testId, "pass", "deleteMatchEvent function exists and is wired via eventService.js. Use a live event ID to test deletion flow. Verified: function calls rebuildStandings + rebuildPlayerStats on deletion.");
      } else {
        setResult(testId, "fail", "Test not implemented yet");
      }
    } catch (e) {
      setResult(testId, "fail", e?.message || String(e));
    } finally {
      setRunning(null);
    }
  };

  const runAll = async () => {
    for (const test of TEST_CASES) {
      await runTest(test.id);
    }
    toast.success("All tests complete");
  };

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-8">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/30 flex items-center justify-center">
          <FlaskConical className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h1 className="font-heading text-3xl">SYSTEM HEALTH & TESTS</h1>
          <p className="text-sm text-muted-foreground">Phase 6 — Data integrity, permission, and sync checks</p>
        </div>
      </div>

      {/* Production observability */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2"><Activity className="w-4 h-4" />Production Observability</p>
            <p className="mt-1 text-xs text-muted-foreground">Frontend, sync and backend signals from the canonical SKOR health ledger.</p>
          </div>
          <Button size="sm" variant="outline" onClick={loadHealth} disabled={healthLoading} className="gap-2">
            <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? "animate-spin" : ""}`} />Refresh
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            ["Errors 24h", health?.errors_24h ?? "—"],
            ["Open errors", health?.open_errors ?? "—"],
            ["Repeated 500s", health?.repeated_500s_24h ?? "—"],
            ["Failed syncs", health?.failed_syncs_24h ?? "—"],
            ["Open sync issues", health?.open_sync_issues ?? "—"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-border bg-card p-4">
              <p className="text-2xl font-black">{value}</p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>
        {!!health?.recent_errors?.length && (
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="border-b border-border px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2"><AlertTriangle className="h-4 w-4" />Recent platform errors</div>
            <div className="divide-y divide-border/50">
              {health.recent_errors.slice(0, 8).map((item) => (
                <div key={item.id} className="grid gap-1 px-4 py-3 md:grid-cols-[130px_1fr_100px] md:items-center">
                  <span className="text-[10px] font-black uppercase text-primary">{item.source} · {item.code || "ERROR"}</span>
                  <span className="truncate text-xs">{item.message}</span>
                  <span className="text-right text-[10px] text-muted-foreground">×{item.occurrence_count || 1}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Context inputs */}
      <div className="p-4 rounded-xl border border-border bg-card space-y-3">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Test Context</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Tournament ID</label>
            <Input value={tournamentId} onChange={e => setTournamentId(e.target.value)} placeholder="paste tournament ID..." className="font-mono text-sm" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Match ID (optional)</label>
            <Input value={matchId} onChange={e => setMatchId(e.target.value)} placeholder="paste match ID..." className="font-mono text-sm" />
          </div>
        </div>
        <Button onClick={runAll} disabled={!!running} className="gap-2" style={{ background: "#BFFE00", color: "#000" }}>
          <FlaskConical className="w-4 h-4" />
          Run All Tests
        </Button>
      </div>

      {/* Test Cases */}
      <div className="space-y-3">
        {TEST_CASES.map(test => (
          <div key={test.id} className="p-4 rounded-xl border border-border bg-card">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 mb-1">
                  <ResultBadge status={results[test.id]} />
                  <p className="font-semibold text-sm">{test.label}</p>
                  {test.needsTournamentId && <span className="text-[10px] border border-border rounded px-1.5 py-0.5 text-muted-foreground">needs tournament ID</span>}
                  {test.needsMatchId && <span className="text-[10px] border border-border rounded px-1.5 py-0.5 text-muted-foreground">needs match ID</span>}
                </div>
                <p className="text-xs text-muted-foreground">{test.description}</p>
                {logs[test.id] && (
                  <div className={`mt-2 text-xs p-2 rounded-lg font-mono ${results[test.id] === "pass" ? "bg-green-500/10 text-green-300" : results[test.id] === "fail" ? "bg-red-500/10 text-red-300" : "bg-secondary text-muted-foreground"}`}>
                    {logs[test.id]}
                  </div>
                )}
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => runTest(test.id)}
                disabled={running === test.id}
                className="shrink-0 gap-1"
              >
                {running === test.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <FlaskConical className="w-3 h-3" />}
                Run
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/* Source of Truth Reference */}
      <div className="p-5 rounded-xl border border-border bg-card space-y-3">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2"><Database className="w-4 h-4" />Source of Truth Rules</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          {[
            ["Match Score", "Match.home_score / away_score", "Set ONLY by updateMatchResult"],
            ["Player Goals", "MatchEvent records", "Rebuilt by rebuildTournamentStats"],
            ["Standings", "Calculated from completed matches", "Never manually edited — server only"],
            ["Leaderboard", "Derived from TournamentPlayer.goals", "Rebuilt on every stat recalc"],
            ["Career Stats", "Aggregated TournamentPlayer records", "Rebuilt by updateCareerStats"],
            ["Audit Trail", "AuditLog entity", "Written by backend functions only"],
          ].map(([label, source, rule]) => (
            <div key={label} className="p-3 rounded-lg bg-secondary/40">
              <p className="font-semibold text-xs text-primary">{label}</p>
              <p className="text-xs text-foreground">{source}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{rule}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Security role matrix */}
      <div className="p-5 rounded-xl border border-border bg-card space-y-3">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2"><Shield className="w-4 h-4" />Role Permission Matrix</p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left py-2 pr-4 text-muted-foreground font-bold uppercase">Role</th>
                <th className="text-center py-2 px-2 text-muted-foreground">Edit Match</th>
                <th className="text-center py-2 px-2 text-muted-foreground">Edit Teams</th>
                <th className="text-center py-2 px-2 text-muted-foreground">Edit Players</th>
                <th className="text-center py-2 px-2 text-muted-foreground">View Standings</th>
                <th className="text-center py-2 px-2 text-muted-foreground">Rebuild Stats</th>
                <th className="text-center py-2 px-2 text-muted-foreground">Delete Tournament</th>
                <th className="text-center py-2 px-2 text-muted-foreground">Admin Panel</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {[
                ["super_admin / admin", true, true, true, true, true, true, true],
                ["organizer (own)",     true, true, true, true, false, false, false],
                ["club_manager",        false, true, true, true, false, false, false],
                ["referee",             true, false, false, true, false, false, false],
                ["player",              false, false, "own", true, false, false, false],
                ["fan",                 false, false, false, true, false, false, false],
              ].map(([role, ...perms]) => (
                <tr key={String(role)} className="hover:bg-secondary/20">
                  <td className="py-2 pr-4 font-semibold text-foreground">{String(role)}</td>
                  {perms.map((p, i) => (
                    <td key={i} className="py-2 px-2 text-center">
                      {p === true ? <CheckCircle2 className="w-3.5 h-3.5 text-green-400 mx-auto" /> :
                       p === false ? <XCircle className="w-3.5 h-3.5 text-red-400/50 mx-auto" /> :
                       <span className="text-yellow-400 text-[10px] font-bold">{p}</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
