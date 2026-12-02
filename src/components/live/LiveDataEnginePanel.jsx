import React from 'react';
import { Activity, Flame, Medal, Radio, Sparkles } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { summarizeLiveImpact } from '@/lib/unifiedLiveEngine';

export default function LiveDataEnginePanel({ state }) {
  const rows = summarizeLiveImpact(state);
  return (
    <Card className="border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card">
      <CardContent className="p-5">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div>
            <Badge className="bg-primary text-primary-foreground mb-2">Unified Live Engine</Badge>
            <h3 className="font-heading text-2xl">One action updates the football ecosystem</h3>
            <p className="text-sm text-muted-foreground">Goals, cards and match events feed rankings, Hall of Fame, fan pulse, sponsor value and media moments.</p>
          </div>
          <Activity className="w-9 h-9 text-primary" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {rows.map((row, index) => {
            const icons = [Radio, Flame, Sparkles, Medal];
            const Icon = icons[index] || Activity;
            return <div key={row.label} className="rounded-2xl bg-background/70 p-4 border border-border/60"><Icon className="w-5 h-5 text-primary mb-2" /><p className="font-heading text-3xl">{row.value}</p><p className="text-xs uppercase tracking-widest text-muted-foreground">{row.label}</p><p className="text-[11px] text-muted-foreground mt-1">{row.hint}</p></div>;
          })}
        </div>
      </CardContent>
    </Card>
  );
}
