import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Badge } from "@/components/ui/badge";
import { Building2, Eye, MousePointerClick, Share2, TrendingUp } from "lucide-react";

const Card = ({ title, value, sub, icon: Icon }) => (
  <div className="rounded-xl border border-border/50 bg-card p-4">
    <div className="flex items-center justify-between mb-2"><p className="text-xs uppercase tracking-wider text-muted-foreground">{title}</p>{Icon && <Icon className="w-4 h-4 text-primary" />}</div>
    <p className="font-heading text-3xl">{Number(value || 0).toLocaleString()}</p>
    {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
  </div>
);

export default function AdminSponsorDashboard() {
  const { data: tournamentSponsors = [] } = useQuery({ queryKey: ["sponsors-tournament"], queryFn: () => skor.entities.TournamentSponsor.list("-created_date", 1000).catch(() => []) });
  const { data: singleMatchSponsors = [] } = useQuery({ queryKey: ["sponsors-single"], queryFn: () => skor.entities.SingleMatchSponsor.list("-created_date", 1000).catch(() => []) });
  const { data: metrics = [] } = useQuery({ queryKey: ["sponsor-metrics"], queryFn: () => skor.entities.SponsorMetric.list("-created_date", 10000).catch(() => []) });

  const sponsors = [...tournamentSponsors.map((s) => ({ ...s, source: "Tournament" })), ...singleMatchSponsors.map((s) => ({ ...s, source: "Single Match" }))];

  const summary = useMemo(() => {
    const impressions = metrics.filter((m) => m.metric_type === "impression").length;
    const clicks = metrics.filter((m) => m.metric_type === "click").length;
    const shares = metrics.filter((m) => m.metric_type === "share").length;
    const revenue = sponsors.reduce((sum, s) => sum + Number(s.amount_paid || s.package_price || 0), 0);
    return { impressions, clicks, shares, revenue, ctr: impressions ? ((clicks / impressions) * 100).toFixed(1) : "0.0" };
  }, [metrics, sponsors]);

  const metricBySponsor = useMemo(() => metrics.reduce((acc, m) => {
    const key = m.sponsor_id || m.sponsor_name || "Unknown";
    if (!acc[key]) acc[key] = { impressions: 0, clicks: 0, shares: 0, downloads: 0 };
    if (m.metric_type === "impression") acc[key].impressions += 1;
    if (m.metric_type === "click") acc[key].clicks += 1;
    if (m.metric_type === "share") acc[key].shares += 1;
    if (m.metric_type === "download") acc[key].downloads += 1;
    return acc;
  }, {}), [metrics]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl flex items-center gap-2"><Building2 className="w-6 h-6 text-primary" /> Sponsor Dashboard</h2>
        <p className="text-sm text-muted-foreground">Track sponsors, placements, revenue, impressions, clicks, shares, and sponsor performance.</p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card title="Sponsors" value={sponsors.length} icon={Building2} />
        <Card title="Impressions" value={summary.impressions} icon={Eye} />
        <Card title="Clicks" value={summary.clicks} sub={`${summary.ctr}% CTR`} icon={MousePointerClick} />
        <Card title="Shares" value={summary.shares} icon={Share2} />
        <Card title="Revenue" value={summary.revenue} sub="₦ recorded" icon={TrendingUp} />
      </div>

      <div className="rounded-xl border border-border/50 bg-card overflow-hidden">
        <div className="p-4 border-b border-border/50"><h3 className="font-heading text-xl">Sponsor Performance</h3></div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary text-muted-foreground"><tr><th className="p-3 text-left">Sponsor</th><th className="p-3 text-left">Tier</th><th className="p-3 text-left">Source</th><th className="p-3 text-right">Impressions</th><th className="p-3 text-right">Clicks</th><th className="p-3 text-right">Revenue</th></tr></thead>
            <tbody>
              {sponsors.map((s) => {
                const m = metricBySponsor[s.id] || metricBySponsor[s.company_name] || {};
                return <tr key={`${s.source}-${s.id}`} className="border-t border-border/40"><td className="p-3 font-medium">{s.company_name || s.brand_name || "Unnamed Sponsor"}</td><td className="p-3"><Badge variant="outline">{s.tier || "sponsor"}</Badge></td><td className="p-3 text-muted-foreground">{s.source}</td><td className="p-3 text-right">{m.impressions || 0}</td><td className="p-3 text-right">{m.clicks || 0}</td><td className="p-3 text-right">₦{Number(s.amount_paid || s.package_price || 0).toLocaleString()}</td></tr>;
              })}
              {sponsors.length === 0 && <tr><td colSpan="6" className="p-8 text-center text-muted-foreground">No sponsors yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}