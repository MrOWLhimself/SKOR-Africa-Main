import React, { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Gift, Ticket, ShoppingBag, Lock, CheckCircle, Zap, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { skor } from "@/api/skorClient";
import { useQuery } from "@tanstack/react-query";

const REWARDS = [
  {
    id: "jersey",
    icon: "👕",
    title: "SKOR Jersey",
    description: "Official SKOR Africa branded jersey — limited edition.",
    points: 500,
    category: "merchandise",
    available: true,
  },
  {
    id: "ticket_vip",
    icon: "🎟️",
    title: "Match Day VIP Pass",
    description: "VIP access ticket to a featured match day event.",
    points: 300,
    category: "tickets",
    available: true,
  },
  {
    id: "cap",
    icon: "🧢",
    title: "SKOR Cap",
    description: "Exclusive SKOR Africa snapback cap.",
    points: 200,
    category: "merchandise",
    available: true,
  },
  {
    id: "digital_badge",
    icon: "🏅",
    title: "Prophet Badge",
    description: "Exclusive digital badge displayed on your leaderboard profile.",
    points: 150,
    category: "digital",
    available: true,
  },
  {
    id: "ticket_general",
    icon: "🎫",
    title: "General Admission Ticket",
    description: "Free general admission to a partner tournament.",
    points: 100,
    category: "tickets",
    available: true,
  },
  {
    id: "scarf",
    icon: "🧣",
    title: "SKOR Scarf",
    description: "Premium SKOR Africa supporter scarf.",
    points: 250,
    category: "merchandise",
    available: false,
  },
];

const CATEGORY_LABELS = { all: "All", merchandise: "Merchandise", tickets: "Tickets", digital: "Digital" };

export default function FanRewardsSection({ userPoints = 0, userId = null, onPointsDeducted }) {
  const [filter, setFilter] = useState("all");
  const [redeeming, setRedeeming] = useState(null);

  // Load existing redemptions so "already redeemed" state persists across reloads
  const { data: existingRedemptions = [], refetch: refetchRedemptions } = useQuery({
    queryKey: ["reward-redemptions", userId],
    queryFn: async () => {
      const results = await skor.entities.RewardRedemption.filter({ user_id: userId }).catch(() => []);
      return results ?? [];
    },
    enabled: !!userId,
  });

  const redeemedIds = new Set(existingRedemptions.map(r => r.reward_id));
  const filtered = REWARDS.filter(r => filter === "all" || r.category === filter);

  async function handleRedeem(reward) {
    if (userPoints < reward.points) {
      toast.error(`You need ${reward.points - userPoints} more points to redeem this reward.`);
      return;
    }
    if (!reward.available) {
      toast.info("This reward is currently out of stock.");
      return;
    }
    if (redeemedIds.has(reward.id)) return;

    setRedeeming(reward.id);
    try {
      // Write redemption record
      await skor.entities.RewardRedemption.create({
        user_id: userId,
        reward_id: reward.id,
        reward_title: reward.title,
        points_spent: reward.points,
        status: "pending",
        redeemed_at: new Date().toISOString(),
      });

      // Deduct points from FanProfile
      const profiles = await skor.entities.FanProfile.filter({ user_id: userId });
      if (profiles?.length > 0) {
        const profile = profiles[0];
        await skor.entities.FanProfile.update(profile.id, {
          points: Math.max(0, (profile.points || 0) - reward.points),
        });
      }

      await refetchRedemptions();
      toast.success(`🎉 ${reward.title} redeemed! Our team will contact you shortly.`);
      if (onPointsDeducted) onPointsDeducted(reward.points);
    } catch (err) {
      toast.error("Redemption failed. Please try again.");
    } finally {
      setRedeeming(null);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-heading text-lg flex items-center gap-2">
          <Gift className="w-4 h-4 text-primary" /> REWARDS STORE
        </h3>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20">
          <Zap className="w-3.5 h-3.5 text-primary" />
          <span className="text-sm font-bold text-primary">{userPoints} pts</span>
        </div>
      </div>

      {/* Category filter */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
          <button key={key} onClick={() => setFilter(key)}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${filter === key ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/40"}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {filtered.map(reward => {
          const canAfford = userPoints >= reward.points;
          const isRedeemed = redeemedIds.has(reward.id);
          const isRedeeming = redeeming === reward.id;
          return (
            <Card key={reward.id} className={`border transition-all ${!reward.available ? "opacity-60" : canAfford ? "border-border hover:border-primary/30" : "border-border"}`}>
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className="text-3xl">{reward.icon}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <p className="font-semibold text-sm">{reward.title}</p>
                      {!reward.available && <Badge variant="outline" className="text-[10px] shrink-0">Out of Stock</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground mb-3">{reward.description}</p>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1">
                        <Zap className="w-3 h-3 text-primary" />
                        <span className={`text-sm font-bold ${canAfford ? "text-primary" : "text-muted-foreground"}`}>{reward.points} pts</span>
                      </div>
                      {isRedeemed ? (
                       <Badge className="bg-green-500/20 text-green-400 border-0 text-xs">
                         <CheckCircle className="w-3 h-3 mr-1" /> Redeemed
                       </Badge>
                      ) : (
                       <Button size="sm" variant={canAfford && reward.available ? "default" : "outline"}
                         className="text-xs h-7"
                         disabled={!canAfford || !reward.available || isRedeeming || !userId}
                         onClick={() => handleRedeem(reward)}>
                         {isRedeeming ? <Loader2 className="w-3 h-3 animate-spin" /> : !canAfford ? <><Lock className="w-3 h-3 mr-1" />Locked</> : reward.category === "tickets" ? <><Ticket className="w-3 h-3 mr-1" />Redeem</> : <><ShoppingBag className="w-3 h-3 mr-1" />Redeem</>}
                       </Button>
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}