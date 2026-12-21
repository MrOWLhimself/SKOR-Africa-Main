import React from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import AdminCommercialAdsConsole from "@/components/admin/AdminCommercialAdsConsole";
import AdminSponsorDashboard from "@/components/admin/AdminSponsorDashboard";

const LINKS = [
  { title: "Sponsor portal", text: "Sponsors sign in with their contact email to see their own delivery report.", href: "/sponsor-portal", external: true },
  { title: "SKOR News ads", text: "AdSense units per slot, ads.txt, the delivery report and CSV export.", href: "/admin/ads" },
];

export default function AdminSponsorsPanel() {
  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-2">
        {LINKS.map((l) => {
          const body = (
            <div className="group flex h-full items-start justify-between gap-3 rounded-2xl border border-border/60 bg-card p-4 transition-colors hover:border-primary/40">
              <div><p className="text-sm font-bold">{l.title}</p><p className="mt-1 text-xs text-muted-foreground">{l.text}</p></div>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" />
            </div>
          );
          return l.external
            ? <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">{body}</a>
            : <Link key={l.href} to={l.href}>{body}</Link>;
        })}
      </div>
      <AdminCommercialAdsConsole />
      <AdminSponsorDashboard />
    </div>
  );
}
