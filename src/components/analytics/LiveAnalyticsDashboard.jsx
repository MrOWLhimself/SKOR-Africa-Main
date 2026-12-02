import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { Eye, Users, Globe, Clock, Smartphone, Map } from "lucide-react";

export default function LiveAnalyticsDashboard({ tournamentId }) {
  const [autoRefresh, setAutoRefresh] = useState(true);

  const { data: analytics, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["analytics-live", tournamentId],
    queryFn: () => skor.functions.invoke("getAnalyticsDashboard", { tournament_id: tournamentId }),
    select: d => d.data,
    enabled: !!tournamentId,
    refetchInterval: autoRefresh ? 30000 : false,
  });

  if (isLoading) {
    return <div className="flex items-center justify-center py-20"><div className="w-8 h-8 border-2 border-border border-t-primary rounded-full animate-spin" /></div>;
  }

  if (isError || !analytics) {
    return (
      <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-6 text-sm">
        <p className="font-semibold">Analytics could not be loaded.</p>
        <p className="text-muted-foreground mt-1">{error?.message || "The analytics service returned no data."}</p>
        <button onClick={() => refetch()} className="mt-4 px-3 py-2 rounded-lg bg-primary text-primary-foreground">Try again</button>
      </div>
    );
  }

  const viewsData = Object.entries(analytics.views_over_time || {}).map(([date, count]) => ({
    date: new Date(date).toLocaleDateString("en-GB"),
    views: count,
  })).slice(-14);

  const referrerData = Object.entries(analytics.by_referrer || {}).map(([source, count]) => ({
    name: source,
    value: count,
  }));

  const sectionData = Object.entries(analytics.by_section || {}).map(([section, count]) => ({
    name: section.toUpperCase(),
    value: count,
  }));

  const deviceData = Object.entries(analytics.by_device || {}).map(([device, count]) => ({
    name: device.charAt(0).toUpperCase() + device.slice(1),
    value: count,
  }));

  const COLORS = ["#BFFE00", "#3B82F6", "#8B5CF6", "#EC4899", "#10B981"];

  return (
    <div className="space-y-6">
      {/* Top stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Views", value: analytics.total_views, icon: Eye },
          { label: "Unique Users", value: analytics.unique_users, icon: Users },
          { label: "Unique Sessions", value: analytics.unique_sessions, icon: Globe },
          { label: "Avg Time (sec)", value: analytics.avg_time_spent_seconds, icon: Clock },
        ].map((stat, i) => (
          <div key={i} className="bg-card border border-border/50 p-4 rounded-xl">
            <div className="flex items-center gap-2 mb-2">
              <stat.icon className="w-4 h-4 text-primary" />
              <p className="text-xs text-muted-foreground uppercase">{stat.label}</p>
            </div>
            <p className="font-heading text-2xl">{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Views over time */}
      <div className="bg-card border border-border/50 p-6 rounded-xl">
        <h3 className="font-heading text-lg mb-4">VIEWS OVER TIME (14 Days)</h3>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={viewsData}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
            <XAxis dataKey="date" stroke="rgba(255,255,255,0.5)" />
            <YAxis stroke="rgba(255,255,255,0.5)" />
            <Tooltip contentStyle={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.1)" }} />
            <Line type="monotone" dataKey="views" stroke="#BFFE00" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Referrer sources */}
      <div className="bg-card border border-border/50 p-6 rounded-xl">
        <h3 className="font-heading text-lg mb-4 flex items-center gap-2">
          <Map className="w-5 h-5" /> TRAFFIC SOURCES
        </h3>
        <ResponsiveContainer width="100%" height={300}>
          <PieChart>
            <Pie data={referrerData} cx="50%" cy="50%" labelLine={false} label={({ name, value }) => `${name}: ${value}`} outerRadius={100} fill="#BFFE00" dataKey="value">
              {referrerData.map((_, index) => (
                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Sections */}
        <div className="bg-card border border-border/50 p-6 rounded-xl">
          <h3 className="font-heading text-lg mb-4">POPULAR SECTIONS</h3>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={sectionData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
              <XAxis dataKey="name" stroke="rgba(255,255,255,0.5)" />
              <YAxis stroke="rgba(255,255,255,0.5)" />
              <Bar dataKey="value" fill="#BFFE00" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Devices */}
        <div className="bg-card border border-border/50 p-6 rounded-xl">
          <h3 className="font-heading text-lg mb-4 flex items-center gap-2">
            <Smartphone className="w-5 h-5" /> DEVICE BREAKDOWN
          </h3>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={deviceData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
              <XAxis dataKey="name" stroke="rgba(255,255,255,0.5)" />
              <YAxis stroke="rgba(255,255,255,0.5)" />
              <Bar dataKey="value" fill="#3B82F6" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Auto-refresh toggle */}
      <div className="flex items-center justify-between">
        <label className="text-sm">Auto-refresh every 30 seconds</label>
        <button
          onClick={() => setAutoRefresh(!autoRefresh)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${autoRefresh ? "bg-primary" : "bg-secondary"}`}
        >
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${autoRefresh ? "translate-x-6" : "translate-x-1"}`} />
        </button>
      </div>
    </div>
  );
}
