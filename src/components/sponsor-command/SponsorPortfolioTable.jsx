import React, { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { ExternalLink, Link2, Mail, Check } from 'lucide-react';
import { formatCurrency, tierLabel, estimateSponsorValue } from './sponsorUtils';
import { skor } from '@/api/skorClient';

async function sendSponsorEmail(sponsor, value, ctr) {
  const reportUrl = `${window.location.origin}/sponsor-report?id=${sponsor.id}`;
  const email = sponsor.contact_email || sponsor.email;
  if (!email) { alert('No contact email set for this sponsor.'); return; }
  const result = await skor.integrations.Core.SendEmail({
    to: email,
    subject: `Your Sponsorship Report — ${sponsor.name}`,
    body: `Hi ${sponsor.name} team,\n\nPlease find your latest sponsorship performance report below:\n\n📊 Impressions: ${(sponsor.impressions || 0).toLocaleString()}\n🖱 Clicks: ${(sponsor.clicks || 0).toLocaleString()} (${ctr}% CTR)\n👥 Leads: ${(sponsor.leads || 0).toLocaleString()}\n💰 Media Value: ${value}\n\nView your full interactive dashboard here:\n${reportUrl}\n\nPowered by SKÔR Africa — skor.africa`
  });
  if (!result?.success) throw new Error(result?.error || 'Email delivery failed');
  alert('Report emailed to ' + email);
}

function SponsorActions({ sponsor, value, ctr }) {
  const [copied, setCopied] = useState(false);
  const [emailing, setEmailing] = useState(false);

  const handleCopyLink = () => {
    const url = `${window.location.origin}/sponsor-report?id=${sponsor.id}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleEmail = async () => {
    setEmailing(true);
    await sendSponsorEmail(sponsor, value, ctr).catch(e => alert(e.message));
    setEmailing(false);
  };

  return (
    <div className="flex items-center justify-end gap-1.5">
      <Button size="sm" variant="ghost" onClick={handleCopyLink} title="Copy shareable report link">
        {copied ? <Check className="h-3.5 w-3.5 text-green-400" /> : <Link2 className="h-3.5 w-3.5" />}
      </Button>
      <Button size="sm" variant="ghost" onClick={handleEmail} disabled={emailing} title="Email report to sponsor">
        <Mail className="h-3.5 w-3.5" />
      </Button>
      {sponsor.website_url && (
        <Button asChild size="sm" variant="outline">
          <a href={sponsor.website_url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-3.5 w-3.5" /></a>
        </Button>
      )}
    </div>
  );
}

export default function SponsorPortfolioTable({ sponsors = [] }) {
  if (!sponsors.length) {
    return <div className="p-8 text-center text-sm text-muted-foreground">No sponsor records yet. Add sponsors from competition/tournament settings.</div>;
  }

  const maxImpressions = Math.max(...sponsors.map(s => s.impressions || 0), 1);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[880px] text-sm">
        <thead>
          <tr className="border-b border-border/70 text-left text-xs uppercase tracking-[0.15em] text-muted-foreground">
            <th className="px-4 py-3">Sponsor</th>
            <th className="px-4 py-3">Tier</th>
            <th className="px-4 py-3">Visibility</th>
            <th className="px-4 py-3 text-center">Clicks</th>
            <th className="px-4 py-3 text-center">Leads</th>
            <th className="px-4 py-3 text-center">CTR</th>
            <th className="px-4 py-3 text-right">Value</th>
            <th className="px-4 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {sponsors.map((s) => {
            const ctr = s.impressions ? ((s.clicks / s.impressions) * 100).toFixed(2) : '0.00';
            const value = s.value || estimateSponsorValue(s);
            return (
              <tr key={s.id || s.name} className="border-b border-border/40 hover:bg-muted/40">
                <td className="px-4 py-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl border border-border bg-background">
                      {s.logo_url ? <img src={s.logo_url} alt={s.name} className="h-full w-full object-contain p-1" /> : <span className="text-xs font-black">{s.name?.slice(0, 2).toUpperCase()}</span>}
                    </div>
                    <div>
                      <p className="font-semibold">{s.name}</p>
                      <p className="text-xs text-muted-foreground">{s.active ? 'Active campaign' : 'Inactive'}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-4"><Badge variant="outline">{tierLabel(s.tier)}</Badge></td>
                <td className="px-4 py-4">
                  <div className="flex items-center justify-between gap-3">
                    <Progress value={Math.min(100, ((s.impressions || 0) / maxImpressions) * 100)} className="h-2" />
                    <span className="w-20 text-right text-xs font-bold">{(s.impressions || 0).toLocaleString()}</span>
                  </div>
                </td>
                <td className="px-4 py-4 text-center">{(s.clicks || 0).toLocaleString()}</td>
                <td className="px-4 py-4 text-center">{(s.leads || 0).toLocaleString()}</td>
                <td className="px-4 py-4 text-center">{ctr}%</td>
                <td className="px-4 py-4 text-right font-bold">{formatCurrency(value)}</td>
                <td className="px-4 py-4 text-right">
                  <SponsorActions sponsor={s} value={value} ctr={ctr} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
