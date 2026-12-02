import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Building2, CheckCircle2, Clock, XCircle } from "lucide-react";
import { toast } from "sonner";

const safe = (p, f = []) => p.catch(() => f);

export default function TournamentClubClaimsPanel({ tournamentId, competitionId }) {
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState(null);
  const { data: rows = [] } = useQuery({
    queryKey: ["organizer-club-claims", tournamentId, competitionId],
    queryFn: async () => {
      const groups = await Promise.all([
        tournamentId ? safe(skor.entities.ClubClaim.filter({ source_tournament_id: tournamentId }, "-created_date", 200), []) : [],
        competitionId ? safe(skor.entities.ClubClaim.filter({ source_competition_id: competitionId }, "-created_date", 200), []) : [],
      ]);
      const seen = new Set();
      return groups.flat().filter(row => {
        if (!row?.id || seen.has(row.id)) return false;
        seen.add(row.id);
        return row.approval_route === "tournament_organizer";
      });
    },
    enabled: !!(tournamentId || competitionId),
  });

  const pending = useMemo(() => rows.filter(row => String(row.status || "").toLowerCase() === "pending"), [rows]);

  const review = async (claim, approved) => {
    setBusyId(claim.id);
    try {
      const reviewer = await skor.auth.me();
      const reviewedAt = new Date().toISOString();
      await skor.entities.ClubClaim.update(claim.id, {
        status: approved ? "approved" : "rejected",
        reviewed_by: reviewer?.id || reviewer?.email || null,
        reviewed_at: reviewedAt,
        review_source: "tournament_organizer",
      });
      if (approved && claim.club_id) {
        await skor.entities.Club.update(claim.club_id, {
          claim_status: "claimed",
          owner_user_id: claim.claimant_user_id || null,
          owner_email: claim.claimant_email || null,
          manager_email: claim.claimant_email || null,
          manager_name: claim.claimant_name || null,
        });
      }
      qc.invalidateQueries({ queryKey: ["organizer-club-claims"] });
      qc.invalidateQueries({ queryKey: ["admin-club-claims"] });
      toast.success(approved ? `${claim.club_name || "Club"} claim approved` : `${claim.club_name || "Club"} claim rejected`);
    } catch (error) {
      toast.error(error?.message || "Could not review club claim");
    } finally {
      setBusyId(null);
    }
  };

  if (!rows.length) return null;

  return <section className="rounded-2xl border border-border/50 bg-card p-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-heading text-xl flex items-center gap-2"><Building2 className="h-5 w-5 text-primary" /> CLUB CLAIM VERIFICATION</h3><p className="text-sm text-muted-foreground">Claims from clubs introduced through this competition. Approval gives the claimant permanent club-manager access on SKOR Africa.</p></div>
      <Badge variant="outline" className="gap-1"><Clock className="h-3 w-3" /> {pending.length} pending</Badge>
    </div>
    <div className="space-y-2">{rows.map(claim => <div key={claim.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border/40 bg-secondary/40 p-3"><div className="min-w-[180px] flex-1"><p className="font-semibold text-sm">{claim.club_name || "Club"}</p><p className="text-xs text-muted-foreground">{claim.claimant_name || claim.claimant_email} · {String(claim.role || "manager").replaceAll("_", " ")}</p>{claim.proof_text && <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{claim.proof_text}</p>}</div><Badge variant="outline" className={String(claim.status).toLowerCase()==="approved"?"border-green-500/30 text-green-400":String(claim.status).toLowerCase()==="rejected"?"border-red-500/30 text-red-400":"border-amber-500/30 text-amber-400"}>{claim.status || "pending"}</Badge>{String(claim.status || "").toLowerCase()==="pending" && <><Button size="sm" disabled={busyId===claim.id} onClick={()=>review(claim,true)} className="gap-1"><CheckCircle2 className="h-3.5 w-3.5" />Approve</Button><Button size="sm" variant="outline" disabled={busyId===claim.id} onClick={()=>review(claim,false)} className="gap-1 text-red-400"><XCircle className="h-3.5 w-3.5" />Reject</Button></>}</div>)}</div>
  </section>;
}
