import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserCheck } from "lucide-react";
import { toast } from "sonner";
import { coachRequests, decideCoachRequest, roleLabel } from "@/lib/coach";

/** Organiser "Today" card: coaches asking to join teams in this competition. Hidden when there are none. */
export default function CoachRequestsTask({ tournamentId, teamIds, showEmpty = false }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(null);
  const { data = [], isLoading, error, refetch } = useQuery({ queryKey: ["coach-requests", tournamentId], queryFn: () => coachRequests(tournamentId), enabled: !!tournamentId || !!teamIds?.length, retry: false, refetchInterval: 300000 });
  const rows = teamIds ? data.filter((r) => teamIds.includes(r.team_id)) : data;
  if (error) return <section className="rounded-2xl border border-border p-4"><p>Could not load coach requests.</p><button type="button" onClick={() => refetch()} className="mt-2 underline">Try again</button></section>;
  if (isLoading && (tournamentId || teamIds?.length)) return <p role="status">Loading coach requests...</p>;
  if (!rows.length && !showEmpty) return null;
  const decide = async (r, ok) => {
    const reason = ok ? null : window.prompt(`Why are you declining ${r.coach}? (they will see this)`);
    if (!ok && reason === null) return;
    if (busy) return;
    setBusy(r.id);
    try { await decideCoachRequest(r.id, ok, reason); toast.success(ok ? `${r.coach} approved for ${r.team}` : "Request declined"); qc.invalidateQueries({ queryKey: ["coach-requests"] }); qc.invalidateQueries({ queryKey: ["coach-dashboard"] }); qc.invalidateQueries({ queryKey: ["club-hub"] }); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(null); }
  };
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-2"><UserCheck className="h-4 w-4 text-primary" /><h3 className="font-bold">Coaches to approve</h3><span className="ml-auto rounded-full bg-secondary px-2 py-0.5 text-xs font-black">{rows.length}</span></div>
      <p className="mt-1 text-xs text-muted-foreground">Approved head and assistant coaches can submit their team's lineups.</p>
      {!rows.length && <p className="mt-3 text-sm text-muted-foreground">No coach requests waiting for approval.</p>}
      <div className="mt-2 divide-y divide-border/60">{rows.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
          <div className="min-w-0 flex-1"><Link to={`/coach/${encodeURIComponent(r.coach_slug)}`} className="font-bold hover:underline">{r.coach}</Link>
            <p className="text-xs text-muted-foreground">{roleLabel(r.role)} · {r.team}{r.license ? ` · ${r.license}` : ""}{r.experience ? ` · ${r.experience} yrs` : ""}</p></div>
          <button type="button" disabled={!!busy} onClick={() => decide(r, true)} className="min-h-9 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground">Approve</button>
          <button type="button" disabled={!!busy} onClick={() => decide(r, false)} className="min-h-9 rounded-xl border border-border px-3 text-xs font-bold">Decline</button>
        </div>))}</div>
    </section>
  );
}
