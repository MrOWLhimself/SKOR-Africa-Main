import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { skor } from '@/api/skorClient';
import { supabase } from '@/lib/supabase';
import { Badge } from '@/components/ui/badge';
import { Eye, MousePointerClick, Users, Target, Banknote, TrendingUp, ShieldCheck } from 'lucide-react';
import { safeNumber, formatCurrency, tierLabel } from '@/components/sponsor-command/sponsorUtils';
import { SponsorTrendChart } from '@/components/sponsor-command/SponsorCharts';
import { buildDailyMetrics } from '@/components/sponsor-command/sponsorUtils';

const safe = (p, f = []) => p.catch(() => f);

function KpiTile({ icon: Icon, label, value, hint, accent }) {
  return (
    <div className="rounded-2xl border border-border/60 bg-card/80 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{label}</p>
          <p className="mt-2 font-heading text-3xl" style={accent ? { color: accent } : {}}>{value}</p>
          {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </div>
        {Icon && (
          <div className="rounded-2xl p-3" style={{ background: `${accent || '#BFFE00'}18` }}>
            <Icon className="h-5 w-5" style={{ color: accent || '#BFFE00' }} />
          </div>
        )}
      </div>
    </div>
  );
}


export default function SponsorReport() {
  const token = new URLSearchParams(window.location.search).get('token');
  if (token) return <SnapshotSponsorReport token={token} />;
  return <LegacySponsorReport />;
}

function SnapshotSponsorReport({ token }) {
  const { data: report, isLoading, error } = useQuery({
    queryKey: ['sponsor-report-snapshot', token],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_competition_sponsor_report_by_token', { p_token: token });
      if (error) throw error;
      return data;
    },
  });
  if (isLoading) return <div className="min-h-screen bg-background flex items-center justify-center text-muted-foreground">Loading sponsor report…</div>;
  if (error || !report?.snapshot) return <div className="min-h-screen bg-background flex items-center justify-center px-6"><div className="text-center"><ShieldCheck className="mx-auto h-10 w-10 text-muted-foreground"/><h1 className="mt-4 font-heading text-3xl">Report unavailable</h1><p className="mt-2 text-sm text-muted-foreground">This report link is invalid, revoked, or no longer published.</p></div></div>;
  const snap=report.snapshot||{}, comp=snap.competition||{}, sponsor=snap.sponsor||{}, a=snap.audience||{}, e=snap.engagement||{}, sp=snap.sponsor_performance||{};
  const accent=sponsor.accent_color||'#BFFE00';
  return <div className="min-h-screen bg-background">
    <header className="border-b border-border bg-[#0D1117]"><div className="mx-auto max-w-6xl px-4 py-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-[.2em]" style={{color:accent}}>SKOR Africa · Sponsor Intelligence</p><h1 className="mt-2 font-heading text-4xl sm:text-5xl">{report.report_name}</h1><p className="mt-2 text-sm text-white/45">{comp.name} · Published {new Date(report.created_at).toLocaleDateString('en-NG',{day:'numeric',month:'long',year:'numeric'})}</p></div><button onClick={()=>window.print()} className="rounded-xl border border-white/10 px-4 py-2 text-sm font-bold text-white">Print / Save PDF</button></div></header>
    <main className="mx-auto max-w-6xl px-4 py-8 space-y-7">
      <section className="rounded-3xl border border-border bg-card p-6"><div className="flex items-center gap-4">{sponsor.logo_url&&<img src={sponsor.logo_url} className="h-16 w-16 rounded-2xl object-contain bg-white p-2" alt=""/>}<div><p className="text-xs uppercase tracking-widest text-muted-foreground">Reporting partner</p><h2 className="font-heading text-3xl">{sponsor.company_name||'All Sponsor Activity'}</h2><p className="text-xs text-muted-foreground mt-1">Period: {String(snap.period?.from||'').slice(0,10)} → {String(snap.period?.to||'').slice(0,10)}</p></div></div></section>
      <section><h2 className="mb-3 font-heading text-xl">Audience & Competition Reach</h2><div className="grid grid-cols-2 md:grid-cols-4 gap-3"><KpiTile icon={Eye} label="Page Views" value={Number(a.page_views||0).toLocaleString()} accent={accent}/><KpiTile icon={Users} label="Estimated unique visitors" value={Number(a.unique_visitors||0).toLocaleString()} hint={`${Number(a.returning_visitors||0).toLocaleString()} returning`} accent={accent}/><KpiTile icon={TrendingUp} label="Tracked Actions" value={Number(e.tracked_actions||0).toLocaleString()} accent={accent}/><KpiTile icon={Target} label="Match Detail Views" value={Number(e.match_detail_views||0).toLocaleString()} accent={accent}/></div></section>
      {snap.audience_report?.page_types&&<section className="rounded-2xl border border-border bg-card p-5"><h2 className="font-heading text-xl">Overall page-view breakdown</h2><p className="mt-2 text-xs text-muted-foreground">Competition page, all linked tournaments and their match pages. These page-view counts add up to the overall total. Unique visitors are deduplicated across them.</p><div className="mt-4 grid gap-3 sm:grid-cols-3">{snap.audience_report.page_types.map(x=><KpiTile key={x.page_kind} label={x.page_kind==='competition'?'Competition page':x.page_kind==='match'?'Match pages':'Tournament pages'} value={Number(x.views).toLocaleString()} accent={accent}/>)}</div></section>}
      <section><h2 className="mb-3 font-heading text-xl">Sponsor Performance</h2><div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3"><KpiTile icon={Eye} label={snap.measurement_version===3?"Viewable ad impressions":"Recorded impressions"} value={Number(sp.impressions||0).toLocaleString()} accent={accent}/><KpiTile icon={MousePointerClick} label="Clicks" value={Number(sp.clicks||0).toLocaleString()} hint={sp.ctr_percent==null?"CTR unavailable":`${sp.ctr_percent}% CTR`} accent={accent}/><KpiTile icon={TrendingUp} label="Engagements" value={Number(sp.engagements||0).toLocaleString()} accent={accent}/><KpiTile icon={Users} label="Leads" value={sp.leads==null?"Unavailable":Number(sp.leads).toLocaleString()} accent={accent}/><KpiTile icon={Target} label="Check-ins" value={sp.checkins==null?"Unavailable":Number(sp.checkins).toLocaleString()} accent={accent}/><KpiTile icon={Banknote} label="Declared Value" value={sp.declared_campaign_value==null?"Unavailable":formatCurrency(sp.declared_campaign_value)} hint="Organizer-entered campaign value" accent={accent}/></div></section>
      {(sp.placements||[]).length>0&&<section className="rounded-2xl border border-border bg-card p-6"><h2 className="font-heading text-xl mb-4">Placement Performance</h2><div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{sp.placements.map((x,i)=><div key={i} className="rounded-xl border border-border bg-background/50 p-4"><p className="text-xs uppercase tracking-widest text-muted-foreground">{String(x.placement||'general').replaceAll('_',' ')}</p><p className="mt-2 font-heading text-2xl" style={{color:accent}}>{Number(x.impressions||0).toLocaleString()}</p><p className="text-xs text-muted-foreground">impressions · {Number(x.clicks||0)} clicks</p></div>)}</div></section>}
      <section className="rounded-2xl border border-border bg-card p-5 text-xs text-muted-foreground leading-relaxed"><strong className="text-foreground">Data note:</strong> {snap.measurement_version===3?'Audience uses the combined competition report. Ad delivery uses qualified advertising events, matching campaign reporting for this date range. Ad impressions and sessions are separate from page views and audience sessions. Separately recorded sponsor figures are excluded from ad totals.':'This archived snapshot uses the earlier reporting method. Its original figures have been preserved.'} Snapshots keep their original publication figures and do not refresh automatically.</section>
    </main>
  </div>;
}

function LegacySponsorReport() {
  const params = new URLSearchParams(window.location.search);
  const sponsorId = params.get('id');
  const sponsorName = params.get('name'); // fallback name match

  // Public sponsor links read through a safe function (by sponsor id only): sponsor records and
  // metrics are no longer readable directly by visitors.
  const { data: legacy, isLoading } = useQuery({
    queryKey: ['sponsor-report-legacy', sponsorId],
    enabled: !!sponsorId,
    queryFn: async () => { const { data, error } = await supabase.rpc('get_public_legacy_sponsor_report', { p_sponsor_id: sponsorId }); if (error) throw error; return data; },
  });
  const allMetrics = legacy?.metrics || [];
  const competitions = legacy?.competitions || [];
  const sponsor = legacy?.sponsor || null;

  const metrics = allMetrics;

  const totals = useMemo(() => metrics.reduce((acc, m) => ({
    impressions: acc.impressions + safeNumber(m.impressions),
    clicks: acc.clicks + safeNumber(m.clicks),
    checkins: acc.checkins + safeNumber(m.checkins),
    leads: acc.leads + safeNumber(m.lead_captures || m.leads),
    value: acc.value + safeNumber(m.campaign_value || m.value),
  }), { impressions: 0, clicks: 0, checkins: 0, leads: 0, value: 0 }), [metrics]);

  const ctr = totals.impressions ? ((totals.clicks / totals.impressions) * 100).toFixed(2) : '0.00';
  const trendData = useMemo(() => buildDailyMetrics(metrics), [metrics]);

  const placementBreakdown = useMemo(() => {
    const map = {};
    metrics.forEach(m => {
      const p = m.placement || 'general';
      map[p] = (map[p] || 0) + safeNumber(m.impressions);
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [metrics]);

  const linkedCompetitions = competitions;

  const accentColor = sponsor?.accent_color || '#BFFE00';
  const displayName = sponsor?.name || sponsor?.sponsor_name || sponsorName || 'Sponsor';
  const generatedDate = new Date().toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' });

  if (!sponsorId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center p-8">
          <ShieldCheck className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
          <h1 className="font-heading text-3xl mb-2">Invalid Report Link</h1>
          <p className="text-muted-foreground">This sponsor report link is missing required parameters. Please contact your organizer for a valid link.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header band */}
      <div className="border-b border-border/60" style={{ background: `linear-gradient(135deg, #0D1117 0%, #161B22 100%)` }}>
        <div className="mx-auto max-w-5xl px-4 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            {sponsor?.logo_url && (
              <img src={sponsor.logo_url} alt={displayName} className="h-16 w-16 rounded-2xl object-cover border border-border/60" />
            )}
            <div className="flex-1">
              <p className="text-xs font-bold uppercase tracking-widest mb-1" style={{ color: accentColor }}>Sponsor Performance Report</p>
              <h1 className="font-heading text-4xl sm:text-5xl leading-none">{displayName.toUpperCase()}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {sponsor?.tier && (
                  <Badge className="text-xs" style={{ background: `${accentColor}20`, color: accentColor, border: `1px solid ${accentColor}40` }}>
                    {tierLabel(sponsor.tier)}
                  </Badge>
                )}
                <span className="text-xs text-muted-foreground">Generated: {generatedDate}</span>
                <span className="text-xs text-muted-foreground">· Powered by SKÔR Africa</span>
              </div>
            </div>
            <button
              onClick={() => window.print()}
              className="shrink-0 rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-secondary transition-colors"
            >
              🖨 Print / Save PDF
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-4 py-8 space-y-8">
        {isLoading ? (
          <div className="py-20 text-center text-muted-foreground">Loading sponsor data...</div>
        ) : (
          <>
            {/* KPI Grid */}
            <div>
              <h2 className="font-heading text-xl mb-4 text-muted-foreground uppercase tracking-widest">Campaign Metrics</h2>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                <KpiTile icon={Eye} label="Impressions" value={totals.impressions.toLocaleString()} hint="Total sponsor views" accent={accentColor} />
                <KpiTile icon={MousePointerClick} label="Clicks" value={totals.clicks.toLocaleString()} hint={`${ctr}% CTR`} accent={accentColor} />
                <KpiTile icon={Users} label="Leads" value={totals.leads.toLocaleString()} hint="Fan interest captured" accent={accentColor} />
                <KpiTile icon={Target} label="Check-ins" value={totals.checkins.toLocaleString()} hint="On-ground activations" accent={accentColor} />
                <KpiTile icon={Banknote} label="Media Value" value={formatCurrency(totals.value)} hint="Estimated ROI" accent={accentColor} />
              </div>
            </div>

            {/* 30-day trend */}
            {trendData.length > 0 && (
              <div className="rounded-2xl border border-border/60 bg-card/80 p-6">
                <h2 className="font-heading text-xl mb-4">30-Day Performance Trend</h2>
                <SponsorTrendChart data={trendData} />
              </div>
            )}

            {/* Placements */}
            {placementBreakdown.length > 0 && (
              <div className="rounded-2xl border border-border/60 bg-card/80 p-6">
                <h2 className="font-heading text-xl mb-4">Placement Breakdown</h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {placementBreakdown.map(([placement, impressions]) => (
                    <div key={placement} className="rounded-xl border border-border/50 bg-background/60 p-4">
                      <p className="text-xs uppercase tracking-widest text-muted-foreground">{placement.replace(/_/g, ' ')}</p>
                      <p className="font-heading text-2xl mt-1" style={{ color: accentColor }}>{impressions.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">impressions</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Competitions */}
            {linkedCompetitions.length > 0 && (
              <div className="rounded-2xl border border-border/60 bg-card/80 p-6">
                <h2 className="font-heading text-xl mb-4">Competitions Sponsored</h2>
                <div className="flex flex-wrap gap-3">
                  {linkedCompetitions.map(c => (
                    <div key={c.id} className="flex items-center gap-3 rounded-xl border border-border/50 bg-background/60 p-3">
                      {c.logo_url && <img src={c.logo_url} alt={c.name} className="h-8 w-8 rounded-lg object-cover" />}
                      <div>
                        <p className="text-sm font-semibold">{c.name}</p>
                        <p className="text-xs text-muted-foreground capitalize">{c.sport}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Empty state */}
            {metrics.length === 0 && !isLoading && (
              <div className="rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground">
                <TrendingUp className="mx-auto mb-3 h-8 w-8" />
                <p className="font-semibold">No metrics recorded yet</p>
                <p className="text-sm mt-1">As impressions and engagement data are recorded, they will appear here.</p>
              </div>
            )}

            {/* Footer */}
            <div className="border-t border-border/40 pt-6 text-center text-xs text-muted-foreground">
              <p>This report is generated and shared by the tournament organizer via SKÔR Africa.</p>
              <p className="mt-1">skor.africa · Commercial Reporting Platform</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}