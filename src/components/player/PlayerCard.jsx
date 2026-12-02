import React, { useRef, useState } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, Share2, X } from "lucide-react";
import { downloadCard, shareCard } from "@/lib/cardDownload";
import { requireRevenueFeature } from "@/lib/revenueControl";
import { toast } from "sonner";

const CARD_STYLES = {
  classic: { name: "Classic", icon: "⭐" },
  stats: { name: "Stats Focus", icon: "📊" },
  minimal: { name: "Minimal", icon: "■" },
  dynamic: { name: "Dynamic", icon: "⚡" },
  premium: { name: "Premium", icon: "👑" },
};

export default function PlayerCard({ profile, playerStats, onClose }) {
  const [style, setStyle] = useState("classic");
  const cardRef = useRef(null);

  const overall = Math.round(
    ((profile.pace || 70) + (profile.passing || 70) + (profile.shooting || 70) +
     (profile.dribbling || 70) + (profile.strength || 70) + (profile.defending || 70)) / 6
  );

  const handleShare = async () => {
    const url = `${window.location.origin}/player?id=${profile.id}`;
    await shareCard(profile.full_name, `Check out ${profile.full_name}'s football profile on Skôr Africa`, url);
  };

  const handleDownload = async () => {
    try {
      await requireRevenueFeature('player_card_download',{entity_type:'player',entity_id:profile.id});
      await downloadCard('player-card-content', `${profile.full_name}-${style}.png`);
    } catch (error) {
      console.error('Failed to download card:', error);
      toast.error(error.message,{action:{label:'View plans',onClick:()=>window.location.href='/pricing?feature=player_card_download'}});
    }
  };

  // Card 1: Classic (existing style)
  const ClassicCard = () => (
    <div className="relative rounded-3xl overflow-hidden w-72 mx-auto"
      style={{ background: "linear-gradient(135deg, #0A0A0A 0%, #111 50%, #1a1a1a 100%)", border: "1px solid rgba(215,255,0,0.3)" }}>
      <div className="absolute inset-0 opacity-5" style={{
        backgroundImage: `repeating-linear-gradient(45deg, #BFFE00 0, #BFFE00 1px, transparent 0, transparent 50%)`,
        backgroundSize: "20px 20px"
      }} />
      <div className="h-1 bg-gradient-to-r from-transparent via-[#BFFE00] to-transparent" />
      <div className="p-5 relative">
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="text-[#BFFE00] font-heading text-xs tracking-[0.3em] mb-0.5">SKÔR AFRICA</div>
            <div className="text-white/30 text-xs">PLAYER CARD</div>
          </div>
          <div className="text-right">
            <div className="font-heading text-5xl text-[#BFFE00] leading-none">{overall}</div>
            <div className="text-white/30 text-xs">OVR</div>
          </div>
        </div>
        <div className="flex items-end gap-4 mb-4">
          <div className="w-24 h-24 rounded-2xl overflow-hidden bg-white/5 border border-[#BFFE00]/30 flex-shrink-0">
            {profile.photo_url ? (
              <img src={profile.photo_url} alt={profile.full_name} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center font-heading text-4xl text-[#BFFE00]">
                {profile.full_name?.charAt(0)?.toUpperCase()}
              </div>
            )}
          </div>
          <div className="pb-1">
            <div className="font-heading text-xl text-white leading-tight">{profile.full_name?.toUpperCase()}</div>
            {profile.nickname && <div className="text-[#BFFE00] text-xs">"{profile.nickname}"</div>}
            <div className="flex gap-2 mt-1">
              {profile.primary_position && (
                <span className="px-2 py-0.5 bg-[#BFFE00] text-black text-xs font-bold rounded">{profile.primary_position}</span>
              )}
              {profile.nationality_flag && <span className="text-sm">{profile.nationality_flag}</span>}
            </div>
          </div>
        </div>
        <div className="h-px bg-gradient-to-r from-transparent via-[#BFFE00]/30 to-transparent mb-4" />
        <div className="grid grid-cols-3 gap-3 mb-4">
          {[
            { label: "Goals", value: playerStats?.goals || 0 },
            { label: "Assists", value: playerStats?.assists || 0 },
            { label: "Matches", value: playerStats?.matches_played || 0 },
          ].map(({ label, value }) => (
            <div key={label} className="text-center">
              <div className="font-heading text-2xl text-[#BFFE00]">{value}</div>
              <div className="text-white/40 text-xs tracking-widest">{label.toUpperCase()}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-4 gap-1.5 mb-4">
          {[
            { label: "PAC", value: profile.pace || 70 },
            { label: "SHO", value: profile.shooting || 70 },
            { label: "PAS", value: profile.passing || 70 },
            { label: "DRI", value: profile.dribbling || 70 },
            { label: "DEF", value: profile.defending || 70 },
            { label: "STR", value: profile.strength || 70 },
            { label: "VIS", value: profile.vision || 70 },
            { label: "STA", value: profile.stamina || 70 },
          ].map(({ label, value }) => (
            <div key={label} className="text-center bg-white/5 rounded-lg py-1.5">
              <div className="font-heading text-sm text-white">{value}</div>
              <div className="text-white/30 text-[9px] tracking-widest">{label}</div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between text-xs">
          <div className="text-white/20 font-mono">skor.africa/player</div>
          <div className="text-[#BFFE00]/60 font-heading">#{profile.jersey_number || "—"}</div>
        </div>
      </div>
    </div>
  );

  // Card 2: Stats Focus - Highlights goals and tournament performance
  const StatsCard = () => (
    <div className="relative rounded-3xl overflow-hidden w-72 mx-auto"
      style={{ background: "linear-gradient(180deg, #1a1a1a 0%, #0A0A0A 100%)", border: "2px solid #BFFE00" }}>
      <div className="h-24 bg-gradient-to-r from-[#BFFE00] via-[#BFFE00]/50 to-transparent relative overflow-hidden flex items-center px-5">
        <div className="absolute inset-0 opacity-10" style={{
          backgroundImage: `repeating-linear-gradient(45deg, white 0, white 1px, transparent 0, transparent 20%)`,
          backgroundSize: "20px 20px"
        }} />
        <img src={profile.photo_url || ""} alt="" className="h-full w-auto object-cover absolute left-5" />
        <div className="relative ml-32">
          <div className="font-heading text-4xl text-black font-bold">{playerStats?.goals || 0}</div>
          <div className="text-black/70 text-xs font-bold">GOALS</div>
        </div>
      </div>
      <div className="p-5">
        <div className="font-heading text-2xl text-white mb-1">{profile.full_name?.toUpperCase()}</div>
        <div className="text-[#BFFE00] text-sm font-bold mb-3">{profile.primary_position}</div>
        <div className="grid grid-cols-2 gap-3 mb-4">
          {[
            { label: "Assists", value: playerStats?.assists || 0 },
            { label: "Matches", value: playerStats?.matches_played || 0 },
            { label: "Rating", value: profile.average_rating?.toFixed(1) || "—" },
            { label: "Age", value: profile.age || "—" },
          ].map(({ label, value }) => (
            <div key={label} className="bg-white/5 rounded-lg p-2 text-center border border-[#BFFE00]/20">
              <div className="font-heading text-xl text-[#BFFE00]">{value}</div>
              <div className="text-white/40 text-xs">{label}</div>
            </div>
          ))}
        </div>
        <div className="text-white/20 text-xs">skor.africa</div>
      </div>
    </div>
  );

  // Card 3: Minimal - Clean and simple
  const MinimalCard = () => (
    <div className="relative rounded-2xl overflow-hidden w-64 mx-auto bg-black border border-white/20">
      <div className="p-6">
        <div className="text-right mb-4">
          <div className="font-heading text-6xl text-[#BFFE00]">{overall}</div>
        </div>
        <div className="text-center mb-6">
          {profile.photo_url && (
            <img src={profile.photo_url} alt="" className="w-20 h-20 rounded-full mx-auto mb-3 border-2 border-[#BFFE00]" />
          )}
          <div className="font-heading text-2xl text-white">{profile.full_name?.toUpperCase()}</div>
          <div className="text-[#BFFE00] font-bold text-sm">{profile.primary_position}</div>
        </div>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between"><span className="text-white/60">Goals</span><span className="font-bold text-[#BFFE00]">{playerStats?.goals || 0}</span></div>
          <div className="flex justify-between"><span className="text-white/60">Assists</span><span className="font-bold text-[#BFFE00]">{playerStats?.assists || 0}</span></div>
          <div className="flex justify-between"><span className="text-white/60">Matches</span><span className="font-bold text-[#BFFE00]">{playerStats?.matches_played || 0}</span></div>
        </div>
      </div>
    </div>
  );

  // Card 4: Dynamic - Colorful gradient style
  const DynamicCard = () => (
    <div className="relative rounded-3xl overflow-hidden w-72 mx-auto"
      style={{ background: "linear-gradient(135deg, #0A0A0A 0%, #1a1a2e 50%, #16213e 100%)" }}>
      <div className="absolute top-0 right-0 w-40 h-40 bg-[#BFFE00]/20 rounded-full blur-3xl" />
      <div className="absolute bottom-0 left-0 w-32 h-32 bg-[#BFFE00]/10 rounded-full blur-3xl" />
      <div className="p-6 relative">
        <div className="flex justify-between items-start mb-4">
          <div>
            <div className="text-[#BFFE00] font-heading font-bold">PLAYER CARD</div>
            <div className="text-white/40 text-xs">{profile.primary_position}</div>
          </div>
          <div className="text-right">
            <div className="font-heading text-4xl text-[#BFFE00]">{playerStats?.goals || 0}</div>
            <div className="text-white/40 text-xs">⚽ GOALS</div>
          </div>
        </div>
        {profile.photo_url && (
          <div className="mb-4 rounded-2xl overflow-hidden border-2 border-[#BFFE00]/50">
            <img src={profile.photo_url} alt="" className="w-full h-40 object-cover" />
          </div>
        )}
        <div className="font-heading text-3xl text-white mb-1">{profile.full_name?.toUpperCase()}</div>
        <div className="grid grid-cols-3 gap-2 mb-4">
          {[
            { icon: "🎯", label: "Assists", value: playerStats?.assists || 0 },
            { icon: "🏆", label: "Rating", value: profile.average_rating?.toFixed(1) || "—" },
            { icon: "🎮", label: "Matches", value: playerStats?.matches_played || 0 },
          ].map(({ icon, label, value }) => (
            <div key={label} className="bg-[#BFFE00]/10 border border-[#BFFE00]/30 rounded-lg p-2 text-center">
              <div className="text-2xl">{icon}</div>
              <div className="font-bold text-white">{value}</div>
              <div className="text-white/40 text-xs">{label}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  // Card 5: Premium - Luxury/Elite style
  const PremiumCard = () => (
    <div className="relative rounded-3xl overflow-hidden w-72 mx-auto"
      style={{
        background: "linear-gradient(135deg, #1a1410 0%, #2d1b2e 50%, #1a1410 100%)",
        border: "2px solid #BFFE00",
        boxShadow: "0 0 40px rgba(215,255,0,0.2)"
      }}>
      <div className="h-2 bg-gradient-to-r from-[#BFFE00] via-[#BFFE00] to-transparent" />
      <div className="p-6">
        <div className="text-center mb-4">
          <div className="text-[#BFFE00] font-heading text-xs tracking-[0.3em]">ELITE CARD</div>
        </div>
        {profile.photo_url && (
          <div className="mb-4 rounded-2xl overflow-hidden border-2 border-[#BFFE00]">
            <img src={profile.photo_url} alt="" className="w-full h-48 object-cover" />
          </div>
        )}
        <div className="text-center mb-4">
          <div className="font-heading text-3xl text-white mb-1">{profile.full_name?.toUpperCase()}</div>
          <div className="text-[#BFFE00] font-bold text-sm mb-2">{profile.primary_position}</div>
          <div className="inline-block px-3 py-1 bg-[#BFFE00] text-black text-xs font-bold rounded-full">
            #{profile.jersey_number || "—"}
          </div>
        </div>
        <div className="h-px bg-gradient-to-r from-transparent via-[#BFFE00]/50 to-transparent mb-4" />
        <div className="grid grid-cols-3 gap-2 mb-4">
          {[
            { label: "GOALS", value: playerStats?.goals || 0 },
            { label: "OVR", value: overall },
            { label: "ASSISTS", value: playerStats?.assists || 0 },
          ].map(({ label, value }) => (
            <div key={label} className="text-center">
              <div className="font-heading text-2xl text-[#BFFE00]">{value}</div>
              <div className="text-white/30 text-[9px] font-bold tracking-widest">{label}</div>
            </div>
          ))}
        </div>
        <div className="text-center text-white/20 text-xs font-mono">SKÔR AFRICA</div>
      </div>
      <div className="h-1 bg-gradient-to-r from-transparent via-[#BFFE00] to-transparent" />
    </div>
  );

  const cards = {
    classic: ClassicCard,
    stats: StatsCard,
    minimal: MinimalCard,
    dynamic: DynamicCard,
    premium: PremiumCard,
  };

  const CurrentCard = cards[style];

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl bg-transparent border-0 shadow-none p-0">
        <div className="relative">
          <button onClick={onClose} className="absolute -top-3 -right-3 z-10 bg-black/80 text-white rounded-full p-1.5 backdrop-blur">
            <X className="w-4 h-4" />
          </button>

          {/* Style Selector */}
          <div className="flex gap-2 justify-center mb-4 flex-wrap">
            {Object.entries(CARD_STYLES).map(([key, { name, icon }]) => (
              <button
                key={key}
                onClick={() => setStyle(key)}
                className={`px-3 py-2 rounded-lg text-sm font-bold transition-all ${
                  style === key
                    ? "bg-[#BFFE00] text-black"
                    : "bg-white/10 text-white hover:bg-white/20"
                }`}
              >
                {icon} {name}
              </button>
            ))}
          </div>

          {/* The Card */}
          <div ref={cardRef} id="player-card-content" className="mb-4">
            <CurrentCard />
          </div>

          {/* Actions */}
          <div className="flex gap-3 justify-center">
            <Button onClick={handleDownload} className="bg-[#BFFE00] text-black font-bold gap-2 hover:bg-[#BFFE00]/90">
              <Download className="w-4 h-4" /> Download
            </Button>
            <Button onClick={handleShare} variant="outline" className="gap-2">
              <Share2 className="w-4 h-4" /> Share
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
