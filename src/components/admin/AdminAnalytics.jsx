import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from "recharts";
import {
  Activity, BarChart2, Clock, Eye, Globe, MousePointerClick,
  Repeat, TrendingUp, Users, Download, RefreshCcw, Bug,
} from "lucide-react";
import { todayKey, secondsToReadable } from "@/utils/analytics";

// ─── Constants ────────────────────────────────────────────────────────────────
const ACCENT = "#BFFE00";
const COLORS = [ACCENT, "#4D96FF", "#FF6B6B", "#00c896", "#FFD93D", "#A855F7", "#F97316", "#06B6D4"];
const TOOLTIP_STYLE = { background: "#111", border: "1px solid #333", borderRadius: 8, color: "#fff", fontSize: 12 };

const DATE_RANGES = [
  { label: "Today", days: 1 },
  { label: "Yesterday", days: 2, offset: 1 },
  { label: "7 Days", days: 7 },
  { label: "30 Days", days: 30 },
  { label: "90 Days", days: 90 },
  { label: "1 Year", days: 365 },
];

// ─── Micro UI ─────────────────────────────────────────────────────────────────
const KPI = ({ label, value, sub, icon: Icon, color = "text-primary", note }) => (
  <div className="p-4 rounded-xl bg-card border border-border/50 relative group">
    <div className="flex items-center justify-between mb-2">
      <p className="text-xs text-muted-foreground uppercase tracking-wider">{label}</p>
      {Icon && <Icon className={`w-4 h-4 ${color}`} />}
    </div>
    <p className="font-heading text-3xl">{value ?? "—"}</p>
    {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
    {note && (
      <p className="text-xs text-muted-foreground/50 mt-1 italic">{note}</p>
    )}
  </div>
);

const SectionHeader = ({ title, sub }) => (
  <div className="mb-4">
    <h2 className="font-heading text-2xl flex items-center gap-2">
      <span className="w-1 h-6 rounded-full bg-primary inline-block" />
      {title}
    </h2>
    {sub && <p className="text-sm text-muted-foreground mt-1">{sub}</p>}
  </div>
);

const Card = ({ children, className = "" }) => (
  <div className={`p-5 rounded-xl bg-card border border-border/50 ${className}`}>{children}</div>
);

const Empty = ({ text = "No data in this period" }) => (
  <p className="text-sm text-muted-foreground py-4 text-center">{text}</p>
);

function BarList({ items = [], nameKey = "name", valueKey = "value", color = ACCENT }) {
  if (!items.length) return <Empty />;
  const max = Math.max(...items.map(i => i[valueKey]), 1);
  return (
    <div className="space-y-2">
      {items.map((item, i) => {
        const pct = Math.round((item[valueKey] / max) * 100);
        return (
          <div key={item[nameKey] + i} className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground w-5 shrink-0">{i + 1}</span>
            <div className="flex-1 min-w-0">
              <div className="flex justify-between text-sm mb-0.5">
                <span className="truncate">{item[nameKey]}</span>
                <span className="font-bold ml-2 shrink-0" style={{ color }}>{item[valueKey].toLocaleString()}</span>
              </div>
              <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function exportCsv(rows, filename) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  const csv = [keys.join(","), ...rows.map(r => keys.map(k => `"${String(r[k] ?? "").replace(/"/g, '""')}"`).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function AdminAnalytics() {
  const [rangeIdx, setRangeIdx] = useState(3); // default 30 days
  const [tab, setTab] = useState("overview");
  const [showDebug, setShowDebug] = useState(false);

  const range = DATE_RANGES[rangeIdx];

  // ── Server-aggregated website analytics ────────────────────────────────────
  // Do NOT fetch raw PageView rows for KPI calculations. PostgREST row limits
  // cap normal SELECT responses (commonly at 1,000 rows), which previously made
  // Total / Week / Month / charts silently wrong once traffic crossed that cap.
  const { data: analytics, isLoading: pvLoading, refetch: refetchPv } = useQuery({
    queryKey: ["admin-website-analytics-v34", range.days, range.offset || 0],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_website_analytics", {
        p_days: range.days,
        p_offset: range.offset || 0,
      });
      if (error) throw error;
      return data || {};
    },
    staleTime: 30000,
    refetchInterval: tab === "realtime" ? 30000 : false,
  });

  const { data: allTournaments = [] } = useQuery({
    queryKey: ["admin-tournaments-v2"],
    queryFn: () => skor.entities.Tournament.list("-created_date", 5000).catch(() => []),
    staleTime: 300000,
  });
  const { data: allCompetitions = [] } = useQuery({
    queryKey: ["admin-competitions-v2"],
    queryFn: () => skor.entities.Competition.list("-created_date", 2000).catch(() => []),
    staleTime: 300000,
  });
  const { data: allTeams = [] } = useQuery({
    queryKey: ["admin-teams-v2"],
    queryFn: () => skor.entities.Team.list("-created_date", 10000).catch(() => []),
    staleTime: 300000,
  });
  const { data: allPlayers = [] } = useQuery({
    queryKey: ["admin-players-v2"],
    queryFn: () => skor.entities.TournamentPlayer.list("-created_date", 10000).catch(() => []),
    staleTime: 300000,
  });
  const { data: allMatches = [] } = useQuery({
    queryKey: ["admin-matches-v2"],
    queryFn: () => skor.entities.Match.list("-created_date", 10000).catch(() => []),
    staleTime: 300000,
  });
  const { data: allProfiles = [] } = useQuery({
    queryKey: ["admin-profiles-v2"],
    queryFn: () => skor.entities.PlayerProfile.list("-created_date", 5000).catch(() => []),
    staleTime: 300000,
  });
  const { data: allClubs = [] } = useQuery({
    queryKey: ["admin-clubs-v2"],
    queryFn: () => skor.entities.Club.list("-created_date", 2000).catch(() => []),
    staleTime: 300000,
  });
  const { data: allPayments = [] } = useQuery({
    queryKey: ["admin-payments-v2"],
    queryFn: () => skor.entities.PaymentRecord.list("-created_date", 5000).catch(() => []),
    staleTime: 300000,
  });

  const today = todayKey();
  const ov = analytics?.overview || {};
  const totalViews = Number(ov.total_views || 0);
  const rangeViewCount = Number(ov.range_views || 0);
  const todayViewCount = Number(ov.today_views || 0);
  const weekViewCount = Number(ov.week_views || 0);
  const monthViewCount = Number(ov.month_views || 0);
  const uniqueVisitors = Number(ov.unique_visitors || 0);
  const returningVisitors = Number(ov.returning_visitors || 0);
  const totalSessions = Number(ov.sessions || 0);
  const activeNow = Number(ov.active_now || 0);
  const avgSessionDuration = Number(ov.avg_session_duration_seconds || 0);
  const avgPagesPerSession = Number(ov.pages_per_session || 0);
  const bounceCount = Number(ov.bounce_count || 0);
  const bounceRate = `${Number(ov.bounce_rate || 0).toFixed(1).replace(/\\.0$/, "")}%`;

  const dailyTraffic = analytics?.daily_traffic || [];
  const sourceData = (analytics?.traffic_sources || []).slice(0, 8);
  const deviceData = (analytics?.devices || []).slice(0, 5);
  const browserData = (analytics?.browsers || []).slice(0, 6);
  const osData = (analytics?.operating_systems || []).slice(0, 6);
  const countryData = (analytics?.countries || []).slice(0, 10);
  const cityData = (analytics?.cities || []).slice(0, 10);
  const pageTypeData = (analytics?.page_types || []).slice(0, 10);
  const livePages = (analytics?.realtime_pages || []).slice(0, 10);
  const topPages = (analytics?.top_pages || []).map((p) => ({
    page: p.page,
    views: Number(p.views || 0),
    visitors: Number(p.visitors || 0),
    avgTime: secondsToReadable(Number(p.avg_time_seconds || 0)),
    bounceRate: `${Number(p.bounce_rate || 0).toFixed(1).replace(/\\.0$/, "")}%`,
  }));

  // Platform stats
  const liveMatches = allMatches.filter(m => m.status === "Live").length;
  const completedMatches = allMatches.filter(m => m.status === "Completed").length;
  const successPayments = allPayments.filter(p => p.status === "Success");
  const totalRevenue = successPayments.reduce((s, p) => s + Number(p.amount || 0), 0);

  const TABS = [
    { id: "overview", label: "Overview" },
    { id: "traffic", label: "Traffic" },
    { id: "pages", label: "Pages" },
    { id: "devices", label: "Devices & Location" },
    { id: "platform", label: "Platform Stats" },
    { id: "realtime", label: "Realtime" },
  ];

  if (pvLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-4 border-border border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-3xl flex items-center gap-2">
            <BarChart2 className="w-7 h-7 text-primary" /> ANALYTICS
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Source: server-aggregated PageView data · {totalViews.toLocaleString()} total records
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Date range picker */}
          <div className="flex gap-1 bg-secondary rounded-lg p-1">
            {DATE_RANGES.map((r, i) => (
              <button key={r.label} onClick={() => setRangeIdx(i)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors ${rangeIdx === i ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                {r.label}
              </button>
            ))}
          </div>
          <button onClick={() => refetchPv()} className="p-2 rounded-lg border border-border hover:bg-secondary transition-colors" title="Refresh">
            <RefreshCcw className="w-4 h-4 text-muted-foreground" />
          </button>
          <button onClick={() => exportCsv(topPages, `skor-analytics-${today}.csv`)}
            className="flex items-center gap-1 px-3 py-2 rounded-lg border border-border hover:bg-secondary transition-colors text-xs font-semibold">
            <Download className="w-3.5 h-3.5" /> Export
          </button>
          <button onClick={() => setShowDebug(v => !v)}
            className="flex items-center gap-1 px-3 py-2 rounded-lg border border-border hover:bg-secondary transition-colors text-xs font-semibold text-muted-foreground">
            <Bug className="w-3.5 h-3.5" /> Debug
          </button>
        </div>
      </div>

      {/* Debug panel */}
      {showDebug && (
        <div className="p-4 rounded-xl bg-yellow-950/30 border border-yellow-800/50 text-xs font-mono space-y-1">
          <p className="font-bold text-yellow-400 mb-2">🐛 Debug Panel (Admin Only)</p>
          <p>Exact PageView count: <strong>{totalViews.toLocaleString()}</strong></p>
          <p>Aggregation source: <strong>PostgreSQL RPC</strong></p>
          <p>Timezone: <strong>{analytics?.timezone || "Africa/Lagos"}</strong></p>
          <p>Generated: <strong>{analytics?.generated_at ? new Date(analytics.generated_at).toLocaleString() : "—"}</strong></p>
          <p>Selected range: <strong>{range.label} ({range.days} days{range.offset ? `, offset ${range.offset}` : ""})</strong></p>
          <p>Range views: <strong>{rangeViewCount.toLocaleString()}</strong></p>
          <p>Today ({today}): <strong>{todayViewCount.toLocaleString()}</strong> — exact database count</p>
          <p>This week: <strong>{weekViewCount.toLocaleString()}</strong> — exact database count</p>
          <p>This month: <strong>{monthViewCount.toLocaleString()}</strong> — exact database count</p>
          <p>Sessions in range: <strong>{totalSessions.toLocaleString()}</strong></p>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 bg-secondary/50 rounded-lg p-1 flex-wrap">
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-md text-sm font-semibold transition-colors ${tab === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── OVERVIEW TAB ── */}
      {tab === "overview" && (
        <div className="space-y-6">
          <SectionHeader title="WEBSITE OVERVIEW" sub={`Showing data for: ${range.label} · Source: PageView.created_date`} />

          {/* Headline KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <KPI label="Total Views (all time)" value={totalViews.toLocaleString()}
              sub="All PageView records" icon={Eye} />
            <KPI label={`Views (${range.label})`} value={rangeViewCount.toLocaleString()}
              sub={`of ${totalViews.toLocaleString()} all-time`} icon={Eye} color="text-green-400" />
            <KPI label="Today Views" value={todayViewCount.toLocaleString()}
              sub={`of ${totalViews.toLocaleString()} all-time`} icon={Activity} color="text-yellow-400" />
            <KPI label="Active Now" value={activeNow} sub="Last 5 minutes" icon={Activity} color="text-red-400" />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <KPI label="Unique Visitors" value={uniqueVisitors.toLocaleString()}
              sub={`in last ${range.days} days`} icon={Users} />
            <KPI label="Returning Visitors" value={returningVisitors.toLocaleString()}
              sub={`${totalSessions ? Math.round((returningVisitors / uniqueVisitors) * 100) : 0}% of visitors`}
              icon={Repeat} color="text-blue-400" />
            <KPI label="Sessions" value={totalSessions.toLocaleString()} icon={TrendingUp} />
            <KPI label="Pages / Session" value={avgPagesPerSession.toFixed(1)} icon={MousePointerClick} color="text-purple-400" />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <KPI label="Avg Session Duration" value={secondsToReadable(avgSessionDuration)} icon={Clock} color="text-orange-400" />
            <KPI label="Bounce Rate" value={bounceRate}
              sub={`${bounceCount} single-page sessions`} icon={MousePointerClick} color="text-red-400" />
            <KPI label="This Week" value={weekViewCount.toLocaleString()}
              sub={`${totalViews ? Math.round((weekViewCount / totalViews) * 100) : 0}% of all-time`}
              icon={TrendingUp} color="text-green-400" />
            <KPI label="This Month" value={monthViewCount.toLocaleString()}
              sub={`${totalViews ? Math.round((monthViewCount / totalViews) * 100) : 0}% of all-time`}
              icon={TrendingUp} color="text-blue-400" />
          </div>

          {/* Traffic trend */}
          <Card>
            <h3 className="font-heading text-lg mb-4">Traffic Trend — {range.label}</h3>
            {dailyTraffic.every(d => d.pageViews === 0) ? (
              <Empty text="No page views in this period" />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={dailyTraffic}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="date" tick={{ fill: "#888", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "#888", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="pageViews" stroke={ACCENT} fill={ACCENT} fillOpacity={0.15} name="Page Views" strokeWidth={2} />
                  <Area type="monotone" dataKey="visitors" stroke="#4D96FF" fill="#4D96FF" fillOpacity={0.1} name="Unique Visitors" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </Card>

          {/* Sources pie */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <h3 className="font-heading text-lg mb-4">Traffic Sources</h3>
              {sourceData.length === 0 ? <Empty /> : (
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={sourceData} cx="50%" cy="50%" outerRadius={90} dataKey="value" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                      {sourceData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </Card>
            <Card>
              <h3 className="font-heading text-lg mb-4">Sources Breakdown</h3>
              <BarList items={sourceData} />
            </Card>
          </div>
        </div>
      )}

      {/* ── TRAFFIC TAB ── */}
      {tab === "traffic" && (
        <div className="space-y-6">
          <SectionHeader title="TRAFFIC ANALYSIS" />

          <Card>
            <h3 className="font-heading text-lg mb-4">Daily Views & Visitors</h3>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={dailyTraffic}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="date" tick={{ fill: "#888", fontSize: 10 }} axisLine={false} />
                <YAxis tick={{ fill: "#888", fontSize: 11 }} axisLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="pageViews" fill={ACCENT} name="Page Views" radius={[4, 4, 0, 0]} />
                <Bar dataKey="visitors" fill="#4D96FF" name="Visitors" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <h3 className="font-heading text-base mb-3 text-muted-foreground uppercase tracking-wider">Traffic Sources</h3>
              <BarList items={sourceData} />
            </Card>
            <Card>
              <h3 className="font-heading text-base mb-3 text-muted-foreground uppercase tracking-wider">Page Types</h3>
              <BarList items={pageTypeData} />
            </Card>
          </div>
        </div>
      )}

      {/* ── PAGES TAB ── */}
      {tab === "pages" && (
        <div className="space-y-6">
          <SectionHeader title="TOP PAGES" sub="Ranked by page views in selected period" />
          <Card>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-heading text-lg">Most Visited Pages</h3>
              <button onClick={() => exportCsv(topPages, `top-pages-${today}.csv`)}
                className="flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
                <Download className="w-3.5 h-3.5" /> Export
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[600px]">
                <thead>
                  <tr className="border-b border-border/50 text-left text-xs uppercase tracking-widest text-muted-foreground">
                    <th className="py-2 pr-4">#</th>
                    <th className="py-2 pr-4">Page</th>
                    <th className="py-2 pr-4 text-right">Views</th>
                    <th className="py-2 pr-4 text-right">Visitors</th>
                    <th className="py-2 pr-4 text-right">Avg Time</th>
                    <th className="py-2 text-right">Bounce</th>
                  </tr>
                </thead>
                <tbody>
                  {topPages.map((p, i) => (
                    <tr key={p.page} className="border-b border-border/30 hover:bg-secondary/30">
                      <td className="py-2.5 pr-4 text-muted-foreground">{i + 1}</td>
                      <td className="py-2.5 pr-4 max-w-[280px] truncate font-mono text-xs">{p.page}</td>
                      <td className="py-2.5 pr-4 text-right font-bold" style={{ color: ACCENT }}>{p.views.toLocaleString()}</td>
                      <td className="py-2.5 pr-4 text-right text-muted-foreground">{p.visitors.toLocaleString()}</td>
                      <td className="py-2.5 pr-4 text-right text-muted-foreground">{p.avgTime}</td>
                      <td className="py-2.5 text-right text-muted-foreground">{p.bounceRate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {topPages.length === 0 && <Empty />}
            </div>
          </Card>
        </div>
      )}

      {/* ── DEVICES & LOCATION TAB ── */}
      {tab === "devices" && (
        <div className="space-y-6">
          <SectionHeader title="DEVICES & LOCATION" />
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            <Card>
              <h3 className="font-heading text-sm mb-4 text-muted-foreground uppercase tracking-wider">Devices</h3>
              <BarList items={deviceData} color="#4D96FF" />
            </Card>
            <Card>
              <h3 className="font-heading text-sm mb-4 text-muted-foreground uppercase tracking-wider">Browsers</h3>
              <BarList items={browserData} color="#00c896" />
            </Card>
            <Card>
              <h3 className="font-heading text-sm mb-4 text-muted-foreground uppercase tracking-wider">Operating Systems</h3>
              <BarList items={osData} color="#FFD93D" />
            </Card>
            <Card>
              <h3 className="font-heading text-sm mb-4 text-muted-foreground uppercase tracking-wider">Countries</h3>
              <BarList items={countryData} color="#A855F7" />
              <p className="mt-3 text-[11px] leading-4 text-muted-foreground">Country comes from the visitor's device time zone (recorded from 1 Nov 2026). Earlier visits show as Unknown.</p>
            </Card>
          </div>
          {cityData.some((c) => !/^unknown$/i.test(String(c?.name ?? c?.label ?? c?.city ?? c?.[0] ?? "unknown"))) && (
          <Card>
            <h3 className="font-heading text-base mb-4 text-muted-foreground uppercase tracking-wider">Top Cities</h3>
            <BarList items={cityData} />
          </Card>
          )}
        </div>
      )}

      {/* ── PLATFORM STATS TAB ── */}
      {tab === "platform" && (
        <div className="space-y-6">
          <SectionHeader title="PLATFORM OVERVIEW" sub="All-time entity counts" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <KPI label="Tournaments" value={allTournaments.length}
              sub={`${allTournaments.filter(t => ["Live", "Open"].includes(t.status)).length} active`} icon={TrendingUp} />
            <KPI label="Competitions" value={allCompetitions.length} icon={Activity} color="text-blue-400" />
            <KPI label="Teams" value={allTeams.length} icon={Users} color="text-green-400" />
            <KPI label="Player Profiles" value={allProfiles.length} icon={Users} color="text-yellow-400" />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <KPI label="Matches Played" value={completedMatches}
              sub={liveMatches > 0 ? `${liveMatches} live now` : "None live"} icon={Activity} color="text-red-400" />
            <KPI label="Tournament Players" value={allPlayers.length} icon={Users} color="text-purple-400" />
            <KPI label="Clubs" value={allClubs.length}
              sub={`${allClubs.filter(c => c.claim_status === "claimed" || c.owner_email).length} claimed`}
              icon={Globe} color="text-orange-400" />
            <KPI label="Revenue Received" value={`₦${totalRevenue.toLocaleString()}`}
              sub={`${successPayments.length} payments`} icon={TrendingUp} color="text-green-400" />
          </div>

          {/* Registrations by tournament */}
          <Card>
            <h3 className="font-heading text-lg mb-4">Top Tournaments by Team Count</h3>
            <BarList items={
              Object.entries(
                allTeams.reduce((acc, t) => {
                  const k = t.tournament_id || "unknown";
                  acc[k] = (acc[k] || 0) + 1;
                  return acc;
                }, {})
              )
              .map(([id, count]) => {
                const t = allTournaments.find(x => x.id === id);
                return { name: t?.name || id, value: count };
              })
              .sort((a, b) => b.value - a.value)
              .slice(0, 10)
            } />
          </Card>
        </div>
      )}

      {/* ── REALTIME TAB ── */}
      {tab === "realtime" && (
        <div className="space-y-6">
          <SectionHeader title="REALTIME" sub="Pages viewed in the last 5 minutes" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <KPI label="Active Users Now" value={activeNow} sub="Last 5 min" icon={Activity} color="text-red-400" />
            <KPI label="Live Matches" value={liveMatches} icon={TrendingUp} color="text-green-400" />
            <KPI label="Pages Being Viewed" value={livePages.length} sub="Distinct paths" icon={Eye} />
          </div>
          <Card>
            <h3 className="font-heading text-lg mb-4">Active Pages (Last 5 Minutes)</h3>
            {livePages.length === 0 ? (
              <Empty text="No live traffic detected. Data updates every 15 seconds." />
            ) : (
              <BarList items={livePages} />
            )}
          </Card>
        </div>
      )}
    </div>
  );
}