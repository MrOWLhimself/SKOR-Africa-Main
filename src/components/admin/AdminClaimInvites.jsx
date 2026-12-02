import { unclaimedPlayerAudience } from '@/lib/newsletterAudience';
import { withPlayerContacts } from "@/lib/playerContacts";
import { readWorkspaceRows } from '@/lib/competitionWorkspace';
import React, { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, Send, CheckCircle2, Eye, MousePointerClick, UserX, RefreshCcw } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";

export default function AdminClaimInvites() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(null); // { sent, total, done }
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [selectAll, setSelectAll] = useState(false);

  const { data: tournamentPlayers = [], isLoading: tpLoading, error: playersError } = useQuery({
    queryKey: ["admin-claim-tp"],
    queryFn: () => readWorkspaceRows(()=>skor.supabase.from("tournament_players").select("*").order("id")).then((rows) => withPlayerContacts("tournament_players", rows)),
  });
  const { data: playerProfiles = [], isLoading: profilesLoading, error: profilesError } = useQuery({
    queryKey: ["admin-claim-profiles"],
    queryFn: () => readWorkspaceRows(()=>skor.supabase.from("player_profiles").select("*").order("id")),
  });
  const { data: emailLogs = [] } = useQuery({
    queryKey: ["admin-claim-logs"],
    queryFn: () => skor.entities.EmailNotification.filter({ segment: "unclaimed_players" }, "-created_date", 5000),
  });

  const audience=useMemo(()=>unclaimedPlayerAudience(tournamentPlayers,playerProfiles),[tournamentPlayers,playerProfiles]);
  const unclaimed=audience.recipients;
  const loading=tpLoading||profilesLoading;
  const loadError=playersError||profilesError;
  const alreadySentEmails = useMemo(() => new Set(emailLogs.filter(l => l.status === "sent").map(l => String(l.recipient_email||'').trim().toLowerCase())), [emailLogs]);

  const filtered = useMemo(() =>
    unclaimed.filter(p =>
      !search || p.display_name?.toLowerCase().includes(search.toLowerCase()) || p.player_email?.toLowerCase().includes(search.toLowerCase())
    ), [unclaimed, search]);

  const alreadySentCount = useMemo(() => filtered.filter(p => alreadySentEmails.has(p.player_email)).length, [filtered, alreadySentEmails]);
  const totalOpened = emailLogs.filter(l => l.is_opened).length;
  const totalClicked = emailLogs.filter(l => l.is_clicked).length;
  const totalSent = emailLogs.filter(l => l.status === "sent").length;

  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectAll) {
      setSelectedIds(new Set());
      setSelectAll(false);
    } else {
      setSelectedIds(new Set(filtered.map(p => p.id)));
      setSelectAll(true);
    }
  };

  const handleSend = async () => {
    const targets = filtered.filter(p => selectedIds.has(p.id));
    if (!targets.length || loading || loadError) return;
    setSending(true);
    setProgress({ sent: 0, total: targets.length, done: false });

    try {
      const res = await skor.functions.invoke("sendClaimProfileInvites", {
        player_ids: targets.map(p => p.id),
      });
      setProgress({ sent: res.data?.sent || 0, total: targets.length, done: true });
      toast({ title: "✅ Invites Sent!", description: `${res.data?.sent || 0} claim invites sent successfully.` });
      setSelectedIds(new Set());
      setSelectAll(false);
      qc.invalidateQueries({ queryKey: ["admin-claim-logs"] });
    } catch (e) {
      toast({ title: "Error", description: e?.message || "Failed to send invites", variant: "destructive" });
    }
    setSending(false);
  };

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Unlinked player records", value: audience.records.length, icon: UserX, color: "text-orange-400" },
          { label: "Invites Sent", value: totalSent, icon: Send, color: "text-primary" },
          { label: "Opened", value: totalOpened, icon: Eye, color: "text-blue-400" },
          { label: "Clicked Claim", value: totalClicked, icon: MousePointerClick, color: "text-green-400" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="p-4 rounded-xl bg-card border border-border/50 text-center">
            <Icon className={`w-5 h-5 ${color} mx-auto mb-2`} />
            <p className={`font-heading text-2xl ${color}`}>{value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      <div role={loadError?'alert':'status'} className="rounded-xl border border-border p-4 text-sm">{loadError ? 'Player records could not load. Retry before sending invitations.' : loading ? 'Loading all player records...' : <><p>{audience.recipients.length} unique email recipients. {audience.missingEmail.length} player records have no usable email.</p>{!!audience.missingEmail.length&&<p className="mt-2 text-muted-foreground">Collect their emails through the team managers, or share the team registration links. A name or phone number alone cannot receive an email invitation.</p>}</>}</div>
      {/* Progress tracker */}
      {progress && (
        <div className={`p-4 rounded-xl border ${progress.done ? "border-green-500/30 bg-green-500/5" : "border-primary/30 bg-primary/5"}`}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-bold">{progress.done ? "Campaign Complete!" : "Sending..."}</p>
            <p className="text-sm text-muted-foreground">{progress.sent} / {progress.total}</p>
          </div>
          <div className="h-2 bg-secondary rounded-full overflow-hidden">
            <div className="h-full bg-primary rounded-full transition-all duration-500" style={{ width: `${(progress.sent / progress.total) * 100}%` }} />
          </div>
          {progress.done && (
            <div className="flex gap-4 mt-3 text-xs text-muted-foreground">
              <span className="text-green-400 font-bold">{progress.sent} sent</span>
              <span className="text-muted-foreground">{progress.total - progress.sent} skipped (no email)</span>
            </div>
          )}
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or email..." className="pl-9 bg-secondary" />
        </div>
        <Button variant="outline" size="sm" onClick={toggleAll} className="gap-1">
          {selectAll ? "Deselect All" : `Select All (${filtered.length})`}
        </Button>
        <Button
          onClick={handleSend}
          disabled={sending || !selectedIds.size || loading || !!loadError}
          className="gap-2 bg-primary text-primary-foreground"
        >
          <Send className="w-4 h-4" />
          {sending ? "Sending..." : `Send Claim Invites (${selectedIds.size})`}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => qc.invalidateQueries({ queryKey: ["admin-claim-tp", "admin-claim-profiles", "admin-claim-logs"] })}>
          <RefreshCcw className="w-3.5 h-3.5" />
        </Button>
      </div>

      {alreadySentCount > 0 && (
        <p className="text-xs text-amber-400">⚠ {alreadySentCount} player(s) in this list have already received a claim invite.</p>
      )}

      {/* Player list */}
      {loading ? (
        <p className="text-center text-muted-foreground py-10">Loading...</p>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 bg-card rounded-xl border border-border/50">
          <CheckCircle2 className="w-10 h-10 text-green-400 mx-auto mb-3" />
          <p className="font-heading text-lg">All players have claimed their profiles!</p>
        </div>
      ) : (
        <div className="rounded-xl border border-border/50 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr>
                <th className="px-4 py-3 w-10"><input type="checkbox" checked={selectAll} onChange={toggleAll} className="accent-primary" /></th>
                <th className="text-left px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wide">Player</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wide hidden md:table-cell">Email</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wide hidden sm:table-cell">Team</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wide">Invite Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {filtered.map(p => {
                const sent = alreadySentEmails.has(p.player_email);
                return (
                  <tr key={p.id} className={`hover:bg-secondary/20 transition-colors ${selectedIds.has(p.id) ? "bg-primary/5" : ""}`}>
                    <td className="px-4 py-3">
                      <input type="checkbox" checked={selectedIds.has(p.id)} onChange={() => toggleSelect(p.id)} className="accent-primary" />
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{p.display_name}</p>
                      <p className="text-xs text-muted-foreground">{p.position || "—"}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground hidden md:table-cell">{p.player_email}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground hidden sm:table-cell">{p.team_id?.slice(0, 8) || "—"}</td>
                    <td className="px-4 py-3">
                      {sent ? (
                        <Badge className="bg-blue-500/20 text-blue-400 border-blue-500/30 text-xs">Invited</Badge>
                      ) : (
                        <Badge className="bg-orange-500/20 text-orange-400 border-orange-500/30 text-xs">Not Sent</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}