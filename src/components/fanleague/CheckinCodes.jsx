import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, KeyRound, Loader2, MapPin, X } from "lucide-react";
import { flAttendance, flCheckinReview, flCodes, flGet } from "@/lib/fanLeagueEngine";

/** Live 4-digit check-in codes (changes every minute). Organisers see every live match; match officials see their own. */
export function CheckinCodes({ leagueId, matchId = null, compact = false }) {
  const { data, refetch } = useQuery({ queryKey: ["fl", "codes", leagueId], queryFn: () => flCodes(leagueId), enabled: !!leagueId, refetchInterval: 5000 });
  const [left, setLeft] = useState(60);
  useEffect(() => { setLeft(data?.seconds_left ?? 60); }, [data?.seconds_left]);
  useEffect(() => { const t = setInterval(() => setLeft((s) => { if (s <= 1) { refetch(); return 60; } return s - 1; }), 1000); return () => clearInterval(t); }, [refetch]);
  if (!data || data.method !== "location_code") return null;
  const list = (data.matches || []).filter((m) => !matchId || m.id === matchId);
  if (!list.length) return compact ? null : <p className="rounded-2xl border border-border p-3 text-sm text-muted-foreground">Matchday codes appear here when a match is live.</p>;
  return (
    <div className="space-y-2">
      {list.map((m) => (
        <div key={m.id} className="rounded-2xl border border-primary/40 bg-primary/10 p-4 text-center">
          <p className="flex items-center justify-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-primary"><KeyRound className="h-3.5 w-3.5" />Fan check-in code · {m.home} vs {m.away}</p>
          <p className="mt-1 font-heading text-6xl tracking-[.25em] tabular-nums" aria-live="polite">{m.open ? m.code : "----"}</p>
          <p className="text-xs text-muted-foreground">{m.open ? `Changes in ${left}s · read it out or show this screen` : "Check-in is closed for this match"} · {m.checked_in} checked in{m.pending ? ` · ${m.pending} waiting for approval` : ""}</p>
        </div>
      ))}
    </div>
  );
}

/** Small wrapper for the match official console: finds the competition's Fan League, shows the code for this match. */
export function OfficialCheckinCode({ tournamentId, matchId }) {
  const { data } = useQuery({ queryKey: ["fl", "get", tournamentId, "official"], queryFn: () => flGet(tournamentId), enabled: !!tournamentId, staleTime: 60000 });
  if (!data?.found || data.league?.status !== "published" || data.league?.checkin?.method !== "location_code") return null;
  return <CheckinCodes leagueId={data.league.id} matchId={matchId} compact />;
}

/** Check-ins the system couldn't verify (no location, weak GPS, edge of the venue). No points until approved. */
export function CheckinReviewQueue({ league, onChanged }) {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({ queryKey: ["fl", "att", league.id, "all"], queryFn: () => flAttendance(league.id, null), refetchInterval: 15000 });
  const [busy, setBusy] = useState(""), [picked, setPicked] = useState([]);
  const pending = data.filter((c) => c.status === "pending");
  const review = async (ids, approve) => {
    let note = null;
    if (!approve) { note = window.prompt("Reason for rejecting (saved in the audit log):"); if (!note) return; }
    setBusy(approve ? "a" : "r");
    try { const r = await flCheckinReview(league.id, ids, approve, note); toast.success(`${r.updated} check-in${r.updated === 1 ? "" : "s"} ${approve ? "approved" : "rejected"}`); setPicked([]); qc.invalidateQueries({ queryKey: ["fl"] }); onChanged?.(); }
    catch (e) { toast.error(e.message); } finally { setBusy(""); }
  };
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-primary" />;
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-black"><MapPin className="h-4 w-4 text-primary" />Check-ins to approve ({pending.length})</p>
        {pending.length > 0 && <div className="flex gap-2">
          <button type="button" disabled={!!busy || !picked.length} onClick={() => review(picked, true)} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-black text-primary-foreground disabled:opacity-50"><Check className="h-3.5 w-3.5" />Approve selected</button>
          <button type="button" disabled={!!busy || !picked.length} onClick={() => review(picked, false)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-3 text-xs font-bold disabled:opacity-50"><X className="h-3.5 w-3.5" />Reject</button>
        </div>}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">These fans tapped check-in but their phone couldn't prove they were at the ground (no location, weak GPS or at the edge of the venue area). Approve the ones you saw there. Points are added only when you approve.</p>
      {pending.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Nothing waiting.</p> : (
        <div className="mt-2 divide-y divide-border/60">
          <label className="flex items-center gap-2 py-2 text-xs font-bold text-muted-foreground"><input type="checkbox" checked={picked.length === pending.length} onChange={(e) => setPicked(e.target.checked ? pending.map((c) => c.id) : [])} className="h-4 w-4" />Select all</label>
          {pending.map((c) => (
            <label key={c.id} className="flex cursor-pointer flex-wrap items-center gap-2 py-2.5 text-sm">
              <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setPicked((x) => (e.target.checked ? [...x, c.id] : x.filter((i) => i !== c.id)))} className="h-4 w-4" />
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{c.fan}{c.group ? <span className="font-normal text-muted-foreground"> · {c.group}</span> : null}</span>
                <span className="block truncate text-[11px] text-muted-foreground">{c.match} · {new Date(c.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · {c.flag_reason}</span></span>
              <button type="button" disabled={!!busy} onClick={(e) => { e.preventDefault(); review([c.id], true); }} className="rounded-lg border border-border px-2 py-1 text-[11px] font-bold">Approve</button>
            </label>
          ))}
        </div>
      )}
    </section>
  );
}
