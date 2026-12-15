import React, { useState } from "react";
import { useAuth } from "@/lib/AuthContext";
import { Navigate } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import AdminCommandCenter from "@/components/admin/AdminCommandCenter";
import AdminTournaments from "@/components/admin/AdminTournaments";
import AdminUsers from "@/components/admin/AdminUsers";
import AdminTeams from "@/components/admin/AdminTeams";
import AdminMatches from "@/components/admin/AdminMatches";
import AdminPayments from "@/components/admin/AdminPayments";
import AdminPlayers from "@/components/admin/AdminPlayers";
import AdminSEO from "@/components/admin/AdminSEO";
import AdminBlog from "@/components/admin/AdminBlog";
import AdminNewsletter from "@/components/admin/AdminNewsletter";
import AdminPaystack from "@/components/admin/AdminPaystack";
import AdminOrganizerCommissions from "@/components/admin/AdminOrganizerCommissions";
import AdminSubscriptions from "@/components/admin/AdminSubscriptions";
import AdminAnalytics from "@/components/admin/AdminAnalytics";
import AdminMonetization from "@/components/admin/AdminMonetization";
import AdminAIReports from "@/components/admin/AdminAIReports";
import AdminSponsorDashboard from "@/components/admin/AdminSponsorDashboard";
import AdminCommercialAdsConsole from "@/components/admin/AdminCommercialAdsConsole";
import AdminSquadHealth from "@/components/admin/AdminSquadHealth";
import AdminVerification from "@/components/admin/AdminVerification";
import AdminNewsroom from "@/components/admin/AdminNewsroom";
import AdminRankingsHall from "@/components/admin/AdminRankingsHall";
import AdminCompetitions from "@/components/admin/AdminCompetitions";
import AdminClubSync from "@/components/admin/AdminClubSync";
import AdminSubdomains from "@/pages/AdminSubdomains";
import AdminPlatformSystemsV40 from "@/components/admin/AdminPlatformSystemsV40";
import { Shield, Activity, Radio, Trophy, Users, WalletCards, Newspaper, Settings2, BarChart3 } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { isSuperAdmin } from "@/lib/permissionEngine";

export default function Admin() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [eventSubTab, setEventSubTab] = useState("tournament");
  const activeAdminTab = searchParams.get("tab") || "command";
  const setAdminTab = (value) => {
    const next = new URLSearchParams(searchParams);
    if (value === "command") next.delete("tab"); else next.set("tab", value);
    setSearchParams(next, { replace: true });
  };

  // Proper role-based guard — not hardcoded to one email
  if (user && !isSuperAdmin(user)) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_12%_0%,rgba(191,254,0,.08),transparent_25%),radial-gradient(circle_at_90%_10%,rgba(59,130,246,.08),transparent_22%)]">
    <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 py-7">
      <div className="mb-6 overflow-hidden rounded-3xl border border-primary/20 bg-[#090d0a] p-6 sm:p-8 relative">
        <div className="absolute right-8 top-7 hidden lg:flex gap-2"><span className="inline-flex items-center gap-2 rounded-full border border-green-400/20 bg-green-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-green-300"><span className="h-1.5 w-1.5 rounded-full bg-green-300 animate-pulse"/> Platform live</span><span className="rounded-full border border-white/10 px-3 py-1 text-[10px] uppercase tracking-widest text-white/45">Master access</span></div>
        <div className="relative flex items-start gap-4"><div className="p-3 rounded-2xl bg-primary text-black"><Shield className="w-6 h-6" /></div><div><p className="text-[10px] font-black uppercase tracking-[.24em] text-primary">SKOR control room</p><h1 className="mt-1 font-heading text-4xl sm:text-6xl leading-none">MASTER ADMIN</h1><p className="mt-2 text-sm text-muted-foreground max-w-2xl">Operate competitions, users, money, media, clubs and platform systems from one sports command centre.</p></div></div>
        <div className="relative mt-6 grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-9">{[["Command","command",Radio],["Analytics","analytics",BarChart3],["Events","events",Trophy],["Teams","teams",Users],["Players","players",Users],["Payments","payments",WalletCards],["Newsroom","newsroom",Newspaper],["Systems","systems",Settings2],["Health","squadHealth",Activity]].map(([label,value,Icon])=><button key={value} onClick={()=>setAdminTab(value)} className={`rounded-xl border px-3 py-3 text-left transition ${activeAdminTab===value?'border-primary bg-primary text-black':'border-white/10 bg-white/[.03] text-white/65 hover:border-primary/30'}`}><Icon className="h-4 w-4"/><p className="mt-2 text-xs font-black">{label}</p></button>)}</div>
      </div>

      <Tabs value={activeAdminTab} onValueChange={setAdminTab}>
        <div className="mb-6 overflow-x-auto rounded-2xl border border-border/60 bg-card/70 p-2"><TabsList className="bg-transparent flex-nowrap h-auto gap-1 w-max min-w-full justify-start">
          <TabsTrigger value="command" className="text-primary font-bold">🎯 Command Centre</TabsTrigger>
          <TabsTrigger value="systems" className="text-primary font-bold">Platform Systems</TabsTrigger>
          <TabsTrigger value="analytics" className="text-primary font-bold">📊 Analytics</TabsTrigger>
          <TabsTrigger value="events">Events</TabsTrigger>
          <TabsTrigger value="teams">Teams</TabsTrigger>
          <TabsTrigger value="players">Players</TabsTrigger>
          <TabsTrigger value="matches">Matches</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="sponsors">Sponsors</TabsTrigger>
          <TabsTrigger value="verification">Verification</TabsTrigger>
          <TabsTrigger value="newsroom">Newsroom</TabsTrigger>
          <TabsTrigger value="rankingsHall">Rankings / HOF</TabsTrigger>
          <TabsTrigger value="aiReports" className="text-primary font-bold">AI Reports</TabsTrigger>
          <TabsTrigger value="monetization" className="text-yellow-400 font-bold">💰 Monetization</TabsTrigger>
          <TabsTrigger value="clubSync" className="text-blue-400 font-bold">🔄 Club Sync</TabsTrigger>
          <TabsTrigger value="subdomains">Subdomains</TabsTrigger>
          <TabsTrigger value="seo">SEO</TabsTrigger>
          <TabsTrigger value="blog">Blog</TabsTrigger>
          <TabsTrigger value="newsletter" className="text-blue-400 font-bold">📧 Newsletter</TabsTrigger>
          <TabsTrigger value="paystack">Paystack</TabsTrigger>
          <TabsTrigger value="commissions">Commissions</TabsTrigger>
          <TabsTrigger value="subscriptions">Subscriptions</TabsTrigger>
          <TabsTrigger value="squadHealth">Squad System</TabsTrigger>
        </TabsList></div>
        <div className="mb-5 flex flex-wrap gap-2 rounded-2xl border border-border/50 bg-card/40 p-3">
          {[['Competition Registry','/admin/competition-registry'],['Competition Sync','/admin/competition-sync'],['Social Metadata','/admin/social-metadata'],['Sport Engines','/admin/sport-engines'],['Club OS','/club-os'],['Player Claims','/admin/player-claims'],['Partner Growth','/partner-growth'],['Production & Security','/production-security'],['Data Consistency','/admin/data-consistency'],['Integrity & Operations','/admin/integrity-operations'],['System Health','/admin/system-health'],['Club Commercial','/admin/club-commercial'],['Match Desk','/admin/match-desk'],['Match Desk Analysts','/admin/match-analysts'],['Referee Associations','/admin/associations'],['Competition Leads','/admin/competition-leads']].map(([label,path]) => (
            <Link key={path} to={path} className="inline-flex items-center gap-2 rounded-lg border border-primary/25 px-3 py-2 text-xs font-bold text-primary transition-colors hover:bg-primary/10">{label} →</Link>
          ))}
        </div>

        {/* ── Centralised Command Centre ── */}
        <TabsContent value="command"><AdminCommandCenter /></TabsContent>

        <TabsContent value="systems"><AdminPlatformSystemsV40 /></TabsContent>

        {/* ── Analytics ── */}
        <TabsContent value="analytics"><AdminAnalytics /></TabsContent>

        {/* ── Events (Tournaments + Competitions) ── */}
        <TabsContent value="events">
          <div className="space-y-4">
            <div className="flex gap-2 border-b border-border">
              {[["tournament", "Tournaments"], ["competition", "Competitions"]].map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => setEventSubTab(val)}
                  className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 ${
                    eventSubTab === val ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {eventSubTab === "tournament" && <AdminTournaments />}
            {eventSubTab === "competition" && <AdminCompetitions />}
          </div>
        </TabsContent>

        <TabsContent value="teams"><AdminTeams /></TabsContent>
        <TabsContent value="players"><AdminPlayers /></TabsContent>
        <TabsContent value="matches"><AdminMatches /></TabsContent>
        <TabsContent value="payments"><AdminPayments /></TabsContent>
        <TabsContent value="users"><AdminUsers /></TabsContent>
        <TabsContent value="sponsors">
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 flex items-center justify-between">
              <div>
                <p className="font-bold text-sm">Sponsor Login Portal</p>
                <p className="text-xs text-muted-foreground mt-0.5">Sponsors access their branded dashboard at <code className="text-primary">/sponsor-portal</code> using their contact email</p>
              </div>
              <a href="/sponsor-portal" target="_blank" rel="noopener noreferrer"
                className="shrink-0 text-xs font-bold text-primary border border-primary/40 rounded-lg px-3 py-1.5 hover:bg-primary/10 transition-colors">
                Open Portal →
              </a>
            </div>
            <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 flex items-center justify-between">
              <div>
                <p className="font-bold text-sm">SKOR News ads</p>
                <p className="text-xs text-muted-foreground mt-0.5">AdSense units per slot, ads.txt, the delivery report and CSV export</p>
              </div>
              <Link to="/admin/ads" className="shrink-0 text-xs font-bold text-primary border border-primary/40 rounded-lg px-3 py-1.5 hover:bg-primary/10 transition-colors">Open ads manager →</Link>
            </div>
            <AdminCommercialAdsConsole />
            <AdminSponsorDashboard />
          </div>
        </TabsContent>
        <TabsContent value="verification"><AdminVerification /></TabsContent>
        <TabsContent value="newsroom"><AdminNewsroom /></TabsContent>
        <TabsContent value="rankingsHall"><AdminRankingsHall /></TabsContent>
        <TabsContent value="aiReports"><AdminAIReports /></TabsContent>
        <TabsContent value="monetization"><AdminMonetization /></TabsContent>
        <TabsContent value="clubSync"><AdminClubSync /></TabsContent>
        <TabsContent value="subdomains"><AdminSubdomains /></TabsContent>
        <TabsContent value="seo"><AdminSEO /></TabsContent>
        <TabsContent value="blog"><AdminBlog /></TabsContent>
        <TabsContent value="newsletter"><AdminNewsletter /></TabsContent>
        <TabsContent value="paystack"><AdminPaystack /></TabsContent>
        <TabsContent value="commissions"><AdminOrganizerCommissions /></TabsContent>
        <TabsContent value="subscriptions"><AdminSubscriptions /></TabsContent>
        <TabsContent value="squadHealth"><AdminSquadHealth /></TabsContent>
      </Tabs>
    </div>
    </div>
  );
}
