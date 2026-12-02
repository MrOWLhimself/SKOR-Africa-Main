/**
 * RegistrationStatusDashboard
 * Organizer view: visual breakdown of club registrations, squad completeness,
 * player counts per team, and one-click "Alert Incomplete Squads" action.
 */
import React, { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listChangeRequests } from "@/lib/playerEdits";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from "recharts";
import {
  AlertTriangle, Bell, RefreshCw, Shield, ChevronDown, ChevronUp, CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import TournamentClubClaimsPanel from "@/components/competition/TournamentClubClaimsPanel";
import OrganizerSquadReview from "@/components/competition/OrganizerSquadReview";
import { squadLimits } from "@/lib/competitionSquad";

const safe = (p, f = []) => p.catch(() => f);

const STATUS_CONFIG = {
  Approved:    { color: "#22C55E", bg: "bg-green-500/15", text: "text-green-400", border: "border-green-500/30" },
  Confirmed:   { color: "#BFFE00", bg: "bg-primary/15",   text: "text-primary",   border: "border-primary/30" },
  Paid:        { color: "#22C55E", bg: "bg-green-500/15", text: "text-green-400", border: "border-green-500/30" },
  Registered:  { color: "#60A5FA", bg: "bg-blue-500/15",  text: "text-blue-400",  border: "border-blue-500/30" },
  Pending:     { color: "#F59E0B", bg: "bg-amber-500/15", text: "text-amber-400", border: "border-amber-500/30" },
  Rejected:    { color: "#EF4444", bg: "bg-red-500/15",   text: "text-red-400",   border: "border-red-500/30" },
};

// Registrations are stored in lower case ("approved"); older rows use "Approved". Compare one way.
const STATUS_ALIASES = { approved: "Approved", confirmed: "Confirmed", paid: "Paid", pending: "Pending", registered: "Registered", rejected: "Rejected", withdrawn: "Withdrawn", under_review: "Pending", submitted: "Pending" };
function regStatus(r) {
  const raw = String(r?.registration_status || r?.status || "pending").trim();
  return STATUS_ALIASES[raw.toLowerCase()] || raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

function statusCfg(s) {
  return STATUS_CONFIG[s] || { color: "#6B7280", bg: "bg-muted", text: "text-muted-foreground", border: "border-border/50" };
}

function DonutStat({ label, value, total, color }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div className="bg-card border border-border/50 rounded-xl p-4 text-center">
      <div className="relative w-16 h-16 mx-auto mb-2">
        <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
          <circle cx="18" cy="18" r="15.9" fill="none" stroke="#1E2329" strokeWidth="3" />
          <circle cx="18" cy="18" r="15.9" fill="none" stroke={color} strokeWidth="3"
            strokeDasharray={`${pct} ${100 - pct}`} strokeLinecap="round" />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-xs font-bold" style={{ color }}>{pct}%</span>
      </div>
      <p className="font-heading text-xl leading-none">{value}</p>
      <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
    </div>
  );
}

export default function RegistrationStatusDashboard({ competitionId, tournamentId, seasons = [] }) {
  const { data: changeRequests = [] } = useQuery({ queryKey: ["organizer-change-requests-all", tournamentId], enabled: !!tournamentId, staleTime: 30000, queryFn: () => listChangeRequests(tournamentId, null, "pending").catch(() => []) });
  const qc = useQueryClient();
  const [alerting, setAlerting] = useState(false);
  const [reviewingSquadId, setReviewingSquadId] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [deadline, setDeadline] = useState("");

  // Load registrations
  const { data: registrations = [], isLoading: loadingRegs } = useQuery({
    queryKey: ["reg-dash-regs", competitionId, tournamentId],
    queryFn: async () => {
      const queries = [];
      if (competitionId) queries.push(safe(skor.entities.TeamRegistration.filter({ competition_id: competitionId }, "team_name", 300), []));
      if (tournamentId)  queries.push(safe(skor.entities.TeamRegistration.filter({ tournament_id: tournamentId }, "team_name", 200), []));
      const groups = await Promise.all(queries);
      const seen = new Set();
      return groups.flat().filter(r => !tournamentId || r.tournament_id === tournamentId).filter(r => { if (seen.has(r.id)) return false; seen.add(r.id); return true; });
    },
    enabled: !!(competitionId || tournamentId),
  });

  // For each registration with a team_id, fetch tournament player counts
  const teamIds = registrations.map(r => r.team_id).filter(Boolean);

  const { data: allSquadCounts = {} } = useQuery({
    queryKey: ["reg-dash-squad-counts", teamIds.join(",")],
    queryFn: async () => {
      const entries = await Promise.all(
        teamIds.map(async tid => {
          const players = await safe(skor.entities.TournamentPlayer.filter({ team_id: tid, ...(tournamentId ? { tournament_id: tournamentId } : {}) }, "display_name", 300), []);
          return [tid, players.filter(p => !["withdrawn", "released", "transferred_out"].includes(String(p.status || p.registration_status || "").toLowerCase())).length];
        })
      );
      return Object.fromEntries(entries);
    },
    enabled: teamIds.length > 0,
  });

  const { data: clubPlayerCounts = {} } = useQuery({
    queryKey: ["reg-dash-club-counts", registrations.map(r => r.club_id).filter(Boolean).join(",")],
    queryFn: async () => {
      const clubIds = [...new Set(registrations.map(r => r.club_id).filter(Boolean))];
      const entries = await Promise.all(
        clubIds.map(async cid => {
          const players = await safe(skor.entities.TeamPlayer.filter({ club_id: cid }, "display_name", 200), []);
          const active = players.filter(p => !["released", "transferred"].includes(p.status));
          return [cid, active.length];
        })
      );
      return Object.fromEntries(entries);
    },
    enabled: registrations.some(r => r.club_id),
  });

  const { data: tournamentRow } = useQuery({
    queryKey: ["reg-dash-tournament", tournamentId],
    queryFn: () => safe(skor.entities.Tournament.filter({ id: tournamentId }).then(r => r?.[0] || null), null),
    enabled: !!tournamentId,
  });
  const limits = squadLimits(tournamentRow);

  // Derived stats
  const statusBreakdown = useMemo(() => {
    const counts = {};
    registrations.forEach(r => {
      const s = regStatus(r);
      counts[s] = (counts[s] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [registrations]);

  const totalClubs = registrations.length;
  const approvedCount = registrations.filter(r => ["Approved", "Confirmed", "Paid"].includes(regStatus(r))).length;
  const pendingCount = registrations.filter(r => ["Pending", "Registered"].includes(regStatus(r))).length;
  // Clubs that have not registered a single player for this competition yet.
  const incompleteSquadRegs = registrations.filter(r => r.team_id && !(allSquadCounts[r.team_id] || 0));

  const totalSquadPlayers = Object.values(allSquadCounts).reduce((a, b) => a + b, 0);

  // Chart data — player counts per club
  const chartData = useMemo(() =>
    registrations
      .filter(r => r.team_id)
      .map(r => ({
        name: (r.team_name || r.club_name || "Club").slice(0, 15),
        squad: allSquadCounts[r.team_id] || 0,
        roster: r.club_id ? (clubPlayerCounts[r.club_id] || 0) : 0,
      }))
      .sort((a, b) => b.squad - a.squad),
  [registrations, allSquadCounts, clubPlayerCounts]);

  const sendAlerts = async () => {
    if (!competitionId && !tournamentId) {
      toast.error("No competition or tournament ID provided");
      return;
    }
    setAlerting(true);
    try {
      const res = await skor.functions.invoke("alertIncompleteSquads", {
        competition_id: competitionId || undefined,
        tournament_id: tournamentId || undefined,
        deadline: deadline || undefined,
        min_missing: 1,
      });
      toast.success(`Alerts sent to ${res.data?.alerts_sent || 0} club manager(s)`);
    } catch (e) {
      toast.error(e?.message || "Failed to send alerts");
    } finally {
      setAlerting(false);
    }
  };


  const reviewSquad = async (reg, decision) => {
    if (!reg?.id || !reg?.team_id) return;
    setReviewingSquadId(reg.id);
    try {
      const approved = decision === "approved";
      const { error } = await skor.supabase.rpc('review_competition_squad_v182', { p_registration_id: reg.id, p_decision: decision });
      if (error) throw error;
      qc.invalidateQueries();
      qc.invalidateQueries({ queryKey: ["reg-dash-regs"] });
      qc.invalidateQueries({ queryKey: ["reg-dash-squad-counts"] });
      toast.success(approved ? "Competition squad approved" : "Competition squad returned to the club");
    } catch (e) {
      toast.error(e?.message || "Could not review competition squad");
    } finally {
      setReviewingSquadId(null);
    }
  };

  if (loadingRegs) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="w-6 h-6 border-2 border-border border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (registrations.length === 0) {
    return (
      <div className="text-center py-16 bg-card rounded-2xl border border-border/50">
        <Shield className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
        <p className="font-medium">No registrations yet</p>
        <p className="text-sm text-muted-foreground mt-1">Clubs that register will appear here</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <TournamentClubClaimsPanel tournamentId={tournamentId} competitionId={competitionId} />
      {changeRequests.length > 0 && <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100"><span className="font-bold">{changeRequests.length} player {changeRequests.length === 1 ? "change request is" : "change requests are"} waiting.</span> {[...new Set(changeRequests.map((r) => r.team_name).filter(Boolean))].slice(0, 4).join(", ")} asked to correct player details in approved squads. Open the club's squad below to approve or reject.</div>}
      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <DonutStat label="Clubs Registered" value={totalClubs} total={totalClubs} color="#BFFE00" />
        <DonutStat label="Approved" value={approvedCount} total={totalClubs} color="#22C55E" />
        <DonutStat label="Pending" value={pendingCount} total={totalClubs} color="#F59E0B" />
        <DonutStat label="Total Squad Players" value={totalSquadPlayers} total={totalSquadPlayers} color="#60A5FA" />
      </div>

      {/* Incomplete squads alert */}
      {incompleteSquadRegs.length > 0 && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-xl border border-amber-500/30 bg-amber-500/5">
          <div className="flex items-start gap-2 flex-1">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-400">
                {incompleteSquadRegs.length} club{incompleteSquadRegs.length !== 1 ? "s have" : " has"} no players registered yet
              </p>
              <p className="text-xs text-muted-foreground">These clubs are entered but have not registered any players for this competition.</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <input
              type="date"
              value={deadline}
              onChange={e => setDeadline(e.target.value)}
              placeholder="Deadline (optional)"
              className="bg-secondary border border-border/50 rounded-lg px-2 py-1.5 text-xs text-foreground outline-none"
            />
            <Button
              size="sm"
              onClick={sendAlerts}
              disabled={alerting}
              className="gap-1.5 bg-amber-500 text-black hover:bg-amber-400"
            >
              {alerting
                ? <><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Sending...</>
                : <><Bell className="w-3.5 h-3.5" /> Email Managers</>}
            </Button>
          </div>
        </div>
      )}

      {/* Status breakdown chart */}
      <div className="bg-card border border-border/50 rounded-xl p-5">
        <p className="font-heading text-base mb-1">REGISTRATION STATUS</p>
        <p className="text-xs text-muted-foreground mb-4">{totalClubs} clubs total</p>
        <div className="flex flex-wrap gap-2 mb-4">
          {statusBreakdown.map(({ name, value }) => {
            const cfg = statusCfg(name);
            return (
              <div key={name} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border ${cfg.bg} ${cfg.border}`}>
                <span className={`text-xs font-bold ${cfg.text}`}>{value}</span>
                <span className="text-xs text-muted-foreground">{name}</span>
              </div>
            );
          })}
        </div>
        {chartData.length > 0 && (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={chartData} barGap={2}>
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#6B7280" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#6B7280" }} axisLine={false} tickLine={false} width={30} />
              <Tooltip
                contentStyle={{ background: "#13161A", border: "1px solid #1E2329", borderRadius: 8, fontSize: 12 }}
                labelStyle={{ color: "#fff" }}
                cursor={{ fill: "rgba(191,254,0,0.05)" }}
              />
              <Bar dataKey="roster" name="In club squad" fill="#1E2329" radius={[3, 3, 0, 0]} />
              <Bar dataKey="squad" name="Registered for competition" fill="#BFFE00" radius={[3, 3, 0, 0]}>
                {chartData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.squad < entry.roster ? "#F59E0B" : "#BFFE00"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
        <p className="text-[10px] text-muted-foreground mt-2 text-center">
          Registered = players entered for this competition. In club squad = all players on the club's permanent SKOR squad. A club does not have to enter every club player.
        </p>
      </div>

      {/* Detailed club registration table */}
      <div className="bg-card border border-border/50 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border/50">
          <p className="font-heading text-base">CLUB REGISTRATION DETAILS</p>
        </div>
        <div className="divide-y divide-border/30">
          {registrations.map(reg => {
            const s = regStatus(reg);
            const cfg = statusCfg(s);
            const squadCount = allSquadCounts[reg.team_id] || 0;
            const clubCount = reg.club_id ? (clubPlayerCounts[reg.club_id] || 0) : null;
            const isExpanded = expandedId === reg.id;

            return (
              <div key={reg.id} className="px-5 py-3">
                <button
                  className="w-full flex items-center gap-3 text-left"
                  onClick={() => setExpandedId(isExpanded ? null : reg.id)}
                >
                  {/* Club name + status */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium text-sm truncate">
                        {reg.team_name || reg.club_name || "Unnamed Club"}
                      </p>
                      <Badge className={`text-[10px] border ${cfg.bg} ${cfg.text} ${cfg.border}`}>{s}</Badge>
                      {(() => {
                        const sq = String(reg.squad_submission_status || "").toLowerCase();
                        if (sq === "approved") return <Badge className="text-[10px] border bg-emerald-500/10 text-emerald-300 border-emerald-500/30"><CheckCircle2 className="w-2.5 h-2.5 mr-0.5" /> Squad approved</Badge>;
                        if (squadCount > 0) return <Badge className="text-[10px] border bg-amber-500/10 text-amber-300 border-amber-500/30"><AlertTriangle className="w-2.5 h-2.5 mr-0.5" /> Squad awaiting review</Badge>;
                        return <Badge className="text-[10px] border bg-secondary text-muted-foreground border-border">No players yet</Badge>;
                      })()}
                      {limits.max && squadCount > limits.max && <Badge className="text-[10px] border bg-red-500/10 text-red-300 border-red-500/30">Over limit ({squadCount}/{limits.max})</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {reg.manager_email || reg.season_manager_email || "No manager email"}
                      {reg.captain_name ? ` · Captain: ${reg.captain_name}` : ""}
                    </p>
                  </div>

                  {/* Player count */}
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold text-primary" title="Players registered for this competition">{squadCount} <span className="text-muted-foreground font-normal">registered</span></p>
                    {clubCount !== null && (
                      <p className="text-xs text-muted-foreground" title="All players on the club's permanent SKOR squad, across every competition">{clubCount} in club</p>
                    )}
                  </div>

                  {/* Expand toggle */}
                  <div className="text-muted-foreground ml-1 shrink-0">
                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </button>

                {/* Expanded detail */}
                {isExpanded && (
                  <div className="mt-3 pl-2 space-y-2 text-xs">
                    {[
                      ["Registration ID", reg.id?.slice(0, 8) + "…"],
                      ["Payment Status", reg.payment_status || "—"],
                      ["Amount Paid", reg.amount_paid_kobo ? `₦${(reg.amount_paid_kobo / 100).toLocaleString()}` : reg.amount_paid ? `₦${Number(reg.amount_paid).toLocaleString()}` : "—"],
                      ["Squad status", String(reg.squad_submission_status || "not submitted").replace(/_/g, " ")],
                      ["Season", reg.season_year || reg.season_id?.slice(0, 8) || "—"],
                      ["Coach", reg.season_coach_name || "—"],
                    ].map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2 border-b border-border/20 pb-1 last:border-0">
                        <span className="text-muted-foreground">{k}</span>
                        <span className="font-medium text-right">{v}</span>
                      </div>
                    ))}
                    {reg.team_id && <OrganizerSquadReview registration={{ ...reg, tournament_id: reg.tournament_id || tournamentId }} limits={limits} onReviewSquad={reviewSquad} reviewing={reviewingSquadId === reg.id} />}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick send alerts button bottom */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-muted-foreground">
          Sending alerts emails the list of missing players to each club manager.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={sendAlerts}
          disabled={alerting || incompleteSquadRegs.length === 0}
          className="gap-1.5 border-amber-500/30 text-amber-400 hover:bg-amber-500/10"
        >
          {alerting
            ? <><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Sending...</>
            : <><Bell className="w-3.5 h-3.5" /> Send Squad Alerts ({incompleteSquadRegs.length})</>}
        </Button>
      </div>
    </div>
  );
}