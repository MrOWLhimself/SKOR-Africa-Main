import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Check, Copy, Link2, Pencil, Search, ShieldCheck, UserX, Users } from "lucide-react";
import PlayerEditDialog from "@/components/club/PlayerEditDialog";
import { toast } from "sonner";

const safe = (p, f = []) => p.catch(() => f);
const statusClass = status => {
  const s = String(status || "").toLowerCase();
  if (s === "active") return "text-green-400 border-green-500/30";
  if (s === "pending" || s === "invited") return "text-amber-400 border-amber-500/30";
  if (s === "rejected" || s === "declined") return "text-red-400 border-red-500/30";
  return "text-muted-foreground border-border";
};

export default function ClubPlayerRosterFlow({ club }) {
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState(null);
  const [copied, setCopied] = useState(false);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["club-permanent-player-roster", club?.id],
    queryFn: () => safe(skor.entities.TeamPlayer.filter({ club_id: club.id }, "-created_date", 300), []),
    enabled: !!club?.id,
  });

  const pending = useMemo(() => rows.filter(r => ["pending", "invited"].includes(String(r.status || "").toLowerCase())), [rows]);
  const active = useMemo(() => rows.filter(r => ["active", "injured"].includes(String(r.status || "").toLowerCase())), [rows]);
  const history = useMemo(() => rows.filter(r => ["rejected", "declined", "released"].includes(String(r.status || "").toLowerCase())), [rows]);
  const visibleActive = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return active;
    return active.filter(p => [p.display_name, p.position, p.jersey_number].some(value => String(value || "").toLowerCase().includes(query)));
  }, [active, search]);
  const inviteUrl = `${window.location.origin}/clubs/${club?.slug || club?.id}/join?club_id=${encodeURIComponent(club?.id || "")}`;

  const copy = async () => {
    try { await navigator.clipboard.writeText(inviteUrl); setCopied(true); toast.success("Player invitation link copied"); setTimeout(() => setCopied(false), 1800); }
    catch { toast.error("Could not copy invitation link"); }
  };

  const review = async (row, status) => {
    setBusyId(row.id);
    try {
      await skor.entities.TeamPlayer.update(row.id, {
        status,
        reviewed_at: new Date().toISOString(),
        reviewed_by: (await skor.auth.me())?.id || null,
        activated_date: status === "active" ? new Date().toISOString().split("T")[0] : null,
      });
      qc.invalidateQueries({ queryKey: ["club-permanent-player-roster", club.id] });
      qc.invalidateQueries({ queryKey: ["manager-panel-squad", club.id] });
      toast.success(status === "active" ? `${row.display_name} approved into the permanent club roster` : `${row.display_name} request rejected`);
    } catch (err) { toast.error(err?.message || "Could not review player request"); }
    finally { setBusyId(null); }
  };

  const refresh = () => ["club-permanent-player-roster", "manager-panel-squad", "manager-club-players"].forEach((k) => qc.invalidateQueries({ queryKey: [k, club.id] }));

  return <div className="space-y-5">
    {editing && <PlayerEditDialog mode="club" player={editing} clubId={club.id} onClose={() => setEditing(null)} onSaved={refresh} />}
    <section className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
      <div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-2"><Link2 className="w-5 h-5 text-primary" /></div><div className="flex-1"><p className="font-bold">Invite players to {club?.name}</p><p className="text-xs text-muted-foreground mt-1">Players sign in, create or reuse one permanent SKOR player profile, then request to join this club.</p></div></div>
      <div className="mt-3 flex gap-2"><input readOnly value={inviteUrl} className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-xs" /><Button onClick={copy} className="gap-1.5">{copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{copied ? "Copied" : "Copy Link"}</Button></div>
    </section>

    <section><div className="flex items-center justify-between mb-2"><div><p className="font-heading text-lg">Pending Player Requests</p><p className="text-xs text-muted-foreground">Approve only when the identity belongs to the player.</p></div><Badge variant="outline">{pending.length}</Badge></div>
      {isLoading ? <p className="text-sm text-muted-foreground py-4">Loading roster...</p> : pending.length === 0 ? <div className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">No pending player requests.</div> : <div className="space-y-2">{pending.map(p => <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border/50 bg-secondary/30 p-3"><div className="h-10 w-10 rounded-full bg-primary/10 overflow-hidden flex items-center justify-center text-primary font-bold">{p.photo_url ? <img src={p.photo_url} alt="" className="w-full h-full object-cover" /> : (p.display_name?.[0] || "?")}</div><div className="min-w-[160px] flex-1"><p className="text-sm font-semibold">{p.display_name}</p><p className="text-xs text-muted-foreground">{p.position || "Player"} · Permanent profile {p.profile_id ? "linked" : "missing"}</p></div><Badge variant="outline" className={statusClass(p.status)}>{p.status}</Badge><Button size="sm" disabled={busyId === p.id || !p.profile_id} onClick={() => review(p, "active")} className="gap-1"><ShieldCheck className="w-3.5 h-3.5" />Approve</Button><Button size="sm" variant="outline" disabled={busyId === p.id} onClick={() => review(p, "rejected")} className="gap-1 text-red-400"><UserX className="w-3.5 h-3.5" />Reject</Button></div>)}</div>}
    </section>

    <section><div className="flex flex-wrap items-center justify-between gap-3 mb-3"><div><p className="font-heading text-lg">Permanent Club Roster</p><p className="text-xs text-muted-foreground">This is the source for every competition squad.</p></div><div className="flex items-center gap-1 text-primary text-sm font-bold"><Users className="w-4 h-4" />{active.length}</div></div>
      {active.length > 0 && <label className="mb-3 flex items-center gap-2 rounded-xl border border-border/50 bg-background px-3 py-2"><Search className="h-4 w-4 text-muted-foreground" /><span className="sr-only">Search squad</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search player, position or shirt number" className="w-full bg-transparent text-sm outline-none" /></label>}
      {active.length === 0 ? <div className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">No approved players yet.</div> : visibleActive.length === 0 ? <div className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">No squad player matches your search.</div> : <div className="grid sm:grid-cols-2 gap-2">{visibleActive.map(p => <div key={p.id} className="flex items-center gap-3 rounded-xl border border-border/40 bg-card p-3"><div className="h-9 w-9 rounded-full bg-primary/10 overflow-hidden flex items-center justify-center text-primary font-bold">{p.photo_url ? <img src={p.photo_url} alt="" className="w-full h-full object-cover" /> : (p.jersey_number || p.display_name?.[0] || "?")}</div><div className="min-w-0 flex-1"><p className="text-sm font-semibold truncate">{p.display_name}</p><p className="text-xs text-muted-foreground">{p.position || "Player"}{p.jersey_number ? ` · #${p.jersey_number}` : ""}</p></div><Badge variant="outline" className={statusClass(p.status)}>{String(p.status || "active").toLowerCase()}</Badge><button type="button" onClick={() => setEditing(p)} aria-label={`Edit ${p.display_name}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-primary/10 hover:text-primary"><Pencil className="h-4 w-4" /></button></div>)}</div>}
    </section>

    {history.length > 0 && <details className="rounded-xl border border-border/40 p-3"><summary className="cursor-pointer text-xs font-bold text-muted-foreground">Roster request history ({history.length})</summary><div className="mt-3 space-y-2">{history.map(p => <div key={p.id} className="flex items-center justify-between gap-2 text-sm"><span className="flex-1">{p.display_name}</span>{String(p.status || "").toLowerCase() === "released" && <button type="button" onClick={() => setEditing(p)} className="text-xs font-bold text-primary hover:underline">Edit / re-activate</button>}<Badge variant="outline" className={statusClass(p.status)}>{p.status}</Badge></div>)}</div></details>}
  </div>;
}
