import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { skor } from '@/api/skorClient';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { BarChart3, Megaphone, ShieldCheck, Trophy } from 'lucide-react';
import { getPublicTournamentSponsors } from '@/lib/publicCommercialData';

const safe = async (promise, fallback = []) => {
  try { return await promise; } catch { return fallback; }
};

export default function CommercialSponsorRail({ tournamentId, competitionId, matchId, placement = 'match-centre', compact = false }) {
  const { data: tournamentSponsors = [] } = useQuery({
    queryKey: ['sponsor-rail-tournament', tournamentId],
    queryFn: () => tournamentId ? safe(getPublicTournamentSponsors(tournamentId), []) : [],
    enabled: !!tournamentId,
  });

  const { data: sponsorMetrics = [] } = useQuery({
    queryKey: ['sponsor-rail-metrics', tournamentId, competitionId, matchId],
    queryFn: () => safe(skor.entities.SponsorMetric.list('-created_date', 200), []),
  });

  const metrics = useMemo(() => sponsorMetrics.filter((row) => {
    if (matchId && row.match_id === matchId) return true;
    if (competitionId && row.competition_id === competitionId) return true;
    if (tournamentId && row.tournament_id === tournamentId) return true;
    return false;
  }), [sponsorMetrics, tournamentId, competitionId, matchId]);

  const sponsors = tournamentSponsors.length
    ? tournamentSponsors
    : metrics.map((m) => ({ sponsor_name: m.sponsor_name || m.brand_name, logo_url: m.logo_url, tier: m.tier || m.placement || 'partner' })).filter(s => s.sponsor_name);

  // SponsorMetric is event-based: each row = 1 interaction event (metric_type field)
  const impressions = metrics.filter(row => (row.metric_type || "impression") === "impression").length;
  const clicks = metrics.filter(row => row.metric_type === "click").length;

  return (
    <div className="rounded-3xl border border-border/60 bg-card/75 p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Megaphone className="h-5 w-5" /></div>
          <div>
            <h3 className="font-heading text-xl">Commercial Layer</h3>
            <p className="text-xs text-muted-foreground">Sponsors connected to {placement.replace('-', ' ')}</p>
          </div>
        </div>
        <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">Sponsor-ready</Badge>
      </div>

      {sponsors.length ? (
        <div className="space-y-3">
          {sponsors.slice(0, compact ? 2 : 4).map((sponsor, i) => (
            <div key={`${sponsor.id || sponsor.sponsor_name}-${i}`} className="flex items-center gap-3 rounded-2xl border border-border/50 bg-background/60 p-3">
              <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-primary/10 text-primary">
                {sponsor.logo_url ? <img src={sponsor.logo_url} alt={sponsor.sponsor_name || sponsor.name} className="h-full w-full object-cover" /> : <Trophy className="h-5 w-5" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{sponsor.sponsor_name || sponsor.name || sponsor.brand_name}</p>
                <p className="text-xs capitalize text-muted-foreground">{sponsor.tier || sponsor.category || 'official partner'}</p>
              </div>
              <ShieldCheck className="h-4 w-4 text-primary" />
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border p-5 text-sm text-muted-foreground">
          No sponsor placement has been attached here yet. Add sponsors to competitions, matches, media assets and analytics to turn sponsorship into measurable infrastructure.
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-background/70 p-3"><p className="font-heading text-2xl">{impressions.toLocaleString()}</p><p className="text-xs text-muted-foreground">Impressions</p></div>
        <div className="rounded-2xl bg-background/70 p-3"><p className="font-heading text-2xl">{clicks.toLocaleString()}</p><p className="text-xs text-muted-foreground">Engagements</p></div>
      </div>

      <Button asChild variant="outline" className="mt-4 w-full">
        <Link to="/sponsor-command"><BarChart3 className="mr-2 h-4 w-4" /> Open Sponsor Command</Link>
      </Button>
    </div>
  );
}
