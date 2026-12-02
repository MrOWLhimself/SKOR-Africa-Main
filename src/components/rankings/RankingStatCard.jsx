import React from 'react';
import { Card, CardContent } from '@/components/ui/card';

export default function RankingStatCard({ icon: Icon, label, value, hint }) {
  return (
    <Card className="border-border/70 bg-card/80">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{label}</p>
            <p className="mt-2 text-3xl font-heading">{value}</p>
            {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
          </div>
          {Icon && <div className="rounded-2xl bg-primary/10 p-3 text-primary"><Icon className="h-5 w-5" /></div>}
        </div>
      </CardContent>
    </Card>
  );
}
