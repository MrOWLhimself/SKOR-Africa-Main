import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, Eye, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { approveAndLockLineup, getPendingLineups } from "@/lib/matchDesk";

/** Organiser dashboard: every lineup waiting for approval in this competition, shown at the top so it can't be missed. */
export default function PendingLineupsPanel({ tournamentId }) {
  const qc = useQueryClient();
  const key = ["pending-lineups", tournamentId];
  const { data = [] } = useQuery({ queryKey: key, queryFn: () => getPendingLineups(tournamentId), enabled: !!tournamentId, retry: false, refetchInterval: 60000 });
  const [busy, setBusy] = useState(null);
  if (!data.length) return null;
  const approve = async (l) => {
    setBusy(l.submission_id);
    try { await approveAndLockLineup(l.submission_id); toast.success(`${l.team} lineup approved and locked`); qc.invalidateQueries({ queryKey: key }); }
    catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  const byMatch = [...new Map(data.map((l) => [l.match_id, l])).values()];
  return (
    <section className="mb-5 rounded-2xl border border-primary/40 bg-primary/[.06] p-4">
      <p className="flex items-center gap-2 font-heading text-xl"><ClipboardList className="h-5 w-5 text-primary" />{data.length} lineup{data.length === 1 ? "" : "s"} waiting for your approval</p>
      <p className="text-xs text-muted-foreground">Approve and lock before kick-off. If you don't, SKOR locks submitted lineups automatically when the match starts.</p>
      <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
        {byMatch.map((m) => (
          <li key={m.match_id} className="p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold">{m.home} vs {m.away}<span className="ml-2 text-xs font-normal text-muted-foreground">{[m.date, m.time, m.match_status].filter(Boolean).join(" · ")}</span></p>
              <Link to={`/competition-operations/lineups?match=${encodeURIComponent(m.match_id)}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-bold"><Eye className="h-4 w-4" />Review</Link>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {data.filter((l) => l.match_id === m.match_id).map((l) => (
                <button key={l.submission_id} type="button" disabled={busy === l.submission_id} onClick={() => approve(l)} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-black text-primary-foreground disabled:opacity-50">
                  {busy === l.submission_id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Approve & lock {l.team} ({l.starters}+{l.subs})
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
