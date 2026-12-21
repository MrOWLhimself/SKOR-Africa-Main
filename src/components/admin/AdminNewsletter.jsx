import { unclaimedPlayerAudience, claimedPlayerAudience, subscribedAudience } from '@/lib/newsletterAudience';
import { withPlayerContacts } from "@/lib/playerContacts";
import { readWorkspaceRows } from '@/lib/competitionWorkspace';
import React, { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Search, Download, Mail, Users, Send, ChevronDown, ChevronUp, CheckCircle2, X, Zap, UserX, ShieldOff, AlertCircle,
  Trophy, Eye, Target, Inbox, MousePointerClick, RefreshCcw,
  ChevronRight,
} from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import AdminClaimInvites from "@/components/admin/AdminClaimInvites";

// ── Audience Segment Definitions ─────────────────────────────────────────────
const SEGMENTS = [
  { id: "all_subscribers", label: "All Newsletter Subscribers", description: "Everyone who opted in to the newsletter", icon: Mail, color: "text-primary" },
  { id: "unclaimed_players", label: "Players Without Profile (Unclaimed)", description: "Players without a linked profile, with an email available for a claim invitation", icon: UserX, color: "text-orange-400" },
  { id: "teams_no_players", label: "Teams With 0 Players Registered", description: "Teams in active tournaments that have no squad submitted", icon: ShieldOff, color: "text-red-400" },
  { id: "organizers", label: "Tournament Organizers", description: "Users who have created at least one tournament", icon: Trophy, color: "text-yellow-400" },
  { id: "players", label: "Claimed Player Profiles", description: "Users who have created or claimed a PlayerProfile", icon: Users, color: "text-blue-400" },
  { id: "fans", label: "Tournament Followers (Fans)", description: "Users who follow at least one tournament", icon: Eye, color: "text-purple-400" },
  { id: "pending_payments", label: "Teams With Pending Payments", description: "Teams whose registration payment is still unpaid or partial", icon: AlertCircle, color: "text-red-400" },
  { id: "no_squad_live_tourney", label: "Teams in Live Tournaments With No Squad", description: "Teams in currently live tournaments with no player registrations", icon: Target, color: "text-red-500" },
];

const StatTile = ({ label, value, icon: Icon, color = "text-primary" }) => (
  <div className="p-4 rounded-xl bg-card border border-border/50 text-center">
    <Icon className={`w-5 h-5 ${color} mx-auto mb-2`} />
    <p className={`font-heading text-2xl ${color}`}>{value}</p>
    <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
  </div>
);

// ── Email Log Row ─────────────────────────────────────────────────────────────
function EmailLogRow({ log }) {
  const [expanded, setExpanded] = useState(false);
  const badgeClass = log.status === "sent"
    ? "bg-green-500/20 text-green-400 border-green-500/30"
    : log.status === "failed"
    ? "bg-red-500/20 text-red-400 border-red-500/30"
    : "bg-amber-500/20 text-amber-400 border-amber-500/30";

  return (
    <>
      <tr className="hover:bg-secondary/20 transition-colors cursor-pointer" onClick={() => setExpanded(v => !v)}>
        <td className="px-4 py-3">
          <p className="text-xs font-mono">{log.recipient_email || log.to_email}</p>
        </td>
        <td className="px-4 py-3 hidden md:table-cell">
          <Badge variant="outline" className="text-xs capitalize">{(log.category || log.template_key || "").replace(/_/g, " ")}</Badge>
        </td>
        <td className="px-4 py-3 max-w-xs truncate text-xs text-muted-foreground hidden sm:table-cell">{log.subject}</td>
        <td className="px-4 py-3">
          <Badge className={`text-xs border ${badgeClass}`}>{log.status}</Badge>
        </td>
        <td className="px-4 py-3 hidden lg:table-cell">
          <div className="flex gap-2">
            {log.is_opened && <span className="text-[10px] bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded font-bold">OPENED</span>}
            {log.is_clicked && <span className="text-[10px] bg-purple-500/20 text-purple-400 px-1.5 py-0.5 rounded font-bold">CLICKED</span>}
          </div>
        </td>
        <td className="px-4 py-3 text-xs text-muted-foreground hidden md:table-cell">
          {log.sent_at ? new Date(log.sent_at).toLocaleString() : log.created_date ? new Date(log.created_date).toLocaleString() : "—"}
        </td>
        <td className="px-4 py-3 text-right">
          <ChevronRight className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${expanded ? "rotate-90" : ""}`} />
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={7} className="px-4 py-3 bg-secondary/10 border-b border-border/30">
            {log.body ? (
              <div className="rounded-lg border border-border/40 overflow-hidden max-h-64 overflow-y-auto">
                <iframe
                  srcDoc={log.body}
                  title="Email preview"
                  className="w-full h-64 bg-white"
                  sandbox="allow-same-origin"
                />
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">No body preview available.</p>
            )}
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
              {log.segment && <span>Segment: <strong className="text-foreground">{log.segment}</strong></span>}
              {log.campaign_id && <span>Campaign: <strong className="text-foreground">{log.campaign_id}</strong></span>}
              {log.error_message && <span className="text-red-400">Error: {log.error_message}</span>}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ── Email Logs Tab ─────────────────────────────────────────────────────────────
function EmailLogsTab() {
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const queryClient = useQueryClient();

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["admin-email-logs"],
    queryFn: () => skor.entities.EmailNotification.list("-created_date", 1000),
  });

  const types = useMemo(() => [...new Set(logs.map(l => l.category || l.template_key).filter(Boolean))], [logs]);

  const filtered = useMemo(() =>
    logs.filter(l => {
      const matchType = typeFilter === "all" || (l.category || l.template_key) === typeFilter;
      const matchStatus = statusFilter === "all" || l.status === statusFilter;
      const matchSearch = !search || (l.recipient_email || l.to_email || "").toLowerCase().includes(search.toLowerCase()) || l.subject?.toLowerCase().includes(search.toLowerCase());
      return matchType && matchStatus && matchSearch;
    }),
    [logs, typeFilter, statusFilter, search]
  );

  const totalSent = logs.filter(l => l.status === "sent").length;
  const totalFailed = logs.filter(l => l.status === "failed").length;
  const totalOpened = logs.filter(l => l.is_opened).length;
  const totalClicked = logs.filter(l => l.is_clicked).length;
  const openRate = totalSent > 0 ? ((totalOpened / totalSent) * 100).toFixed(1) : "0.0";
  const clickRate = totalSent > 0 ? ((totalClicked / totalSent) * 100).toFixed(1) : "0.0";

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <StatTile label="Total Sent" value={logs.length} icon={Mail} />
        <StatTile label="Delivered" value={totalSent} icon={CheckCircle2} color="text-green-400" />
        <StatTile label="Failed" value={totalFailed} icon={X} color="text-red-400" />
        <StatTile label="Opened" value={totalOpened} icon={Eye} color="text-blue-400" />
        <StatTile label="Clicked" value={totalClicked} icon={MousePointerClick} color="text-purple-400" />
        <StatTile label="Open Rate" value={`${openRate}%`} icon={Zap} color="text-yellow-400" />
      </div>

      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search email or subject…" className="pl-9 bg-secondary" />
        </div>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}
          className="bg-secondary border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary/50">
          <option value="all">All Types</option>
          {types.map(t => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
          className="bg-secondary border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-primary/50">
          <option value="all">All Status</option>
          <option value="sent">Sent</option>
          <option value="failed">Failed</option>
          <option value="pending">Pending</option>
        </select>
        <Button variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: ["admin-email-logs"] })} className="gap-2">
          <RefreshCcw className="w-3.5 h-3.5" /> Refresh
        </Button>
        <span className="text-xs text-muted-foreground">{filtered.length} of {logs.length}</span>
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground">Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 bg-card rounded-xl border border-border/50">
          <Inbox className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No emails found.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-border/50 overflow-hidden overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/60">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wide">Recipient</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wide hidden md:table-cell">Type</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wide hidden sm:table-cell">Subject</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wide">Status</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wide hidden lg:table-cell">Tracking</th>
                <th className="text-left px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wide hidden md:table-cell">Sent At</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {filtered.map(log => <EmailLogRow key={log.id} log={log} />)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Main AdminNewsletter ───────────────────────────────────────────────────────
export default function AdminNewsletter() {
  const [activeTab, setActiveTab] = useState("campaigns");
  const [composing, setComposing] = useState(false);
  const [selectedSegment, setSelectedSegment] = useState("all_subscribers");
  const [emailForm, setEmailForm] = useState({ subject: "", body: "" });
  const [sending, setSending] = useState(false);
  const [sentCount, setSentCount] = useState(null);
  const [search, setSearch] = useState("");
  const [subFilter, setSubFilter] = useState("All");
  const [previewOpen, setPreviewOpen] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // ── Data fetching ────────────────────────────────────────────────────────────
  const { data: subscribers = [], isLoading: subLoading } = useQuery({
    queryKey: ["newsletter-subscribers"],
    queryFn: () => readWorkspaceRows(() => skor.supabase.from("newsletter_subscribers").select("*").order("id")),
  });
  const { data: allUsers = [], isLoading: usersLoading, error: usersError } = useQuery({
    queryKey: ["all-users-newsletter"],
    queryFn: () => readWorkspaceRows(()=>skor.supabase.from("app_users").select("id,email,full_name").order("id")),
  });
  const { data: tournaments = [] } = useQuery({
    queryKey: ["tournaments-newsletter"],
    queryFn: () => skor.entities.Tournament.list("-created_date", 500),
  });
  const { data: teams = [] } = useQuery({
    queryKey: ["teams-newsletter"],
    queryFn: () => skor.entities.Team.list("-created_date", 2000),
  });
  const { data: tournamentPlayers = [], isLoading: playersLoading, error: playersError } = useQuery({
    queryKey: ["tp-newsletter"],
    queryFn: () => readWorkspaceRows(()=>skor.supabase.from("tournament_players").select("*").order("id")).then((rows) => withPlayerContacts("tournament_players", rows)),
  });
  const { data: playerProfiles = [], isLoading: profilesLoading, error: profilesError } = useQuery({
    queryKey: ["pp-newsletter"],
    queryFn: () => readWorkspaceRows(()=>skor.supabase.from("player_profiles").select("*").order("id")),
  });
  const { data: followers = [] } = useQuery({
    queryKey: ["followers-newsletter"],
    queryFn: () => skor.entities.TournamentFollower.list("-created_date", 1000),
  });
  const { data: payments = [] } = useQuery({
    queryKey: ["payments-newsletter"],
    queryFn: () => skor.entities.PaymentRecord.list("-created_date", 2000),
  });

  const { data: emailPreferences = [], isLoading: preferencesLoading, error: preferencesError } = useQuery({
    queryKey: ["newsletter-email-preferences"],
    queryFn: () => readWorkspaceRows(() => skor.supabase.from("email_preferences").select("email,email_enabled,newsletters,marketing_unsubscribed_at").order("email")),
  });
  const claimAudience=useMemo(()=>unclaimedPlayerAudience(tournamentPlayers,playerProfiles,allUsers),[tournamentPlayers,playerProfiles,allUsers]);
  const claimLoading=playersLoading||profilesLoading||usersLoading;
  const claimError=playersError||profilesError||usersError;
  // ── Audience builder ─────────────────────────────────────────────────────────
  const rawAudienceEmails = useMemo(() => {
    const dedup = (arr) => {
      const seen = new Set();
      return arr.filter(r => { if (!r?.email || seen.has(r.email)) return false; seen.add(r.email); return true; });
    };
    switch (selectedSegment) {
      case "all_subscribers":
        return dedup(subscribers.filter(s => s.status === "Active").map(s => ({ email: s.email, name: s.name || s.email })));
      case "unclaimed_players": return claimAudience.recipients.map(player=>({email:player.email,name:player.name}));
      case "teams_no_players": {
        const teamsWithPlayers = new Set(tournamentPlayers.map(p => p.team_id).filter(Boolean));
        return dedup(teams.filter(t => !teamsWithPlayers.has(t.id) && t.payer_email).map(t => ({ email: t.payer_email, name: t.captain_name || t.name })));
      }
      case "organizers": {
        const orgEmails = [...new Set(tournaments.map(t => t.created_by).filter(Boolean))];
        return dedup(orgEmails.map(email => { const u = allUsers.find(u => u.email === email); return { email, name: u?.full_name || email }; }));
      }
      case "players":
        return claimedPlayerAudience(playerProfiles, tournamentPlayers, allUsers);
      case "fans": {
        const fanEmails = [...new Set(followers.map(f => f.user_email).filter(Boolean))];
        return dedup(fanEmails.map(email => { const u = allUsers.find(u => u.email === email); return { email, name: u?.full_name || email }; }));
      }
      case "pending_payments":
        return dedup(teams.filter(t => ["Pending", "Partial"].includes(t.registration_status) && t.payer_email).map(t => ({ email: t.payer_email, name: t.captain_name || t.name })));
      case "no_squad_live_tourney": {
        const liveTourneyIds = new Set(tournaments.filter(t => t.status === "Live").map(t => t.id));
        const teamsWithPlayers = new Set(tournamentPlayers.map(p => p.team_id).filter(Boolean));
        return dedup(teams.filter(t => liveTourneyIds.has(t.tournament_id) && !teamsWithPlayers.has(t.id) && t.payer_email).map(t => ({ email: t.payer_email, name: t.captain_name || t.name })));
      }
      default: return [];
    }
  }, [selectedSegment, subscribers, tournamentPlayers, playerProfiles, teams, tournaments, followers, payments, allUsers, claimAudience]);

  const audienceEmails = useMemo(() => preferencesLoading || preferencesError || subLoading ? [] : subscribedAudience(rawAudienceEmails, subscribers, emailPreferences), [rawAudienceEmails, subscribers, emailPreferences, preferencesLoading, preferencesError, subLoading]);

  const activeCount = subscribers.filter(s => s.status === "Active").length;
  const filteredSubs = useMemo(() =>
    subscribers.filter(s => {
      const matchSearch = s.email?.toLowerCase().includes(search.toLowerCase()) || s.name?.toLowerCase().includes(search.toLowerCase());
      const matchFilter = subFilter === "All" || s.status === subFilter;
      return matchSearch && matchFilter;
    }), [subscribers, search, subFilter]);

  const handleUnsubscribe = async (id) => {
    await skor.entities.NewsletterSubscriber.update(id, { status: "Unsubscribed" });
    queryClient.invalidateQueries({ queryKey: ["newsletter-subscribers"] });
  };

  const handleSendEmail = async () => {
    if (preferencesLoading || preferencesError || claimLoading || claimError) return;
    if (!emailForm.subject || !emailForm.body || audienceEmails.length === 0 || (selectedSegment === "unclaimed_players" && (claimLoading || claimError))) return;
    setSending(true);
    setSentCount(null);
    const campaignId = `campaign_${Date.now()}`;
    let sent = 0;
    let failed = 0;
    for (const r of audienceEmails) {
      let notifId = null;
      try {
        // Log before send
        try {
          const notif = await skor.entities.EmailNotification.create({
            recipient_email: r.email,
            to_email: r.email,
            category: "newsletter",
            template_key: "admin_newsletter",
            subject: emailForm.subject,
            body: emailForm.body.slice(0, 5000),
            status: "pending",
            campaign_id: campaignId,
            segment: selectedSegment,
          });
          notifId = notif.id;
        } catch (error) { console.warn('[SKOR recovery] src/components/admin/AdminNewsletter.jsx', error); }

        await skor.integrations.Core.SendEmail({ to: r.email, subject: emailForm.subject, body: emailForm.body, category: "newsletters", from_name: "Skôr Africa" });
        if (notifId) await skor.entities.EmailNotification.update(notifId, { status: "sent", sent_at: new Date().toISOString() }).catch(() => {});
        sent++;
      } catch (err) {
        failed++;
        if (notifId) await skor.entities.EmailNotification.update(notifId, { status: "failed", error: String(err?.message || err).slice(0, 500) }).catch(() => {});
      }
    }
    setSentCount(sent);
    toast({ title: failed ? "Campaign finished with errors" : "Campaign sent", description: failed ? `Sent to ${sent}. ${failed} failed (see the email log).` : `Sent to ${sent} recipients.` });
    setSending(false);
    setComposing(false);
    setEmailForm({ subject: "", body: "" });
    queryClient.invalidateQueries({ queryKey: ["admin-email-logs"] });
  };

  const exportCSV = () => {
    const headers = ["Name", "Email", "Status", "Source", "Date"];
    const rows = filteredSubs.map(s => [s.name || "", s.email, s.status, s.source || "", s.created_date ? new Date(s.created_date).toLocaleDateString() : ""]);
    const csv = [headers, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "subscribers.csv"; a.click(); URL.revokeObjectURL(url);
  };

  const currentSegmentDef = SEGMENTS.find(s => s.id === selectedSegment);

  const TABS = [
    { id: "campaigns", label: "Campaigns & Subscribers", icon: Mail },
    { id: "logs", label: "Email Logs", icon: Inbox },
    { id: "claim_invites", label: "Claim Profile Invites", icon: UserX },
  ];

  return (
    <div className="space-y-6">
      {/* Tab bar */}
      <div className="flex gap-1 border-b border-border">
        {TABS.map(tab => {
          const Icon = tab.icon;
          return (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${activeTab === tab.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              <Icon className="w-4 h-4" /> {tab.label}
            </button>
          );
        })}
      </div>

      {/* ── CAMPAIGNS & SUBSCRIBERS TAB ── */}
      {activeTab === "campaigns" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatTile label="Total Subscribers" value={subscribers.length} icon={Mail} />
            <StatTile label="Active" value={activeCount} icon={CheckCircle2} color="text-green-400" />
            <StatTile label="Unsubscribed" value={subscribers.length - activeCount} icon={X} color="text-muted-foreground" />
            <StatTile label="Audience Preview" value={audienceEmails.length} icon={Target} color="text-blue-400" />
          </div>

          {!composing ? (
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => setComposing(true)} className="bg-primary text-primary-foreground gap-2">
                <Mail className="w-4 h-4" /> Compose Campaign
              </Button>
              <Button variant="outline" onClick={exportCSV} className="gap-2">
                <Download className="w-4 h-4" /> Export Subscribers CSV
              </Button>
              {sentCount !== null && (
                <div className="flex items-center gap-2 text-sm text-green-400 font-semibold">
                  <CheckCircle2 className="w-4 h-4" /> Last send: {sentCount} recipients
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-primary/30 bg-card overflow-hidden">
              <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between">
                <div className="flex items-center gap-2"><Mail className="w-5 h-5 text-primary" /><h3 className="font-heading text-lg">Compose Campaign</h3></div>
                <Button variant="ghost" size="icon" onClick={() => setComposing(false)}><X className="w-4 h-4" /></Button>
              </div>
              <div className="p-5 space-y-5">
                {/* Segment selector */}
                <div>
                  <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-2 block">Target Audience</Label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {SEGMENTS.map(seg => {
                      const Icon = seg.icon;
                      const isSelected = selectedSegment === seg.id;
                      return (
                        <button key={seg.id} onClick={() => setSelectedSegment(seg.id)}
                          className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all ${isSelected ? "border-primary bg-primary/10" : "border-border/50 bg-secondary/30 hover:border-border hover:bg-secondary/60"}`}>
                          <div className={`mt-0.5 shrink-0 w-7 h-7 rounded-lg flex items-center justify-center ${isSelected ? "bg-primary/20" : "bg-secondary"}`}>
                            <Icon className={`w-3.5 h-3.5 ${isSelected ? seg.color : "text-muted-foreground"}`} />
                          </div>
                          <div className="min-w-0">
                            <p className={`text-sm font-semibold leading-tight ${isSelected ? "text-foreground" : "text-muted-foreground"}`}>{seg.label}</p>
                            <p className="text-xs text-muted-foreground/70 mt-0.5 leading-tight">{seg.description}</p>
                          </div>
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-primary shrink-0 ml-auto mt-0.5" />}
                        </button>
                      );
                    })}
                  </div>
                  <div className={`mt-3 p-3 rounded-xl border flex items-center justify-between ${audienceEmails.length > 0 ? "border-primary/30 bg-primary/5" : "border-border/40 bg-secondary/30"}`}>
                    <div>
                      <p className="text-sm font-bold">{selectedSegment==='unclaimed_players'&&claimLoading?'Loading audience...':`${audienceEmails.length} recipient${audienceEmails.length !== 1 ? "s" : ""}`}</p>
                      <p className="text-xs text-muted-foreground">{currentSegmentDef?.description}</p>
                    </div>
                    {audienceEmails.length > 0 && (
                      <Button variant="ghost" size="sm" className="text-xs gap-1" onClick={() => setPreviewOpen(v => !v)}>
                        {previewOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        {previewOpen ? "Hide" : "Preview list"}
                      </Button>
                    )}
                  </div>
                  {selectedSegment==='unclaimed_players'&&<div role={claimError?'alert':'status'} className="mt-3 rounded-xl border border-border p-4 text-sm">{claimError ? 'Player contacts could not be loaded. Retry before sending a campaign.' : claimLoading ? 'Loading all player records and contacts...' : <><p>{claimAudience.records.length} unlinked player records; {claimAudience.recipients.length} unique email recipients.</p>{!!claimAudience.missingEmail.length&&<p className="mt-2 text-muted-foreground">{claimAudience.missingEmail.length} records have no usable email. Collect player emails through their team managers or share their team registration links. These records cannot receive email invitations yet.</p>}</>}</div>}
                  {previewOpen && audienceEmails.length > 0 && (
                    <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-border/40 bg-secondary/20 divide-y divide-border/30">
                      {audienceEmails.slice(0, 100).map((r, i) => (
                        <div key={i} className="flex items-center gap-3 px-4 py-2">
                          <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary shrink-0">{(r.name || r.email)[0].toUpperCase()}</div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium truncate">{r.name}</p>
                            <p className="text-[11px] text-muted-foreground truncate">{r.email}</p>
                          </div>
                        </div>
                      ))}
                      {audienceEmails.length > 100 && <p className="text-xs text-muted-foreground text-center py-2">+ {audienceEmails.length - 100} more</p>}
                    </div>
                  )}
                </div>
                {/* Email fields */}
                <div>
                  <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Subject Line</Label>
                  <Input value={emailForm.subject} onChange={e => setEmailForm(p => ({ ...p, subject: e.target.value }))} className="bg-secondary mt-1" placeholder="This week in Skôr Africa..." />
                </div>
                <div>
                  <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Message Body</Label>
                  <Textarea value={emailForm.body} onChange={e => setEmailForm(p => ({ ...p, body: e.target.value }))} className="bg-secondary mt-1 resize-none h-44" placeholder="Write your message here. HTML supported." />
                  <p className="text-xs text-muted-foreground/50 mt-1">{emailForm.body.length} chars · HTML supported</p>
                </div>
                <div className="flex gap-3 pt-1">
                  <Button variant="outline" onClick={() => setComposing(false)} className="flex-1">Cancel</Button>
                  <Button onClick={handleSendEmail} disabled={sending || !emailForm.subject || !emailForm.body || audienceEmails.length === 0 || (selectedSegment==='unclaimed_players'&&(claimLoading||!!claimError))} className="flex-1 bg-primary text-primary-foreground gap-2">
                    <Send className="w-4 h-4" />
                    {sending ? "Sending..." : `Send to ${audienceEmails.length} recipients`}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Subscribers table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg flex items-center gap-2"><Users className="w-4 h-4 text-primary" /> Subscriber List</h3>
              <span className="text-xs text-muted-foreground">{filteredSubs.length} shown</span>
            </div>
            <div className="flex flex-wrap gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search subscribers..." className="pl-9 bg-secondary" />
              </div>
              {["All", "Active", "Unsubscribed"].map(f => (
                <button key={f} onClick={() => setSubFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${subFilter === f ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground"}`}>{f}</button>
              ))}
            </div>
            <div className="rounded-xl border border-border/50 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-secondary/60">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground text-xs uppercase tracking-wide">Subscriber</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground text-xs uppercase tracking-wide hidden md:table-cell">Source</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground text-xs uppercase tracking-wide hidden md:table-cell">Joined</th>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground text-xs uppercase tracking-wide">Status</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground text-xs uppercase tracking-wide">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {subLoading ? (
                    <tr><td colSpan={5} className="text-center py-10 text-muted-foreground">Loading...</td></tr>
                  ) : filteredSubs.length === 0 ? (
                    <tr><td colSpan={5} className="text-center py-10 text-muted-foreground">No subscribers match.</td></tr>
                  ) : filteredSubs.map(s => (
                    <tr key={s.id} className="hover:bg-secondary/20 transition-colors">
                      <td className="px-4 py-3"><p className="font-medium">{s.name || "—"}</p><p className="text-xs text-muted-foreground">{s.email}</p></td>
                      <td className="px-4 py-3 text-xs text-muted-foreground hidden md:table-cell">{s.source || "—"}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground hidden md:table-cell">{s.created_date ? new Date(s.created_date).toLocaleDateString() : "—"}</td>
                      <td className="px-4 py-3">
                        <Badge className={`text-xs ${s.status === "Active" ? "bg-green-500/20 text-green-400 border-green-500/20" : "bg-muted text-muted-foreground"}`}>{s.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {s.status === "Active" && (
                          <Button size="sm" variant="ghost" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => handleUnsubscribe(s.id)}>Unsubscribe</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {preferencesError && <p role="alert" className="text-red-400">Newsletter preferences could not be loaded. Sending is paused. Refresh and try again.</p>}
      {/* ── EMAIL LOGS TAB ── */}
      {activeTab === "logs" && <EmailLogsTab />}

      {/* ── CLAIM PROFILE INVITES TAB ── */}
      {activeTab === "claim_invites" && <AdminClaimInvites />}
    </div>
  );
}