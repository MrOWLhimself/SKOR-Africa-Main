import OrganizerTeamActions from "./OrganizerTeamActions";
import { manageOrganizerTeam } from "@/lib/organizerTeamManagement";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { formatCurrency } from "@/lib/constants";
import { Phone, Lock } from "lucide-react";
import { toast } from "sonner";
import PlayerRegLockControl from "./PlayerRegLockControl";
import GlobalLockModal from "./GlobalLockModal";

const STATUS_COLORS = {
  Pending: "rgba(245,158,11,0.12)",
  Paid: "rgba(34,197,94,0.12)",
  Partial: "rgba(59,130,246,0.12)",
  Confirmed: "rgba(34,197,94,0.12)",
};

const STATUS_TEXT_COLORS = {
  Pending: "#F59E0B",
  Paid: "#22C55E",
  Partial: "#3B82F6",
  Confirmed: "#22C55E",
};

export default function RegistrationsDashboard({ tournamentId }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [showPaymentModal, setShowPaymentModal] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [showGlobalLock, setShowGlobalLock] = useState(false);

  const { data: tournamentRows = [] } = useQuery({
    queryKey: ["registration-dashboard-tournament", tournamentId],
    queryFn: () => skor.entities.Tournament.filter({ id: tournamentId }),
    enabled: !!tournamentId,
  });
  const tournament = tournamentRows?.[0];
  const money = (v) => formatCurrency(v, tournament?.currency_code, tournament?.locale || "en");

  const { data: teams = [] } = useQuery({
    queryKey: ["registrations", tournamentId],
    queryFn: () => skor.entities.Team.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const updateTeam = (teamId, updates) =>
    manageOrganizerTeam(tournamentId, teamId, "update", updates);

  const markPaidMutation = useMutation({
    mutationFn: ({ teamId, amount }) =>
      updateTeam(teamId, {
        registration_status: "Confirmed",
        amount_paid: amount || (teams.find(t => t.id === teamId)?.amount_due || 0),
        payment_status: "fully_paid",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["registrations", tournamentId] });
      toast.success("Payment marked as received");
      setShowPaymentModal(null);
      setPaymentAmount("");
    },
  });

  const approveMutation = useMutation({
    mutationFn: (teamId) => updateTeam(teamId, { registration_status: "Confirmed" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["registrations", tournamentId] });
      toast.success("Team approved");
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (teamId) => updateTeam(teamId, { registration_status: "Rejected" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["registrations", tournamentId] });
      toast.success("Team rejected");
    },
  });

  const filteredTeams = teams.filter(t => {
    if (filter === "all") return true;
    return t.registration_status?.toLowerCase() === filter.toLowerCase();
  });

  const buildPaymentReminderWA = (team) => {
    if (!team.captain_whatsapp) return null;
    const due = (team.amount_due || 0) - (team.amount_paid || 0);
    const phone = team.captain_whatsapp.replace(/\D/g, "");
    const msg = encodeURIComponent(
      `Hi ${team.captain_name || team.name}! 👋\n\nThis is a reminder that your team *${team.name}* has an outstanding registration balance of *${money(due)}*.\n\nPlease make payment at your earliest convenience. Thank you! 🏆`
    );
    return `https://wa.me/${phone}?text=${msg}`;
  };

  return (
    <div className="space-y-4">
      {/* Global lock button */}
      <button onClick={() => setShowGlobalLock(true)}
        className="flex items-center gap-2 text-xs font-bold px-3 py-2 rounded-full"
        style={{ background: "rgba(229,57,53,0.08)", color: "#E53935", border: "1px solid rgba(229,57,53,0.2)" }}>
        <Lock className="w-3.5 h-3.5" /> Lock All Teams at Tournament Start
      </button>

      {/* Filter tabs */}
      <div className="flex gap-2 overflow-x-auto pb-2">
        {["all", "Pending", "Confirmed", "Paid", "Rejected"].map(status => (
          <button
            key={status}
            onClick={() => setFilter(status)}
            className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all ${
              filter === status
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
            }`}
          >
            {status === "all" ? "All Teams" : status} ({teams.filter(t => status === "all" || t.registration_status === status).length})
          </button>
        ))}
      </div>

      {/* Teams list */}
      <div className="space-y-3">
        {filteredTeams.length === 0 ? (
          <div className="text-center py-12 bg-card rounded-xl border border-border">
            <p className="text-muted-foreground">No registrations in this category</p>
          </div>
        ) : (
          filteredTeams.map(team => (
            <div
              key={team.id}
              className="rounded-xl p-4 border border-border"
              style={{ background: STATUS_COLORS[team.registration_status] || "transparent" }}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <h3 className="font-semibold text-lg">{team.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    Manager: {team.captain_name} · {team.captain_whatsapp}
                  </p>
                  
                  {/* Payment info + progress bar */}
                  {team.amount_due > 0 && (
                    <div className="mt-2 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span style={{ color: "rgba(255,255,255,0.5)" }}>
                          {money(team.amount_paid || 0)} / {money(team.amount_due || 0)}
                        </span>
                        <span className="font-bold" style={{ color: STATUS_TEXT_COLORS[team.registration_status] }}>
                          {Math.round(((team.amount_paid || 0) / (team.amount_due || 1)) * 100)}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
                        <div className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.min(100, Math.round(((team.amount_paid || 0) / (team.amount_due || 1)) * 100))}%`,
                            background: team.payment_status === "fully_paid" ? "#22C55E" : "#F59E0B"
                          }} />
                      </div>
                    </div>
                  )}
                  {!team.amount_due && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {team.payment_status === "fully_paid" ? "✅ PAID" : team.payment_status === "pending_manual" ? "⏳ AWAITING PAYMENT" : "🔄 PENDING"}
                    </p>
                  )}

                  <p className="text-xs text-muted-foreground mt-1">
                    Submitted: {new Date(team.created_date).toLocaleDateString()} · {new Date(team.created_date).toLocaleTimeString()}
                  </p>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap gap-2">
                  <OrganizerTeamActions team={team} tournamentId={tournamentId} />
                  {team.registration_status === "Pending" && (
                    <>
                      <button
                        onClick={() => approveMutation.mutate(team.id)}
                        disabled={approveMutation.isPending}
                        className="px-3 py-1.5 rounded-lg text-sm font-medium bg-green-500/20 text-green-600 hover:bg-green-500/30 transition-all disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => rejectMutation.mutate(team.id)}
                        disabled={rejectMutation.isPending}
                        className="px-3 py-1.5 rounded-lg text-sm font-medium bg-red-500/20 text-red-600 hover:bg-red-500/30 transition-all disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}

                  {team.payment_status !== "fully_paid" && (
                    <button
                      onClick={() => setShowPaymentModal(team.id)}
                      className="px-3 py-1.5 rounded-lg text-sm font-medium bg-blue-500/20 text-blue-600 hover:bg-blue-500/30 transition-all"
                    >
                      Mark Paid
                    </button>
                  )}

                  {team.captain_whatsapp && (() => {
                    const waUrl = buildPaymentReminderWA(team);
                    return (
                      <a href={waUrl || `https://wa.me/${team.captain_whatsapp.replace(/\D/g, "")}`}
                        target="_blank" rel="noopener noreferrer"
                        className="p-1.5 rounded-lg text-green-600 hover:bg-green-500/10 transition-all"
                        title={waUrl ? "Send payment reminder on WhatsApp" : "Contact on WhatsApp"}>
                        <Phone className="w-4 h-4" />
                      </a>
                    );
                  })()}
                </div>
              </div>

              {/* Player registration lock */}
              {team.registration_status === "Confirmed" && (
                <div className="mt-3">
                  <PlayerRegLockControl team={team} tournamentId={tournamentId} />
                </div>
              )}

              {/* Payment modal */}
              {showPaymentModal === team.id && (
                <div className="mt-4 p-3 rounded-lg bg-card border border-border">
                  <p className="text-sm font-medium mb-3">Mark Payment Received</p>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={paymentAmount}
                      onChange={e => setPaymentAmount(e.target.value)}
                      placeholder={`Amount${tournament?.currency_code ? ` (${tournament.currency_code})` : ""}`}
                      className="flex-1 px-3 py-2 rounded-lg bg-secondary text-sm"
                    />
                    <button
                      onClick={() => markPaidMutation.mutate({
                        teamId: team.id,
                        amount: paymentAmount ? Number(paymentAmount) : team.amount_due,
                      })}
                      disabled={markPaidMutation.isPending}
                      className="px-4 py-2 rounded-lg text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-all disabled:opacity-50"
                    >
                      Confirm
                    </button>
                    <button
                      onClick={() => {
                        setShowPaymentModal(null);
                        setPaymentAmount("");
                      }}
                      className="px-4 py-2 rounded-lg text-sm font-medium bg-secondary hover:bg-secondary/80 transition-all"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {showGlobalLock && (
        <GlobalLockModal
          tournamentId={tournamentId}
          teams={teams.filter(t => t.registration_status === "Confirmed")}
          onClose={() => setShowGlobalLock(false)}
        />
      )}
    </div>
  );
}