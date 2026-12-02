import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";

const age = (d) => { if (!d) return null; const b = new Date(d); if (Number.isNaN(b.getTime())) return null; const n = new Date(); let y = n.getFullYear() - b.getFullYear(); if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) y -= 1; return y; };

/** Organiser review of individual athlete entries: /organizer/athlete-entries?tournament=ID */
export default function AthleteEntriesReview() {
  const id = new URLSearchParams(window.location.search).get("tournament");
  const qc = useQueryClient();
  const [filter, setFilter] = useState("pending");
  const [busy, setBusy] = useState(null);
  const { data: rows = [], isLoading, error } = useQuery({ queryKey: ["athlete-entries", id], enabled: !!id, queryFn: async () => { const { data, error: e } = await supabase.rpc("skor_athlete_entries", { p_tournament_id: id }); if (e) throw e; return data || []; } });
  const act = async (teamId, action) => {
    const note = action === "reject" ? window.prompt("Reason for rejecting (sent to the athlete)") : null;
    if (action === "reject" && !note) return;
    setBusy(teamId);
    try { const { error: e } = await supabase.rpc("skor_review_athlete_entry", { p_team_id: teamId, p_action: action, p_note: note }); if (e) throw e; toast.success(action === "approve" ? "Approved" : "Rejected"); qc.invalidateQueries({ queryKey: ["athlete-entries", id] }); }
    catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };
  const link = `${window.location.origin}/register/athlete?tournament=${encodeURIComponent(id || "")}`;
  const shown = rows.filter((r) => filter === "all" || r.status === filter);
  const count = (s) => rows.filter((r) => r.status === s).length;
  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[10px] font-black uppercase tracking-[.2em] text-primary">Organiser</p><h1 className="font-heading text-3xl">Athlete entries</h1></div>
        <button type="button" onClick={() => { navigator.clipboard?.writeText(link); toast.success("Entry link copied"); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm font-bold"><Copy className="h-4 w-4" />Copy entry link</button>
      </div>
      <div className="flex flex-wrap gap-2">{[["pending", "Waiting"], ["approved", "Approved"], ["rejected", "Rejected"], ["all", "All"]].map(([k, l]) => <button key={k} type="button" onClick={() => setFilter(k)} className={`min-h-10 rounded-xl px-3 text-sm font-bold ${filter === k ? "bg-primary text-primary-foreground" : "border border-border"}`}>{l}{k !== "all" ? ` (${count(k)})` : ""}</button>)}</div>
      {isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : error ? <p className="text-sm text-destructive">{error.message}</p> : !shown.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">No entries here yet. Share the entry link with athletes.</p> : (
        <ul className="space-y-3">
          {shown.map((r) => (
            <li key={r.team_id} className="rounded-2xl border border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-black">{r.name}</p>
                  <p className="text-xs text-muted-foreground">{r.event_type.replace("_", " ")}{r.category ? ` · ${r.category}` : ""}{r.club_or_school ? ` · ${r.club_or_school}` : ""} · {new Date(r.created_at).toLocaleDateString()}</p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-black uppercase ${r.status === "approved" ? "bg-primary/15 text-primary" : r.status === "rejected" ? "bg-destructive/15 text-destructive" : "bg-amber-400/15 text-amber-500"}`}>{r.status}</span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {r.players.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 rounded-xl bg-secondary/50 p-2">
                    {p.photo_url ? <img src={p.photo_url} alt="" className="h-11 w-11 rounded-lg object-cover" /> : <span className="h-11 w-11 rounded-lg bg-secondary" />}
                    <div className="min-w-0 text-xs"><p className="truncate text-sm font-bold">{p.name}</p><p className="text-muted-foreground">{[p.gender, age(p.date_of_birth) != null ? `${age(p.date_of_birth)} yrs` : null, p.phone, p.email].filter(Boolean).join(" · ")}</p></div>
                  </div>
                ))}
              </div>
              {r.review_note && <p className="mt-2 text-xs text-muted-foreground">Note: {r.review_note}</p>}
              {r.status === "pending" && <div className="mt-3 flex gap-2"><button type="button" disabled={busy === r.team_id} onClick={() => act(r.team_id, "approve")} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50"><Check className="h-4 w-4" />Approve</button><button type="button" disabled={busy === r.team_id} onClick={() => act(r.team_id, "reject")} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border px-4 text-sm font-bold disabled:opacity-50"><X className="h-4 w-4" />Reject</button></div>}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
