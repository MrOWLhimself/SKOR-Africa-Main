import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, RotateCcw, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import EditCompetitionPlayer from "@/components/team/EditCompetitionPlayer";
import { removeCompetitionPlayer, squadSizeMessage } from "@/lib/competitionSquad";
import { playerReviewState } from "@/lib/competitionSquadRules";
import { FIELD_LABELS, listChangeRequests, reviewChangeRequest } from "@/lib/playerEdits";

const show = (k, v) => (k === "photo_url" ? null : v === null || v === undefined || v === "" ? "—" : String(v));

const TONE = {
  approved: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-200",
  rejected: "border-red-500/30 bg-red-500/10 text-red-300",
  withdrawn: "border-border bg-secondary text-muted-foreground",
};

/** Organiser view of one club's submitted competition squad: view, edit, remove, approve per player or all at once. */
export default function OrganizerSquadReview({ registration, limits = {}, onReviewSquad, reviewing }) {
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState(null);
  const key = ["organizer-squad", registration.team_id, registration.tournament_id];
  const { data: players = [], isLoading, error } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("tournament_players")
        .select("id,display_name,position,jersey_number,photo_url,status,registration_status,profile_id,team_id,tournament_id")
        .eq("team_id", registration.team_id).eq("tournament_id", registration.tournament_id)
        .order("jersey_number", { ascending: true, nullsFirst: false }).order("display_name");
      if (e) throw e;
      return data || [];
    },
    enabled: !!registration.team_id && !!registration.tournament_id,
  });
  const reqKey = ["organizer-change-requests", registration.tournament_id, registration.team_id];
  const { data: requests = [] } = useQuery({ queryKey: reqKey, enabled: !!registration.team_id && !!registration.tournament_id, queryFn: () => listChangeRequests(registration.tournament_id, registration.team_id, "pending").catch(() => []), staleTime: 30000 });
  const decide = async (r, decision) => {
    const note = decision === "reject" ? window.prompt("Reason for the club (optional)") ?? null : null;
    setBusyId(r.id);
    try { await reviewChangeRequest(r.id, decision, note); toast.success(decision === "approve" ? `Change approved for ${r.player_name}` : `Change rejected for ${r.player_name}`); refresh(); }
    catch (e) { toast.error(e.message || "Could not review the change"); } finally { setBusyId(null); }
  };
  const refresh = () => {
    qc.invalidateQueries({ queryKey: reqKey });
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["reg-dash-squad-counts"] });
    qc.invalidateQueries({ queryKey: ["reg-dash-regs"] });
  };
  const review = async (p, decision) => {
    setBusyId(p.id);
    try {
      const { error: e } = await supabase.rpc("organizer_review_tournament_player", { p_player_id: p.id, p_decision: decision });
      if (e) throw e;
      toast.success(decision === "approved" ? `${p.display_name} approved` : decision === "rejected" ? `${p.display_name} rejected` : `${p.display_name} set back to pending`);
      refresh();
    } catch (e) { toast.error(e.message || "Could not update player"); } finally { setBusyId(null); }
  };
  const remove = async (p) => {
    if (!window.confirm(`Remove ${p.display_name} from ${registration.team_name || "this squad"}?`)) return;
    setBusyId(p.id);
    try { await removeCompetitionPlayer(p.id); toast.success(`${p.display_name} removed`); refresh(); }
    catch (e) { toast.error(e.message); } finally { setBusyId(null); }
  };

  const live = players.filter((p) => playerReviewState(p) !== "withdrawn");
  const counts = live.reduce((a, p) => { a[playerReviewState(p)] = (a[playerReviewState(p)] || 0) + 1; return a; }, {});
  const size = squadSizeMessage(live.length, limits);
  const squadApproved = String(registration.squad_submission_status || "").toLowerCase() === "approved";

  if (isLoading) return <p className="flex items-center gap-2 py-3 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Loading squad…</p>;
  if (error) return <p className="py-3 text-xs text-red-400">{error.message}</p>;

  return (
    <div className="mt-3 rounded-xl border border-border/60 bg-background/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Submitted players ({live.length}{limits.max ? ` / ${limits.max}` : ""})</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{counts.approved || 0} approved · {counts.pending || 0} awaiting · {counts.rejected || 0} rejected. Only approved players can be picked for a match lineup.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!!live.length && !squadApproved && <Button size="sm" onClick={() => onReviewSquad(registration, "approved")} disabled={reviewing || (limits.max && live.length > limits.max)} className="gap-1.5"><CheckCircle2 className="h-3.5 w-3.5" />Approve all</Button>}
          {!!live.length && <Button size="sm" variant="outline" onClick={() => onReviewSquad(registration, "rejected")} disabled={reviewing} className="gap-1.5 text-red-400"><XCircle className="h-3.5 w-3.5" />Return to club</Button>}
        </div>
      </div>
      {requests.length > 0 && <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
        <p className="text-xs font-bold uppercase tracking-wider text-amber-300">Change requests from the club ({requests.length})</p>
        <ul className="mt-2 space-y-3">{requests.map((r) => <li key={r.id} className="rounded-lg border border-border/40 bg-background/50 p-3">
          <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-bold">{r.player_name}</span>{r.reason && <span className="text-xs text-muted-foreground">“{r.reason}”</span>}<span className="ml-auto flex gap-1">
            <Button size="sm" disabled={busyId === r.id} onClick={() => decide(r, "approve")} className="h-8 gap-1"><CheckCircle2 className="h-3.5 w-3.5" />Approve</Button>
            <Button size="sm" variant="outline" disabled={busyId === r.id} onClick={() => decide(r, "reject")} className="h-8 gap-1 text-red-400"><XCircle className="h-3.5 w-3.5" />Reject</Button></span></div>
          <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2">{Object.entries(r.changes || {}).map(([k, v]) => <li key={k} className="flex flex-wrap items-center gap-1.5"><span className="font-semibold text-muted-foreground">{FIELD_LABELS[k] || k}:</span>{k === "photo_url" ? <><img src={r.previous?.photo_url || ""} alt="" className={`h-8 w-8 rounded object-cover ${r.previous?.photo_url ? "" : "hidden"}`} /><span>→</span><img src={v} alt="New photo" className="h-8 w-8 rounded object-cover" /></> : <><span className="line-through opacity-60">{show(k, r.previous?.[k])}</span><span>→</span><span className="font-bold text-foreground">{show(k, v)}</span></>}</li>)}</ul>
        </li>)}</ul>
      </div>}
      {size.tone !== "ok" && <p className={`mt-2 rounded-lg border p-2 text-xs ${size.tone === "bad" ? "border-red-500/40 bg-red-500/10 text-red-300" : "border-amber-500/40 bg-amber-500/10 text-amber-200"}`}>{size.text}{size.tone === "bad" ? " Remove players or return the squad to the club." : ""}</p>}
      {!live.length ? <p className="mt-3 rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">This club has not registered any players for this competition yet.</p> : (
        <ul className="mt-3 divide-y divide-border/40">
          {live.map((p) => {
            const st = playerReviewState(p);
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary/10 font-mono text-sm font-black text-primary">{p.jersey_number ?? "–"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{p.display_name}</span>
                  <span className="block text-[11px] text-muted-foreground">{p.position || "Position not set"}</span>
                </span>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold capitalize ${TONE[st]}`}>{st === "pending" ? "awaiting" : st}</span>
                <span className="flex items-center gap-1">
                  {st !== "approved" && <button type="button" disabled={busyId === p.id} onClick={() => review(p, "approved")} aria-label={`Approve ${p.display_name}`} className="grid h-9 w-9 place-items-center rounded-lg text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-40"><CheckCircle2 className="h-4 w-4" /></button>}
                  {st !== "rejected" && <button type="button" disabled={busyId === p.id} onClick={() => review(p, "rejected")} aria-label={`Reject ${p.display_name}`} className="grid h-9 w-9 place-items-center rounded-lg text-amber-300 hover:bg-amber-500/10 disabled:opacity-40"><XCircle className="h-4 w-4" /></button>}
                  {st !== "pending" && <button type="button" disabled={busyId === p.id} onClick={() => review(p, "pending")} aria-label={`Set ${p.display_name} back to awaiting`} className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-white/5 disabled:opacity-40"><RotateCcw className="h-4 w-4" /></button>}
                  <EditCompetitionPlayer player={p} onChanged={refresh} />
                  <button type="button" disabled={busyId === p.id} onClick={() => remove(p)} aria-label={`Remove ${p.display_name}`} className="grid h-9 w-9 place-items-center rounded-lg text-red-300 hover:bg-red-500/10 disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
