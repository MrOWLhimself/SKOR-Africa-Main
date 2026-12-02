import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { CheckCircle2, Flag, Radio, Trophy, Users } from 'lucide-react';

const slots = [
  { title: 'Homepage hero placement', desc: 'Sponsor logo appears on public competition and match centre hero blocks.', icon: Flag },
  { title: 'Live match branding', desc: 'Sponsor shown around live score, goal alerts, MVP and match report.', icon: Radio },
  { title: 'Fan data capture', desc: 'Check-ins, QR scans and giveaway forms count as leads for ROI reporting.', icon: Users },
  { title: 'Award ownership', desc: 'Brand owns awards like Player of the Match, Golden Boot or Clean Sheet.', icon: Trophy },
];

export default function SponsorActivationPlanner() {
  return (
    <Card className="border-primary/20 bg-primary/5">
      <CardContent className="p-5">
        <Badge className="mb-4 bg-primary text-primary-foreground">Activation Room</Badge>
        <h3 className="font-heading text-2xl">Sponsor Value Map</h3>
        <p className="mt-1 text-sm text-muted-foreground">Use this as the commercial promise for every brand sponsoring a tournament.</p>
        <div className="mt-5 space-y-3">
          {slots.map((slot) => {
            const Icon = slot.icon;
            return (
              <div key={slot.title} className="flex gap-3 rounded-2xl bg-background/70 p-4">
                <Icon className="mt-0.5 h-5 w-5 text-primary" />
                <div>
                  <div className="flex items-center gap-2"><p className="font-semibold">{slot.title}</p><CheckCircle2 className="h-4 w-4 text-emerald-500" /></div>
                  <p className="text-xs text-muted-foreground">{slot.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
