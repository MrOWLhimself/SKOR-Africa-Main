import EditCompetitionPlayer from '@/components/team/EditCompetitionPlayer';
import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock3 } from "lucide-react";
import { describeChange, listChangeRequests, reviewChangeRequest } from "@/lib/playerEdits";
import { skor } from "@/api/skorClient";
import { buildCanonicalTournamentPlayerPayload } from "@/lib/playerIdentity";
import { Button } from "@/components/ui/button";
import { CheckCircle2, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { removeCompetitionPlayer, squadSizeMessage } from "@/lib/competitionSquad";

export default function SquadManagerPanel({ registration, clubId, clubPlayers, tournamentPlayers, readOnly = false, canEditEntries = false, locked = false, canRequestChanges = false, onChanged, limits = {} }) {
  const qc = useQueryClient();
  const reqKey = ["comp-change-requests", registration.tournament_id, registration.team_id];
  const { data: requests = [] } = useQuery({ queryKey: reqKey, enabled: !!(canRequestChanges && registration.tournament_id && registration.team_id), queryFn: () => listChangeRequests(registration.tournament_id, registration.team_id, "pending").catch(() => []), staleTime: 30000 });
  const pendingFor = useMemo(() => new Set(requests.map((r) => r.player_id)), [requests]);
  const changed = () => { qc.invalidateQueries({ queryKey: reqKey }); onChanged?.(); };
  const cancelRequest = async (r) => { try { await reviewChangeRequest(r.id, "cancel"); toast.success("Change request withdrawn"); changed(); } catch (e) { toast.error(e.message); } };
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);

  const approvedRoster = useMemo(() => clubPlayers.filter(p => String(p.status || "").toLowerCase() === "active" && p.profile_id), [clubPlayers]);
  const inSquadProfiles = useMemo(() => new Set(tournamentPlayers.map(p => p.profile_id).filter(Boolean)), [tournamentPlayers]);
  const inSquadPlayerIds = useMemo(() => new Set(tournamentPlayers.map(p => p.player_id).filter(Boolean)), [tournamentPlayers]);
  const available = approvedRoster.filter(p => !inSquadProfiles.has(p.profile_id) && (!p.player_id || !inSquadPlayerIds.has(p.player_id)));

  const toggle = id => setSelectedIds(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });

  const addSelected = async () => {
    if (readOnly || !selectedIds.size) return;
    setBusy(true);
    try {
      const rows = approvedRoster.filter(p => selectedIds.has(p.id));
      for (const p of rows) {
        const payload = await buildCanonicalTournamentPlayerPayload({
          tournament_id: registration.tournament_id || "",
          competition_id: registration.competition_id || "",
          season_id: registration.season_id || "",
          team_id: registration.team_id || "",
          club_id: clubId,
          team_player_id: p.id,
          user_id: p.user_id || undefined,
          profile_id: p.profile_id,
          player_id: p.player_id || undefined,
          display_name: p.display_name,
          position: p.position || undefined,
          jersey_number: p.jersey_number || undefined,
          photo_url: p.photo_url || undefined,
          player_email: p.player_email || undefined,
          player_phone: p.player_phone || undefined,
          status: "pending_approval",
          registration_status: "pending",
          source: "approved_permanent_club_roster",
        });
        await skor.entities.TournamentPlayer.create(payload);
      }
      setSelectedIds(new Set());
      onChanged?.();
      toast.success(`${rows.length} approved roster player${rows.length === 1 ? "" : "s"} added to the competition squad`);
    } catch (err) {
      toast.error(err?.message || "Could not add players to competition squad");
    } finally { setBusy(false); }
  };

  const remove = async p => {
    if (readOnly) return;
    if (!window.confirm(`Remove ${p.display_name} from this competition squad?`)) return;
    setRemoving(p.id);
    try { await removeCompetitionPlayer(p.id); onChanged?.(); toast.success(`${p.display_name} removed from competition squad`); }
    catch (err) { toast.error(err?.message || "Could not remove player"); }
    finally { setRemoving(null); }
  };

  return <div className="p-4 space-y-4">
    <div>
      <div className="flex items-center justify-between mb-2"><p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Competition Squad ({tournamentPlayers.length}{limits.max ? ` / ${limits.max}` : ""})</p><span className="text-[11px] text-muted-foreground">Permanent identities only</span></div>
      {(() => { const m = squadSizeMessage(tournamentPlayers.length, limits); return m.tone !== "ok" ? <p className={`mb-2 rounded-lg border p-2 text-xs ${m.tone === "bad" ? "border-red-500/40 bg-red-500/10 text-red-300" : "border-amber-500/40 bg-amber-500/10 text-amber-200"}`}>{m.text}</p> : null; })()}
      {tournamentPlayers.length === 0 ? <div className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">No competition squad selected yet.</div> : <div className="grid sm:grid-cols-2 gap-2">{tournamentPlayers.map(p => <div key={p.id} className="flex items-center gap-2 rounded-lg border border-border/40 bg-card p-2"><div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">{p.jersey_number || "—"}</div><div className="min-w-0 flex-1"><p className="text-sm font-semibold truncate">{p.display_name}</p><p className="text-xs text-muted-foreground">{p.position || "Player"}</p></div>{((!readOnly || canEditEntries) || canRequestChanges) && <EditCompetitionPlayer player={p} onChanged={changed} locked={locked && canRequestChanges} pending={pendingFor.has(p.id)} />}{!readOnly && <button type="button" disabled={removing === p.id} onClick={() => remove(p)} aria-label={`Remove ${p.display_name}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-red-300 hover:bg-red-500/10 disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>}</div>)}</div>}
    </div>

    {readOnly && !canEditEntries && <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">{canRequestChanges ? "This squad is approved. You can still correct a player's details: tap Request change and the organiser approves it." : "This competition squad is locked after organiser approval. The organizer must return it before changes can be made."}</div>}
    {requests.length > 0 && <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300"><Clock3 className="h-3.5 w-3.5" />Waiting for organiser approval ({requests.length})</p>
      <ul className="space-y-2">{requests.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">{r.player_name}</span><span className="flex-1 text-xs text-muted-foreground">{Object.entries(r.changes || {}).map(([k, v]) => describeChange(k, v)).join(" · ")}</span><button type="button" onClick={() => cancelRequest(r)} className="text-xs font-bold text-red-300 hover:underline">Withdraw</button></li>)}</ul>
    </div>}

    {!readOnly && <div className="border-t border-border/40 pt-4">
      <div className="flex items-center justify-between mb-2"><div><p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Approved Permanent Club Roster</p><p className="text-[11px] text-muted-foreground">Only club-approved players with a permanent SKOR profile can be selected.</p></div><ShieldCheck className="w-5 h-5 text-primary" /></div>
      {available.length === 0 ? <p className="text-sm text-muted-foreground py-4 text-center">No additional approved players available.</p> : <><div className="grid sm:grid-cols-2 gap-2 max-h-64 overflow-auto">{available.map(p => { const on = selectedIds.has(p.id); return <button key={p.id} onClick={() => toggle(p.id)} className={`flex items-center gap-2 rounded-lg border p-2 text-left ${on ? "border-primary bg-primary/10" : "border-border/40 bg-secondary/40"}`}><div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">{p.jersey_number || "—"}</div><div className="min-w-0 flex-1"><p className="text-sm font-medium truncate">{p.display_name}</p><p className="text-xs text-muted-foreground">{p.position || "Player"}</p></div>{on && <CheckCircle2 className="w-4 h-4 text-primary" />}</button>; })}</div><Button onClick={addSelected} disabled={!selectedIds.size || busy} className="w-full mt-3">{busy ? "Adding..." : `Add ${selectedIds.size} to Competition Squad`}</Button></>}
    </div>}
  </div>;
}
