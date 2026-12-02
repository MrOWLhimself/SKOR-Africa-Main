import React, { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChevronLeft } from "lucide-react";
import EarningsDashboard from "@/components/earnings/EarningsDashboard";
import LiveAnalyticsDashboard from "@/components/analytics/LiveAnalyticsDashboard";
import GateCheckInScreen from "@/components/gate/GateCheckInScreen";
import FanFeedRealtime from "@/components/fan/FanFeedRealtime";
import RegistrationTokens from "@/components/team/RegistrationTokens";
import DepositPaymentFlow from "@/components/team/DepositPaymentFlow";
import IDCardGenerator from "@/components/graphics/IDCardGenerator";
import AthleticsCertificate from "@/components/graphics/AthleticsCertificate";
import ChampionCelebration from "@/components/graphics/ChampionCelebration";
import SeededGroupDraw from "@/components/group/SeededGroupDraw";
import TiebreakerConfig from "@/components/group/TiebreakerConfig";

export default function AdvancedFeaturesDemo() {
  const [selectedTab, setSelectedTab] = useState("earnings");

  // Demo data
  const demoTournament = {
    id: "demo-001",
    name: "Lagos Premier Cup 2025",
    registration_fee: 100000,
    minimum_deposit_percent: 50,
  };

  const demoTeam = {
    id: "team-001",
    name: "Arsenal FC Lagos",
    amount_paid: 30000,
  };

  const demoPlayer = {
    id: "player-001",
    full_name: "Chukwu Emmanuel",
    position: "Forward",
    jersey_number: 9,
    profile_photo: "https://via.placeholder.com/400x400?text=Player+Photo",
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <button onClick={() => window.history.back()} className="flex items-center gap-2 text-muted-foreground hover:text-foreground mb-6">
        <ChevronLeft className="w-5 h-5" />
        Back
      </button>

      <h1 className="font-heading text-4xl mb-2">ADVANCED FEATURES SHOWCASE</h1>
      <p className="text-muted-foreground mb-8">Interactive demo of all 8 new systems</p>

      <Tabs value={selectedTab} onValueChange={setSelectedTab} className="w-full">
        <TabsList className="grid grid-cols-4 md:grid-cols-8 gap-2 mb-8">
          <TabsTrigger value="earnings">Earnings</TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
          <TabsTrigger value="gate">Gate Check-In</TabsTrigger>
          <TabsTrigger value="fan">Fan Feed</TabsTrigger>
          <TabsTrigger value="tokens">Reg Tokens</TabsTrigger>
          <TabsTrigger value="payment">Deposits</TabsTrigger>
          <TabsTrigger value="graphics">Graphics</TabsTrigger>
          <TabsTrigger value="group">Group Stage</TabsTrigger>
        </TabsList>

        <TabsContent value="earnings" className="mt-6">
          <div className="bg-card border border-border/50 p-6 rounded-xl">
            <h2 className="font-heading text-2xl mb-4">1. PAYSTACK ADVANCED — Earnings Dashboard</h2>
            <p className="text-sm text-muted-foreground mb-6">Link bank account, track revenue splits (8% platform / 92% organizer), manage payouts</p>
            <EarningsDashboard />
          </div>
        </TabsContent>

        <TabsContent value="analytics" className="mt-6">
          <div className="bg-card border border-border/50 p-6 rounded-xl">
            <h2 className="font-heading text-2xl mb-4">2. LIVE ANALYTICS — Real-Time Dashboard</h2>
            <p className="text-sm text-muted-foreground mb-6">Views over time, traffic sources, device breakdown, peak hours, live DB queries</p>
            <LiveAnalyticsDashboard tournamentId={demoTournament.id} />
          </div>
        </TabsContent>

        <TabsContent value="gate" className="mt-6">
          <div className="bg-card border border-border/50 p-6 rounded-xl">
            <h2 className="font-heading text-2xl mb-4">3. MATCH DAY VERIFICATION — Gate Check-In Screen</h2>
            <p className="text-sm text-muted-foreground mb-6">QR scanner, photo verification, running count display, lineup lock button</p>
            <GateCheckInScreen matchId="match-001" tournamentId={demoTournament.id} teamId={demoTeam.id} />
          </div>
        </TabsContent>

        <TabsContent value="fan" className="mt-6">
          <div className="bg-card border border-border/50 p-6 rounded-xl">
            <h2 className="font-heading text-2xl mb-4">4. FAN ENGAGEMENT — Real-Time Feed</h2>
            <p className="text-sm text-muted-foreground mb-6">Photo/video uploads, real-time Websocket feed, likes, pinned posts, moderation</p>
            <FanFeedRealtime tournamentId={demoTournament.id} matchId="match-001" />
          </div>
        </TabsContent>

        <TabsContent value="tokens" className="mt-6">
          <div className="bg-card border border-border/50 p-6 rounded-xl">
            <h2 className="font-heading text-2xl mb-4">5. TEAM REGISTRATION — Token Generation</h2>
            <p className="text-sm text-muted-foreground mb-6">3 link types: organizer, captain, player — with unique tokens and expiry dates</p>
            <RegistrationTokens tournamentId={demoTournament.id} teamId={demoTeam.id} />
          </div>
        </TabsContent>

        <TabsContent value="payment" className="mt-6">
          <div className="bg-card border border-border/50 p-6 rounded-xl">
            <h2 className="font-heading text-2xl mb-4">6. TEAM REGISTRATION — Deposit/Part Payment</h2>
            <p className="text-sm text-muted-foreground mb-6">Deposit progress bar, bank details display, payment reminders, installment tracking</p>
            <DepositPaymentFlow team={demoTeam} tournament={demoTournament} />
          </div>
        </TabsContent>

        <TabsContent value="graphics" className="mt-6">
          <div className="space-y-8">
            <div className="bg-card border border-border/50 p-6 rounded-xl">
              <h2 className="font-heading text-2xl mb-4">7a. ADVANCED GRAPHICS — ID Card Generator</h2>
              <p className="text-sm text-muted-foreground mb-6">5 color themes, player photo, jersey number, team branding</p>
              <IDCardGenerator player={demoPlayer} tournament={demoTournament} theme="primary" />
            </div>

            <div className="bg-card border border-border/50 p-6 rounded-xl">
              <h2 className="font-heading text-2xl mb-4">7b. ADVANCED GRAPHICS — Athletics Certificate</h2>
              <p className="text-sm text-muted-foreground mb-6">Professional certificates with achievement details, organizer signature line</p>
              <AthleticsCertificate
                athlete={{ name: "Chukwu Emmanuel" }}
                achievement="100m Sprint (10.23s)"
                meet={demoTournament}
              />
            </div>

            <div className="bg-card border border-border/50 p-6 rounded-xl">
              <h2 className="font-heading text-2xl mb-4">7c. ADVANCED GRAPHICS — Champion Celebration</h2>
              <p className="text-sm text-muted-foreground mb-6">Dynamic celebration graphics with confetti animation</p>
              <ChampionCelebration champion={demoPlayer} tournament={demoTournament} theme="primary" />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="group" className="mt-6">
          <div className="space-y-8">
            <div className="bg-card border border-border/50 p-6 rounded-xl">
              <h2 className="font-heading text-2xl mb-4">8a. GROUP STAGE ADVANCED — Seeded Draw</h2>
              <p className="text-sm text-muted-foreground mb-6">Pot-based assignment system for balanced group distribution</p>
              <SeededGroupDraw stageId="stage-001" tournamentId={demoTournament.id} numGroups={4} />
            </div>

            <div className="bg-card border border-border/50 p-6 rounded-xl">
              <h2 className="font-heading text-2xl mb-4">8b. GROUP STAGE ADVANCED — Tiebreaker Config</h2>
              <p className="text-sm text-muted-foreground mb-6">Customize tiebreaker rules: head-to-head, goal difference, fair play</p>
              <TiebreakerConfig groupId="group-001" onSave={(rules) => console.log("Rules saved:", rules)} />
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Summary */}
      <div className="mt-12 bg-secondary/50 p-8 rounded-xl">
        <h3 className="font-heading text-2xl mb-4">BUILD SUMMARY</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <p className="font-semibold mb-2">✅ Completed:</p>
            <ul className="space-y-1 text-muted-foreground">
              <li>• Paystack subaccount + bank connection</li>
              <li>• Earnings dashboard with revenue splits</li>
              <li>• Live analytics (real-time DB queries)</li>
              <li>• Gate check-in screen + QR scanner UI</li>
              <li>• Fan feed with photo uploads</li>
              <li>• 3-link registration token system</li>
              <li>• Deposit/part payment tracking</li>
              <li>• ID cards, certificates, graphics</li>
              <li>• Seeded group draw + tiebreaker config</li>
            </ul>
          </div>
          <div>
            <p className="font-semibold mb-2">📊 Entities Created:</p>
            <ul className="space-y-1 text-muted-foreground">
              <li>• Club (club permanent records)</li>
              <li>• OrganizerCommission (earnings)</li>
              <li>• FanPost (fan engagement)</li>
              <li>• GateCheckIn (match day)</li>
              <li>• ClubHeadToHead (club records)</li>
              <li>• RegistrationToken (3 link types)</li>
              <li>• MatchSquad (squad management)</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}