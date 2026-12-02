import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { approveAndLockLineup, getPendingLineups } from "@/lib/matchDesk";

/** On the Match Desk: lineups for this match that still need the organiser, with one-tap "Approve & lock". */
export default function DeskLineupBar({ match, onChanged }) {
  const qc = useQueryClient();
  const key = ["pending-lineups", match?.tournament_id];
  const { data = [] } = useQuery({ queryKey: key, queryFn: () => getPendingLineups(match.tournament_id), enabled: !!match?.tournament_id, retry: false, refetchInterval: 30000 });
  const [busy, setBusy] = useState(null);
  const mine = data.filter((l) => l.match_id === match.id);
  const teams = [[match.home_team_id, match.home_team_name], [match.away_team_id, match.away_team_name]];
  if (!mine.length) return null;
  const approve = async (l) => {
    setBusy(l.submission_id);
    try { await approveAndLockLineup(l.submission_id); toast.success(`${l.team} lineup approved and locked`); qc.invalidateQueries({ queryKey: key }); onChanged?.(); }
    catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  return (
    <div className="mx-auto mt-3 max-w-[1500px] px-4">
      <div className="rounded-2xl border border-[#BFFE00]/30 bg-[#BFFE00]/[.06] p-3">
        <p className="flex items-center gap-2 text-sm font-black text-[#D9FF74]"><ClipboardList className="h-4 w-4" />Lineups waiting for your approval</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {teams.map(([tid, name]) => {
            const l = mine.find((x) => x.team_id === tid);
            return (
              <div key={tid} className="flex items-center gap-3 rounded-xl bg-black/25 px-3 py-2">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-white">{name}</p><p className="text-[11px] text-white/55">{l ? `${l.status === "APPROVED" ? "Approved, not locked" : "Submitted"} · ${l.starters} starters, ${l.subs} subs` : "No lineup waiting"}</p></div>
                {l && <button type="button" disabled={busy === l.submission_id} onClick={() => approve(l)} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#BFFE00] px-3 text-xs font-black text-black disabled:opacity-50">{busy === l.submission_id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Approve & lock</button>}
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-white/50">Not approved by kick-off? SKOR locks the submitted lineups automatically when you start the match. <Link to={`/competition-operations/lineups?match=${encodeURIComponent(match.id)}`} className="font-bold text-[#BFFE00]">Review in detail</Link></p>
      </div>
    </div>
  );
}
