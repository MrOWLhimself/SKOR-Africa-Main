import React from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserCheck } from "lucide-react";
import { toast } from "sonner";
import { coachRequests, decideCoachRequest, roleLabel } from "@/lib/coach";

/** Organiser "Today" card: coaches asking to join teams in this competition. Hidden when there are none. */
export default function CoachRequestsTask({ tournamentId }) {
  const qc = useQueryClient();
  const { data: rows = [] } = useQuery({ queryKey: ["coach-requests", tournamentId], queryFn: () => coachRequests(tournamentId), enabled: !!tournamentId, retry: false, refetchInterval: 300000 });
  if (!rows.length) return null;
  const decide = async (r, ok) => {
    const reason = ok ? null : window.prompt(`Why are you declining ${r.coach}? (they will see this)`);
    if (!ok && reason === null) return;
    try { await decideCoachRequest(r.id, ok, reason); toast.success(ok ? `${r.coach} approved for ${r.team}` : "Request declined"); qc.invalidateQueries({ queryKey: ["coach-requests", tournamentId] }); }
    catch (e) { toast.error(e.message); }
  };
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-2"><UserCheck className="h-4 w-4 text-primary" /><h3 className="font-bold">Coaches to approve</h3><span className="ml-auto rounded-full bg-secondary px-2 py-0.5 text-xs font-black">{rows.length}</span></div>
      <p className="mt-1 text-xs text-muted-foreground">Approved head and assistant coaches can submit their team's lineups.</p>
      <div className="mt-2 divide-y divide-border/60">{rows.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
          <div className="min-w-0 flex-1"><Link to={`/coach/${encodeURIComponent(r.coach_slug)}`} className="font-bold hover:underline">{r.coach}</Link>
            <p className="text-xs text-muted-foreground">{roleLabel(r.role)} · {r.team}{r.license ? ` · ${r.license}` : ""}{r.experience ? ` · ${r.experience} yrs` : ""}</p></div>
          <button type="button" onClick={() => decide(r, true)} className="min-h-9 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground">Approve</button>
          <button type="button" onClick={() => decide(r, false)} className="min-h-9 rounded-xl border border-border px-3 text-xs font-bold">Decline</button>
        </div>))}</div>
    </section>
  );
}
