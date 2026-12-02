import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { skor } from '@/api/skorClient';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Banknote, Download, Eye, MousePointerClick, Presentation, Target, Users, ShieldCheck } from 'lucide-react';
import SponsorKpiCard from '@/components/sponsor-command/SponsorKpiCard';
import SponsorPortfolioTable from '@/components/sponsor-command/SponsorPortfolioTable';
import SponsorActivationPlanner from '@/components/sponsor-command/SponsorActivationPlanner';
import { SponsorTrendChart, SponsorVisibilityChart } from '@/components/sponsor-command/SponsorCharts';
import { aggregateSponsorMetrics, buildDailyMetrics, exportSponsorCsv, formatCurrency, safeNumber } from '@/components/sponsor-command/sponsorUtils';
import { buildSponsorHealth } from '@/lib/ecosystemEngine';

const safeList = async (entityName, sort = '-created_date', limit = 300) => {
  try {
    const entity = skor.entities?.[entityName];
    if (!entity?.list) return [];
    return await entity.list(sort, limit);
  } catch (error) {
    console.warn(`Unable to load ${entityName}`, error);
    return [];
  }
};

export default function SponsorCommandCenter() {
  const [competitionId, setCompetitionId] = useState('all');
  const [tier, setTier] = useState('all');

  const { data: metrics = [], isLoading: loadingMetrics } = useQuery({ queryKey: ['sponsor-command-metrics'], queryFn: () => safeList('SponsorMetric', '-created_date', 1000) });
  const { data: sponsors = [], isLoading: loadingSponsors } = useQuery({ queryKey: ['sponsor-command-sponsors'], queryFn: () => safeList('TournamentSponsor', '-created_date', 500) });
  const { data: competitions = [] } = useQuery({ queryKey: ['sponsor-command-competitions'], queryFn: () => safeList('Competition', '-created_date', 200) });
  const { data: matches = [] } = useQuery({ queryKey: ['sponsor-command-matches'], queryFn: () => safeList('Match', '-match_date', 500) });
  const { data: ticketOrders = [] } = useQuery({ queryKey: ['sponsor-command-tickets'], queryFn: () => safeList('TicketOrder', '-created_date', 500) });

  const filteredSponsors = useMemo(() => sponsors.filter((s) => {
    if (competitionId !== 'all' && s.competition_id !== competitionId) return false;
    if (tier !== 'all' && s.tier !== tier) return false;
    return true;
  }), [sponsors, competitionId, tier]);

  const filteredMetrics = useMemo(() => metrics.filter((m) => {
    if (competitionId !== 'all' && m.competition_id !== competitionId) return false;
    return true;
  }), [metrics, competitionId]);

  const sponsorRows = useMemo(() => aggregateSponsorMetrics(filteredMetrics, filteredSponsors), [filteredMetrics, filteredSponsors]);
  const sponsorHealth = useMemo(() => buildSponsorHealth(filteredSponsors, filteredMetrics), [filteredSponsors, filteredMetrics]);
  const trendData = useMemo(() => buildDailyMetrics(filteredMetrics), [filteredMetrics]);

  const totals = useMemo(() => sponsorRows.reduce((acc, s) => ({
    impressions: acc.impressions + safeNumber(s.impressions),
    clicks: acc.clicks + safeNumber(s.clicks),
    checkins: acc.checkins + safeNumber(s.checkins),
    leads: acc.leads + safeNumber(s.leads),
    value: acc.value + safeNumber(s.value),
  }), { impressions: 0, clicks: 0, checkins: 0, leads: 0, value: 0 }), [sponsorRows]);

  const matchSponsorSlots = matches.filter(m => m.sponsor_name || m.sponsor_logo_url).length;
  const ticketRevenue = ticketOrders.reduce((sum, order) => sum + safeNumber(order.amount || order.total_amount), 0);
  const ctr = totals.impressions ? ((totals.clicks / totals.impressions) * 100).toFixed(2) : '0.00';
  const isLoading = loadingMetrics || loadingSponsors;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12">
      <div className="mb-8 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div>
          <Badge className="mb-4 bg-primary/10 text-primary hover:bg-primary/10">Commercial command layer</Badge>
          <h1 className="font-heading text-5xl leading-none sm:text-7xl">SPONSOR DASHBOARD</h1>
          <p className="mt-4 max-w-3xl text-muted-foreground">
            A FIFA-style commercial room for brands sponsoring tournaments: sponsor inventory, live visibility, engagement, leads, ticket value, placements and exportable ROI reports.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={() => exportSponsorCsv(sponsorRows)} className="gap-2"><Download className="h-4 w-4" /> Export ROI CSV</Button>
            <Button variant="outline" className="gap-2" onClick={() => window.print()}><Presentation className="h-4 w-4" /> Print Sponsor Report</Button>
            <Button asChild variant="outline" className="gap-2"><a href="/sponsor-portal" target="_blank"><ShieldCheck className="h-4 w-4" /> Sponsor Portal</a></Button>
          </div>
        </div>
        <SponsorActivationPlanner />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-6">
        <SponsorKpiCard icon={Eye} label="Impressions" value={totals.impressions.toLocaleString()} hint="Sponsor views" />
        <SponsorKpiCard icon={MousePointerClick} label="Clicks" value={totals.clicks.toLocaleString()} hint={`${ctr}% CTR`} />
        <SponsorKpiCard icon={Users} label="Leads" value={totals.leads.toLocaleString()} hint="Captured fan interest" />
        <SponsorKpiCard icon={Target} label="Check-ins" value={totals.checkins.toLocaleString()} hint="On-ground proof" />
        <SponsorKpiCard icon={Banknote} label="Media Value" value={formatCurrency(totals.value)} hint="Reported campaign value" />
        <SponsorKpiCard icon={Presentation} label="Sponsored Matches" value={matchSponsorSlots.toLocaleString()} hint={`${formatCurrency(ticketRevenue)} ticket flow`} />
        <SponsorKpiCard icon={Target} label="Top Sponsor Health" value={sponsorHealth[0]?.health_score || 0} hint={sponsorHealth[0]?.sponsor_name || 'No sponsor data'} />
      </div>

      <Card className="mb-6 border-border/70">
        <CardContent className="grid gap-3 p-4 md:grid-cols-3">
          <Select value={competitionId} onValueChange={setCompetitionId}>
            <SelectTrigger className="h-11"><SelectValue placeholder="Competition" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All competitions</SelectItem>
              {competitions.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={tier} onValueChange={setTier}>
            <SelectTrigger className="h-11"><SelectValue placeholder="Sponsor tier" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sponsor tiers</SelectItem>
              <SelectItem value="title">Title Sponsor</SelectItem>
              <SelectItem value="gold">Gold Sponsor</SelectItem>
              <SelectItem value="silver">Silver Sponsor</SelectItem>
              <SelectItem value="bronze">Bronze Sponsor</SelectItem>
              <SelectItem value="media">Media Partner</SelectItem>
              <SelectItem value="partner">Partner</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex h-11 items-center rounded-md border border-border px-3 text-sm text-muted-foreground">
            {sponsorRows.length.toLocaleString()} sponsor account{ sponsorRows.length === 1 ? '' : 's' } in this view
          </div>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="rounded-3xl border border-border p-10 text-center text-muted-foreground">Loading sponsor dashboard...</div>
      ) : (
        <Tabs defaultValue="overview" className="space-y-6">
          <TabsList className="grid h-auto w-full grid-cols-2 rounded-2xl p-1 md:grid-cols-5">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="portfolio">Sponsor Portfolio</TabsTrigger>
            <TabsTrigger value="placements">Placements</TabsTrigger>
            <TabsTrigger value="report">ROI Report</TabsTrigger>
            <TabsTrigger value="health">Health Score</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="grid gap-6 lg:grid-cols-2">
            <Card className="border-border/70">
              <CardHeader><CardTitle className="font-heading text-2xl">Visibility by Sponsor</CardTitle></CardHeader>
              <CardContent><SponsorVisibilityChart data={sponsorRows} /></CardContent>
            </Card>
            <Card className="border-border/70">
              <CardHeader><CardTitle className="font-heading text-2xl">30-Day Sponsor Trend</CardTitle></CardHeader>
              <CardContent><SponsorTrendChart data={trendData} /></CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="portfolio">
            <Card className="overflow-hidden border-border/70">
              <CardHeader><CardTitle className="font-heading text-2xl">Sponsor Portfolio & ROI</CardTitle></CardHeader>
              <CardContent className="p-0"><SponsorPortfolioTable sponsors={sponsorRows} /></CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="placements" className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {['homepage', 'match_centre', 'live_match', 'graphics', 'ticketing', 'newsroom', 'rankings', 'gate_checkin'].map((placement) => {
              const impressions = filteredMetrics.filter(m => (m.placement || 'general') === placement).reduce((sum, m) => sum + safeNumber(m.impressions), 0);
              return (
                <Card key={placement} className="border-border/70">
                  <CardContent className="p-5">
                    <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{placement.replace(/_/g, ' ')}</p>
                    <p className="mt-2 font-heading text-3xl">{impressions.toLocaleString()}</p>
                    <p className="mt-1 text-xs text-muted-foreground">impressions recorded</p>
                  </CardContent>
                </Card>
              );
            })}
          </TabsContent>

          <TabsContent value="report">
            <Card className="border-primary/20 bg-primary/5">
              <CardContent className="p-6">
                <Badge className="mb-4 bg-primary text-primary-foreground">Board-ready summary</Badge>
                <h2 className="font-heading text-3xl">Sponsor Report Summary</h2>
                <p className="mt-3 max-w-3xl text-muted-foreground">
                  This report gives organizers proof they can send to brands after a tournament: total digital visibility, audience actions, lead captures, on-ground check-ins, sponsored match inventory and estimated media value.
                </p>
                <div className="mt-6 grid gap-4 md:grid-cols-3">
                  <div className="rounded-2xl bg-background/80 p-5"><p className="text-sm text-muted-foreground">Best performing sponsor</p><p className="mt-1 font-heading text-2xl">{sponsorRows[0]?.name || 'No data yet'}</p></div>
                  <div className="rounded-2xl bg-background/80 p-5"><p className="text-sm text-muted-foreground">Total commercial value</p><p className="mt-1 font-heading text-2xl">{formatCurrency(totals.value)}</p></div>
                  <div className="rounded-2xl bg-background/80 p-5"><p className="text-sm text-muted-foreground">Fan actions</p><p className="mt-1 font-heading text-2xl">{(totals.clicks + totals.leads + totals.checkins).toLocaleString()}</p></div>
                </div>
                <Button className="mt-6 gap-2" onClick={() => exportSponsorCsv(sponsorRows)}><Download className="h-4 w-4" /> Download Full CSV</Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="health">
            <Card className="border-border/70">
              <CardHeader><CardTitle className="font-heading text-2xl">Sponsor Health Board</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {sponsorHealth.map((sponsor, index) => (
                  <div key={sponsor.id || sponsor.sponsor_name} className="grid gap-3 rounded-2xl border border-border/70 bg-background/70 p-4 md:grid-cols-[48px_1fr_120px_120px] md:items-center">
                    <div className="font-heading text-2xl text-primary">#{index + 1}</div>
                    <div>
                      <p className="font-semibold">{sponsor.sponsor_name}</p>
                      <p className="text-xs text-muted-foreground">{sponsor.tier || 'Sponsor'} · {sponsor.placement_count} placements · {sponsor.ctr}% CTR</p>
                    </div>
                    <Badge className="w-fit bg-primary text-primary-foreground">{sponsor.health_score}/100</Badge>
                    <p className="text-sm text-muted-foreground">{sponsor.health_label}</p>
                  </div>
                ))}
                {sponsorHealth.length === 0 && <div className="rounded-2xl border border-dashed border-border p-8 text-center text-muted-foreground">No sponsor health data yet.</div>}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}