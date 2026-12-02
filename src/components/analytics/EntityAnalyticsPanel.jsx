import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart, Pie, Cell, Legend,
} from "recharts";
import { Eye, Users, Clock, TrendingUp, Smartphone, Globe } from "lucide-react";

const PRIMARY = "#BFFE00";
const COLORS = ["#BFFE00", "#22c55e", "#3b82f6", "#f59e0b", "#ec4899", "#a855f7", "#64748b"];

const RANGES = [
  { label: "30D", days: 30 },
  { label: "90D", days: 90 },
  { label: "1Y", days: 365 },
  { label: "ALL", days: null },
];

/**
 * Reusable traffic/engagement analytics panel for a single entity
 * (tournament, player, club, or competition). Reads directly from
 * page_views, which AnalyticsTracker.jsx tags with entity_type/entity_id
 * on every page load. Designed to work the same day tracking data starts
 * arriving, and to still make sense years from now once there's real
 * volume -- daily granularity for recent ranges, monthly rollup for "ALL".
 *
 * Usage: <EntityAnalyticsPanel entityType="tournament" entityId={tournament.id} />
 */
export default function EntityAnalyticsPanel({ entityType, entityId, title }) {
  const [range, setRange] = useState(RANGES[1]); // default 90D

  const { data: views = [], isLoading } = useQuery({
    queryKey: ["entity-analytics", entityType, entityId],
    queryFn: () => skor.entities.PageView.filter({ entity_type: entityType, entity_id: entityId }, "-created_at", 20000),
    enabled: !!entityType && !!entityId,
  });

  const filtered = useMemo(() => {
    if (!range.days) return views;
    const cutoff = Date.now() - range.days * 24 * 60 * 60 * 1000;
    return views.filter(v => new Date(v.created_at).getTime() >= cutoff);
  }, [views, range]);

  const kpis = useMemo(() => {
    const totalViews = filtered.length;
    const uniqueVisitors = new Set(filtered.map(v => v.visitor_id).filter(Boolean)).size;
    const avgTime = totalViews
      ? Math.round(filtered.reduce((sum, v) => sum + Number(v.time_on_page_seconds || 0), 0) / totalViews)
      : 0;
    const bounces = filtered.filter(v => v.is_bounce).length;
    const bounceRate = totalViews ? Math.round((bounces / totalViews) * 100) : 0;
    return { totalViews, uniqueVisitors, avgTime, bounceRate };
  }, [filtered]);

  const trendData = useMemo(() => {
    const useMonthly = range.label === "ALL" || range.label === "1Y";
    const buckets = {};
    for (const v of filtered) {
      const d = new Date(v.created_at);
      const key = useMonthly
        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
        : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      buckets[key] = (buckets[key] || 0) + 1;
    }
    return Object.entries(buckets)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, views]) => ({ date: date.slice(useMonthly ? 0 : 5), views }));
  }, [filtered, range]);

  const sourceData = useMemo(() => {
    const counts = {};
    for (const v of filtered) {
      const src = v.traffic_source || "direct";
      counts[src] = (counts[src] || 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, value]) => ({ name, value }));
  }, [filtered]);

  const deviceData = useMemo(() => {
    const counts = {};
    for (const v of filtered) {
      const dev = v.device_type || "unknown";
      counts[dev] = (counts[dev] || 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, value]) => ({ name, value }));
  }, [filtered]);

  if (isLoading) {
    return <div className="text-sm text-muted-foreground py-8 text-center">Loading analytics…</div>;
  }

  if (kpis.totalViews === 0) {
    return (
      <div className="bg-card border border-dashed border-border rounded-xl p-8 text-center text-sm text-muted-foreground">
        No traffic recorded yet for {title || "this page"}. Data will appear here as people visit it.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="font-heading text-lg">{title || "Analytics"}</p>
        <div className="flex gap-1">
          {RANGES.map(r => (
            <button
              key={r.label}
              onClick={() => setRange(r)}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg ${range.label === r.label ? "bg-primary text-primary-foreground" : "bg-secondary/40 text-muted-foreground"}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KPI icon={Eye} label="Total Views" value={kpis.totalViews.toLocaleString()} />
        <KPI icon={Users} label="Unique Visitors" value={kpis.uniqueVisitors.toLocaleString()} />
        <KPI icon={Clock} label="Avg. Time on Page" value={`${kpis.avgTime}s`} />
        <KPI icon={TrendingUp} label="Bounce Rate" value={`${kpis.bounceRate}%`} />
      </div>

      <div className="bg-card border border-border rounded-xl p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-3">Views Over Time</p>
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={trendData}>
            <defs>
              <linearGradient id="viewsGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={PRIMARY} stopOpacity={0.4} />
                <stop offset="95%" stopColor={PRIMARY} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
            <XAxis dataKey="date" stroke="rgba(255,255,255,0.4)" fontSize={11} />
            <YAxis stroke="rgba(255,255,255,0.4)" fontSize={11} allowDecimals={false} />
            <Tooltip contentStyle={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8 }} />
            <Area type="monotone" dataKey="views" stroke={PRIMARY} fill="url(#viewsGradient)" strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-3 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5" /> Traffic Sources
          </p>
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie data={sourceData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={40} outerRadius={65}>
                {sourceData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-card border border-border rounded-xl p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-3 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5" /> Devices
          </p>
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie data={deviceData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={40} outerRadius={65}>
                {deviceData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function KPI({ icon: Icon, label, value }) {
  return (
    <div className="bg-card border border-border rounded-xl p-3">
      <Icon className="w-4 h-4 text-primary mb-2" />
      <p className="font-heading text-xl">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}
