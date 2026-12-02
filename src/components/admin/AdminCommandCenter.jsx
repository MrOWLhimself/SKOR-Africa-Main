import React, { useMemo } from "react";
// Icon is used via prop destructuring in KPI/Section: { icon: Icon } — not a missing import
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Link } from "react-router-dom";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, PieChart, Pie, Cell,
} from "recharts";
import {
  Trophy, Users, Activity, CreditCard, TrendingUp, Eye,
  Star, Zap, Globe, Shield, BarChart2, MousePointerClick,
} from "lucide-react";
// Inlined to avoid bundler resolution issues with sponsorUtils
const aggregateEventMetrics = (metrics = []) =>
  metrics.reduce((acc, m) => {
    const t = m.metric_type || "impression";
    if (t === "impression") acc.impressions++;
    else if (t === "click") acc.clicks++;
    else if (t === "view") acc.views++;
    else if (t === "share") acc.shares++;
    else if (t === "download") acc.downloads++;
    return acc;
  }, { impressions: 0, clicks: 0, views: 0, shares: 0, downloads: 0 });

const ACCENT = "#BFFE00";
const COLORS = [ACCENT, "#4D96FF", "#FF6B6B", "#00c896", "#FFD93D", "#A855F7"];
const TOOLTIP = { background: "#111", border: "1px solid #333", borderRadius: 8, color: "#fff", fontSize: 12 };

const KPI = ({ label, value, sub, icon: Icon, color = "text-primary", href }) => {
  const inner = (
    <div className="p-4 rounded-xl bg-card border border-border/50 hover:border-primary/30 transition-all">
      <div className="flex items-center justify-between mb-2">
        <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">{label}</p>
        {Icon && <Icon className={`w-4 h-4 ${color}`} />}
      </div>
      <p className="font-heading text-3xl leading-none">{value ?? "—"}</p>
      {sub && <p className="text-xs text-muted-foreground mt-1.5">{sub}</p>}
    </div>
  );
  return href ? <Link to={href}>{inner}</Link> : inner;
};

const Section = ({ title, icon: Icon, children }) => (
  <div className="space-y-4">
    <h2 className="font-heading text-xl flex items-center gap-2">
      <span className="w-1 h-5 rounded-full bg-primary inline-block" />
      {Icon && <Icon className="w-5 h-5 text-primary" />}
      {title}
    </h2>
    {children}
  </div>
);

const Card = ({ children, className = "" }) => (
  <div className={`p-5 rounded-xl bg-card border border-border/50 ${className}`}>{children}</div>
);

export default function AdminCommandCenter() {
  // ── Data fetching ──────────────────────────────────────────────
  const { data: tournaments = [] } = useQuery({
    queryKey: ["cmd-tournaments"],
    queryFn: () => skor.entities.Tournament.list("-created_date", 500).catch(() => []),
    staleTime: 120000,
  });
  const { data: competitions = [] } = useQuery({
    queryKey: ["cmd-competitions"],
    queryFn: () => skor.entities.Competition.list("-created_date", 200).catch(() => []),
    staleTime: 120000,
  });
  const { data: matches = [] } = useQuery({
    queryKey: ["cmd-matches"],
    queryFn: () => skor.entities.Match.list("-created_date", 2000).catch(() => []),
    staleTime: 60000,
  });
  const { data: teams = [] } = useQuery({
    queryKey: ["cmd-teams"],
    queryFn: () => skor.entities.Team.list("-created_date", 1000).catch(() => []),
    staleTime: 120000,
  });
  const { data: profiles = [] } = useQuery({
    queryKey: ["cmd-profiles"],
    queryFn: () => skor.entities.PlayerProfile.list("-created_date", 2000).catch(() => []),
    staleTime: 120000,
  });
  const { data: tournamentPlayers = [] } = useQuery({
    queryKey: ["cmd-tp"],
    queryFn: () => skor.entities.TournamentPlayer.list("-created_date", 5000).catch(() => []),
    staleTime: 120000,
  });
  const { data: payments = [] } = useQuery({
    queryKey: ["cmd-payments"],
    queryFn: () => skor.entities.PaymentRecord.list("-created_date", 2000).catch(() => []),
    staleTime: 120000,
  });
  const { data: sponsors = [] } = useQuery({
    queryKey: ["cmd-sponsors"],
    queryFn: () => skor.entities.TournamentSponsor.list("-created_date", 500).catch(() => []),
    staleTime: 120000,
  });
  const { data: sponsorMetrics = [] } = useQuery({
    queryKey: ["cmd-sponsor-metrics"],
    queryFn: () => skor.entities.SponsorMetric.list("-created_date", 10000).catch(() => []),
    staleTime: 60000,
  });
  // Counted on the server: every tracked page view plus cookie-free counts, not just the latest 10,000 rows.
  const { data: traffic = [] } = useQuery({
    queryKey: ["cmd-traffic-daily"],
    queryFn: async () => { const { data, error } = await skor.supabase.rpc("admin_traffic_daily", { p_days: 30 }); if (error) throw error; return data || []; },
    staleTime: 60000,
  });
  const { data: clubs = [] } = useQuery({
    queryKey: ["cmd-clubs"],
    queryFn: () => skor.entities.Club.list("-created_date", 500).catch(() => []),
    staleTime: 120000,
  });

  // ── Derived stats ──────────────────────────────────────────────
  const liveMatches = matches.filter(m => m.status === "Live").length;
  const completedMatches = matches.filter(m => m.status === "Completed" || m.status === "completed").length;
  const liveTournaments = tournaments.filter(t => t.status === "Live").length;
  const openTournaments = tournaments.filter(t => t.status === "Open").length;
  const successPayments = payments.filter(p => p.status === "Success");
  const totalRevenue = successPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const pendingTeams = teams.filter(t => !t.registration_status || t.registration_status === "Pending").length;
  const claimedClubs = clubs.filter(c => c.claim_status === "claimed" || c.owner_email).length;

  // Top scorers from profiles
  const topScorers = useMemo(() =>
    [...profiles]
      .filter(p => (p.career_goals || 0) > 0)
      .sort((a, b) => (b.career_goals || 0) - (a.career_goals || 0))
      .slice(0, 8),
    [profiles]
  );

  // Top tournaments by team count
  const tournamentEngagement = useMemo(() => {
    const counts = teams.reduce((acc, t) => {
      if (!t.tournament_id) return acc;
      acc[t.tournament_id] = (acc[t.tournament_id] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts)
      .map(([id, count]) => {
        const t = tournaments.find(x => x.id === id);
        return { id, tournament_id: id, name: t?.name || "Unknown", teams: count, status: t?.status || "-" };
      })
      .sort((a, b) => b.teams - a.teams)
      .slice(0, 8);
  }, [teams, tournaments]);

  // Sport distribution
  const sportData = useMemo(() => {
    const counts = tournaments.reduce((acc, t) => {
      acc[t.sport || "Other"] = (acc[t.sport || "Other"] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [tournaments]);

  // Sponsor performance — event-based (each row = 1 interaction event)
  const sponsorTotals = useMemo(() => aggregateEventMetrics(sponsorMetrics), [sponsorMetrics]);

  const sponsorPerf = useMemo(() => {
    const byKey = {};
    for (const m of sponsorMetrics) {
      const key = m.sponsor_name || m.sponsor_id || "Unknown";
      if (!byKey[key]) byKey[key] = { name: key, impressions: 0, clicks: 0 };
      const t = m.metric_type || "impression";
      if (t === "impression") byKey[key].impressions++;
      else if (t === "click") byKey[key].clicks++;
    }
    return Object.values(byKey).sort((a, b) => b.impressions - a.impressions).slice(0, 6);
  }, [sponsorMetrics]);

  const ctr = sponsorTotals.impressions
    ? ((sponsorTotals.clicks / sponsorTotals.impressions) * 100).toFixed(2)
    : "0.00";

  // Page views last 30 days chart
  const pvChart = useMemo(() => traffic.map((d) => ({
    date: String(d.day).slice(5),
    views: Number(d.tracked_views || 0),
    cookieFree: Number(d.cookie_free_views || 0),
    visitors: Number(d.tracked_visitors || 0),
  })), [traffic]);
  const trafficTotals = useMemo(() => pvChart.reduce((t, d) => ({ views: t.views + d.views, cookieFree: t.cookieFree + d.cookieFree }), { views: 0, cookieFree: 0 }), [pvChart]);

  // Player position distribution
  const positionData = useMemo(() => {
    const counts = tournamentPlayers.reduce((acc, p) => {
      const pos = p.position || "Other";
      acc[pos] = (acc[pos] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [tournamentPlayers]);

  return (
    <div className="space-y-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-widest text-primary mb-1">Admin · Command Centre</p>
        <h1 className="font-heading text-4xl">PLATFORM OVERVIEW</h1>
        <p className="text-sm text-muted-foreground mt-1">Live snapshot of tournament engagement, player stats, and sponsor performance</p>
      </div>

      {/* ── PLATFORM KPIs ── */}
      <Section title="PLATFORM HEALTH" icon={Activity}>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <KPI label="Total Tournaments" value={tournaments.length} sub={`${liveTournaments} live · ${openTournaments} open`} icon={Trophy} />
          <KPI label="Competitions" value={competitions.length} sub="Multi-season leagues" icon={Star} color="text-blue-400" />
          <KPI label="Registered Teams" value={teams.length} sub={`${pendingTeams} pending approval`} icon={Users} color="text-green-400" />
          <KPI label="Matches Played" value={completedMatches} sub={liveMatches > 0 ? `${liveMatches} live now 🔴` : "All completed"} icon={Activity} color={liveMatches > 0 ? "text-red-400" : "text-muted-foreground"} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <KPI label="Player Profiles" value={profiles.length} sub="Digital football IDs" icon={Shield} color="text-yellow-400" />
          <KPI label="Tournament Players" value={tournamentPlayers.length} sub="Squad registrations" icon={Users} color="text-purple-400" />
          <KPI label="Clubs" value={clubs.length} sub={`${claimedClubs} claimed`} icon={Globe} color="text-orange-400" />
          <KPI label="Revenue Collected" value={`₦${totalRevenue.toLocaleString()}`} sub={`${successPayments.length} payments`} icon={CreditCard} color="text-green-400" />
        </div>
      </Section>

      {/* ── TOURNAMENT ENGAGEMENT ── */}
      <Section title="TOURNAMENT ENGAGEMENT" icon={Trophy}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <h3 className="font-heading text-base mb-4 text-muted-foreground uppercase tracking-widest">Top Tournaments by Teams</h3>
            <div className="space-y-2">
              {tournamentEngagement.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No data yet</p>
              ) : tournamentEngagement.map((t, i) => {
                const max = tournamentEngagement[0].teams;
                const pct = Math.round((t.teams / max) * 100);
                return (
                  <div key={t.id || t.tournament_id || `${t.name || "unknown"}-${i}`} className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground w-5">{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between text-sm mb-0.5">
                        <span className="truncate">{t.name}</span>
                        <span className="font-bold ml-2 shrink-0" style={{ color: ACCENT }}>{t.teams} teams</span>
                      </div>
                      <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: ACCENT }} />
                      </div>
                    </div>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${t.status === "Live" ? "bg-red-500/20 text-red-400" : t.status === "Open" ? "bg-green-500/20 text-green-400" : "bg-secondary text-muted-foreground"}`}>
                      {t.status}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <h3 className="font-heading text-base mb-4 text-muted-foreground uppercase tracking-widest">Sport Distribution</h3>
            {sportData.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No data</p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={sportData} cx="50%" cy="50%" outerRadius={85} dataKey="value"
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                    labelLine={false} fontSize={11}>
                    {sportData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </Card>
        </div>
      </Section>

      {/* ── PLAYER STATS ── */}
      <Section title="PLAYER STATISTICS" icon={Users}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <h3 className="font-heading text-base mb-4 text-muted-foreground uppercase tracking-widest">Top Scorers (Career)</h3>
            <div className="space-y-2">
              {topScorers.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No player data yet</p>
              ) : topScorers.map((p, i) => (
                <div key={p.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-secondary/40 transition-colors">
                  <span className={`font-heading text-lg w-6 shrink-0 ${i < 3 ? "text-primary" : "text-muted-foreground"}`}>{i + 1}</span>
                  <div className="w-8 h-8 rounded-full bg-primary/10 border border-primary/20 overflow-hidden shrink-0 flex items-center justify-center">
                    {p.photo_url
                      ? <img src={p.photo_url} alt="" className="w-full h-full object-cover" />
                      : <span className="text-xs font-bold text-primary">{(p.full_name || "?")[0]}</span>
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{p.full_name}</p>
                    <p className="text-xs text-muted-foreground">{p.primary_position || "—"} · {p.current_team || "—"}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-heading text-xl leading-none" style={{ color: ACCENT }}>{p.career_goals || 0}</p>
                    <p className="text-[10px] text-muted-foreground font-bold">GOALS</p>
                  </div>
                  {p.career_assists > 0 && (
                    <div className="text-right shrink-0 ml-2">
                      <p className="font-heading text-lg leading-none text-blue-400">{p.career_assists}</p>
                      <p className="text-[10px] text-muted-foreground font-bold">AST</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <h3 className="font-heading text-base mb-4 text-muted-foreground uppercase tracking-widest">Player Positions</h3>
            {positionData.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No data</p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={positionData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" horizontal={false} />
                  <XAxis type="number" tick={{ fill: "#888", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" tick={{ fill: "#888", fontSize: 11 }} axisLine={false} tickLine={false} width={80} />
                  <Tooltip contentStyle={TOOLTIP} />
                  <Bar dataKey="value" fill={ACCENT} radius={[0, 4, 4, 0]} name="Players" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Card>
        </div>
      </Section>

      {/* ── SPONSOR PERFORMANCE ── */}
      <Section title="SPONSOR PERFORMANCE" icon={Zap}>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <KPI label="Active Sponsors" value={sponsors.filter(s => s.is_active !== false).length} sub={`${sponsors.length} total`} icon={Star} />
          <KPI label="Total Impressions" value={sponsorTotals.impressions.toLocaleString()} icon={Eye} color="text-blue-400" />
          <KPI label="Total Clicks" value={sponsorTotals.clicks.toLocaleString()} sub={`${ctr}% CTR`} icon={MousePointerClick} color="text-green-400" />
          <KPI label="Total Events" value={sponsorMetrics.length.toLocaleString()} sub="All tracked interactions" icon={TrendingUp} color="text-yellow-400" />
        </div>
        <Card>
          <h3 className="font-heading text-base mb-4 text-muted-foreground uppercase tracking-widest">Sponsor Visibility Ranking</h3>
          <div className="space-y-2">
            {sponsorPerf.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No sponsor metric data yet. Add metrics via the Sponsors tab.</p>
            ) : sponsorPerf.map((s, i) => {
              const max = sponsorPerf[0].impressions || 1;
              const pct = Math.round((s.impressions / max) * 100);
              const thisCtr = s.impressions ? ((s.clicks / s.impressions) * 100).toFixed(1) : "0.0";
              return (
                <div key={s.name} className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground w-5">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between text-sm mb-0.5">
                      <span className="truncate font-medium">{s.name}</span>
                      <span className="text-xs text-muted-foreground ml-2 shrink-0">{s.impressions.toLocaleString()} impr · {thisCtr}% CTR</span>
                    </div>
                    <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: COLORS[i % COLORS.length] }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </Section>

      {/* ── WEBSITE TRAFFIC ── */}
      <Section title="WEBSITE TRAFFIC (30 DAYS)" icon={BarChart2}>
        <Card>
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-sm text-muted-foreground">{(trafficTotals.views + trafficTotals.cookieFree).toLocaleString()} page views in 30 days · {trafficTotals.views.toLocaleString()} with analytics consent · {trafficTotals.cookieFree.toLocaleString()} cookie-free</p>
            </div>
          </div>
          {pvChart.every(d => d.views + d.cookieFree === 0) ? (
            <p className="text-sm text-muted-foreground text-center py-8">No traffic data in the last 30 days</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={pvChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="date" tick={{ fill: "#888", fontSize: 10 }} axisLine={false} tickLine={false} interval={4} />
                <YAxis tick={{ fill: "#888", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP} />
                <Area type="monotone" dataKey="views" stackId="pv" stroke={ACCENT} fill={ACCENT} fillOpacity={0.14} strokeWidth={2} name="Tracked (consented)" />
                <Area type="monotone" dataKey="cookieFree" stackId="pv" stroke="#60a5fa" fill="#60a5fa" fillOpacity={0.12} strokeWidth={2} name="Cookie-free count" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </Card>
      </Section>
    </div>
  );
}