import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, ShieldCheck, XCircle, Building2, Clock, User } from "lucide-react";
import { toast } from "sonner";

const safe = (p, f = []) => p.catch(() => f);
const fmtDate = (d) => d ? new Date(d).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" }) : "—";

const STATUS_BADGE = {
  pending:  { color: "bg-amber-500/15 text-amber-400 border-amber-500/30",  label: "⏳ Pending" },
  approved: { color: "bg-green-500/15 text-green-400 border-green-500/30",  label: "✅ Approved" },
  rejected: { color: "bg-red-500/15 text-red-400 border-red-500/30",        label: "❌ Rejected" },
};

// ── Club Claims Section ────────────────────────────────────────────────────────
function ClubClaimsPanel() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("pending");

  const { data: claims = [], isLoading } = useQuery({
    queryKey: ["admin-club-claims"],
    queryFn: () => safe(skor.entities.ClubClaim.list("-created_date", 500), []),
  });

  const approveClaim = useMutation({
    mutationFn: async (claim) => {
      try {
        // 1. Approve the claim record
        const reviewer = await skor.auth.me();
        await skor.entities.ClubClaim.update(claim.id, {
          status: "approved",
          reviewed_at: new Date().toISOString(),
          reviewed_by: reviewer?.id || reviewer?.email || null,
          review_source: "skor_admin",
        });
        // 2. Update the Club entity to mark it as claimed
        if (claim.club_id) {
          await skor.entities.Club.update(claim.club_id, {
            claim_status: "claimed",
            owner_email: claim.claimant_email,
            owner_user_id: claim.claimant_user_id,
          }).catch(() => null);
        }
        return claim;
      } catch (error) {
        console.error("Approval error:", error);
        throw error;
      }
    },
    onSuccess: (claim) => {
      qc.invalidateQueries({ queryKey: ["admin-club-claims"] });
      toast.success(`Club claim approved for ${claim.claimant_name || claim.claimant_email}`);
    },
    onError: (e) => {
      console.error("Approval mutation error:", e);
      toast.error(e?.message || "Approval failed");
    },
  });

  const rejectClaim = useMutation({
    mutationFn: async (claim) => {
      const reviewer = await skor.auth.me();
      return skor.entities.ClubClaim.update(claim.id, {
        status: "rejected",
        reviewed_at: new Date().toISOString(),
        reviewed_by: reviewer?.id || reviewer?.email || null,
        review_source: "skor_admin",
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-club-claims"] });
      toast.success("Claim rejected");
    },
    onError: (e) => toast.error(e?.message || "Rejection failed"),
  });

  const filtered = filter === "all" ? claims : claims.filter(c => c.status === filter);
  const counts = {
    pending: claims.filter(c => c.status === "pending").length,
    approved: claims.filter(c => c.status === "approved").length,
    rejected: claims.filter(c => c.status === "rejected").length,
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-heading text-xl flex items-center gap-2">
            <Building2 className="w-5 h-5 text-primary" /> Club Ownership Claims
          </h3>
          <p className="text-sm text-muted-foreground">
            Review and approve club ownership requests from managers and coaches.
          </p>
        </div>
        {counts.pending > 0 && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-xs font-bold text-amber-400">{counts.pending} awaiting review</span>
          </div>
        )}
      </div>

      {/* Filter buttons */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "pending",  label: `Pending (${counts.pending})` },
          { key: "approved", label: `Approved (${counts.approved})` },
          { key: "rejected", label: `Rejected (${counts.rejected})` },
          { key: "all",      label: `All (${claims.length})` },
        ].map(({ key, label }) => (
          <Button key={key} size="sm" variant={filter === key ? "default" : "outline"}
            onClick={() => setFilter(key)}>{label}</Button>
        ))}
      </div>

      {/* Claims table */}
      <div className="rounded-xl border border-border/50 bg-card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Loading claims...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">
            No {filter === "all" ? "" : filter} club claims.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-secondary text-muted-foreground">
              <tr>
                <th className="p-3 text-left">Club</th>
                <th className="p-3 text-left">Claimant</th>
                <th className="p-3 text-center">Role</th>
                <th className="p-3 text-left">Proof</th>
                <th className="p-3 text-center">Date</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(claim => {
                const statusCfg = STATUS_BADGE[claim.status] || STATUS_BADGE.pending;
                return (
                  <tr key={claim.id} className="border-t border-border/40 hover:bg-secondary/30 transition-colors">
                    {/* Club */}
                    <td className="p-3">
                      <p className="font-semibold text-foreground">{claim.club_name || claim.club_id || "—"}</p>
                    </td>

                    {/* Claimant */}
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                          <User className="w-3.5 h-3.5 text-primary" />
                        </div>
                        <div>
                          <p className="font-medium">{claim.claimant_name || "—"}</p>
                          <p className="text-xs text-muted-foreground">{claim.claimant_email}</p>
                        </div>
                      </div>
                    </td>

                    {/* Role */}
                    <td className="p-3 text-center">
                      <Badge variant="outline" className="capitalize">
                        {claim.role?.replace(/_/g, " ") || "—"}
                      </Badge>
                    </td>

                    {/* Proof */}
                    <td className="p-3 max-w-[200px]">
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {claim.proof_text || "No proof provided"}
                      </p>
                    </td>

                    {/* Date */}
                    <td className="p-3 text-center text-xs text-muted-foreground">
                      {fmtDate(claim.created_date)}
                    </td>

                    {/* Status */}
                    <td className="p-3 text-center">
                      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold border ${statusCfg.color}`}>
                        {statusCfg.label}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="p-3">
                      {claim.status === "pending" && (
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="outline"
                            className="border-green-500/40 text-green-400 hover:bg-green-500/10"
                            onClick={() => approveClaim.mutate(claim)}
                            disabled={approveClaim.isPending}>
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Approve
                          </Button>
                          <Button size="sm" variant="outline"
                            className="border-red-500/40 text-red-400 hover:bg-red-500/10"
                            onClick={() => rejectClaim.mutate(claim)}
                            disabled={rejectClaim.isPending}>
                            <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                          </Button>
                        </div>
                      )}
                      {claim.status === "approved" && (
                        <div className="flex justify-end">
                          <Button size="sm" variant="outline"
                            className="border-red-500/40 text-red-400 hover:bg-red-500/10"
                            onClick={() => rejectClaim.mutate(claim)}>
                            Revoke
                          </Button>
                        </div>
                      )}
                      {claim.status === "rejected" && (
                        <div className="flex justify-end">
                          <Button size="sm" variant="outline"
                            onClick={() => approveClaim.mutate(claim)}>
                            Reconsider
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── Player / Entity Verification Section ──────────────────────────────────────
function VerificationRequestsPanel() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("pending");

  const { data: requests = [] } = useQuery({
    queryKey: ["verification-requests"],
    queryFn: () => safe(skor.entities.VerificationRequest.list("-created_date", 1000), []),
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }) => skor.entities.VerificationRequest.update(id, {
      status,
      reviewed_at: new Date().toISOString(),
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["verification-requests"] });
      toast.success("Verification status updated");
    },
    onError: (e) => toast.error(e?.message || "Update failed"),
  });

  const rows = filter === "all" ? requests : requests.filter(r => r.status === filter);
  const counts = useMemo(() => ({
    pending: requests.filter(r => r.status === "pending").length,
    approved: requests.filter(r => r.status === "approved").length,
    rejected: requests.filter(r => r.status === "rejected").length,
  }), [requests]);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-heading text-xl flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-primary" /> Player & Entity Verification
        </h3>
        <p className="text-sm text-muted-foreground">
          Approve verified badges for players, clubs, competitions and organizers.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: "pending",  label: `Pending (${counts.pending})` },
          { key: "approved", label: `Approved (${counts.approved})` },
          { key: "rejected", label: `Rejected (${counts.rejected})` },
          { key: "all",      label: `All (${requests.length})` },
        ].map(({ key, label }) => (
          <Button key={key} size="sm" variant={filter === key ? "default" : "outline"}
            onClick={() => setFilter(key)}>{label}</Button>
        ))}
      </div>

      <div className="rounded-xl border border-border/50 bg-card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-secondary text-muted-foreground">
            <tr>
              <th className="p-3 text-left">Name</th>
              <th className="p-3">Type</th>
              <th className="p-3">Level</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} className="border-t border-border/40">
                <td className="p-3">
                  <p className="font-medium">{r.entity_name}</p>
                  <p className="text-xs text-muted-foreground">{r.reason || "No reason provided"}</p>
                </td>
                <td className="p-3 text-center">{r.entity_type}</td>
                <td className="p-3 text-center">
                  <Badge variant="outline">{r.verification_level || "basic"}</Badge>
                </td>
                <td className="p-3 text-center"><Badge>{r.status}</Badge></td>
                <td className="p-3">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline"
                      onClick={() => updateStatus.mutate({ id: r.id, status: "approved" })}>
                      <CheckCircle2 className="w-4 h-4 mr-1" /> Approve
                    </Button>
                    <Button size="sm" variant="outline"
                      onClick={() => updateStatus.mutate({ id: r.id, status: "rejected" })}>
                      <XCircle className="w-4 h-4 mr-1" /> Reject
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan="5" className="p-8 text-center text-muted-foreground">
                No {filter === "all" ? "" : filter} verification requests.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────
export default function AdminVerification() {
  const [section, setSection] = useState("club-claims");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-primary" /> Verification & Claims
        </h2>
        <p className="text-sm text-muted-foreground">
          Manage club ownership claims and player verification requests.
        </p>
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-1 border-b border-border">
        {[
          { key: "club-claims",    label: "🏟️ Club Claims" },
          { key: "player-verify",  label: "🛡️ Player Verification" },
        ].map(({ key, label }) => (
          <button key={key} onClick={() => setSection(key)}
            className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 ${
              section === key
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}>
            {label}
          </button>
        ))}
      </div>

      {section === "club-claims"   && <ClubClaimsPanel />}
      {section === "player-verify" && <VerificationRequestsPanel />}
    </div>
  );
}