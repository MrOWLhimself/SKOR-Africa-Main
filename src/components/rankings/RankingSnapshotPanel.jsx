import React from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Download, Share2, Sparkles } from 'lucide-react';

export default function RankingSnapshotPanel({ teamChampion, topScorer, mvp, onExport }) {
  return (
    <div className="rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-5">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <Badge className="mb-2 bg-primary text-primary-foreground">Ranking Snapshot</Badge>
          <h3 className="font-heading text-2xl">Skor Power Board</h3>
          <p className="mt-1 text-sm text-muted-foreground">Auto summary for organizers, media teams, sponsors and fans.</p>
        </div>
        <Sparkles className="h-5 w-5 text-primary" />
      </div>
      <div className="space-y-3">
        <div className="rounded-2xl bg-background/70 p-4">
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Leading Team</p>
          <p className="mt-1 font-heading text-xl">{teamChampion?.team_name || 'No leader yet'}</p>
        </div>
        <div className="rounded-2xl bg-background/70 p-4">
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Top Scorer</p>
          <p className="mt-1 font-heading text-xl">{topScorer?.full_name || topScorer?.name || 'No scorer yet'}</p>
          <p className="text-xs text-muted-foreground">{topScorer ? `${topScorer.goals || 0} goals` : 'Waiting for match events'}</p>
        </div>
        <div className="rounded-2xl bg-background/70 p-4">
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">MVP Watch</p>
          <p className="mt-1 font-heading text-xl">{mvp?.full_name || mvp?.name || 'No MVP yet'}</p>
          <p className="text-xs text-muted-foreground">{mvp ? `${mvp.mvp_awards || 0} MVP awards` : 'Awards will appear after match reports'}</p>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button onClick={onExport} className="gap-2"><Download className="h-4 w-4" /> CSV</Button>
        <Button variant="outline" className="gap-2" onClick={() => navigator.share?.({ title: 'Skor Rankings', text: 'Check the latest Skor Africa rankings.' })}><Share2 className="h-4 w-4" /> Share</Button>
      </div>
    </div>
  );
}
