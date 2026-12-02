import PlayerCompetitionAwards from '@/components/player/PlayerCompetitionAwards';
import AthleteGamesHistory from '@/components/player/AthleteGamesHistory';
import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { supabase } from "@/lib/supabase";
import { followPlayer, trackFanAction } from "@/lib/liveSyncEngine";
import { ShareImageButton } from "@/components/engagement/EngagementBits";
import { renderPlayerCard } from "@/lib/shareCards";
import PhotoGate from "@/components/player/PhotoGate";
import { toast } from "sonner";
import PlayerHero from "@/components/player/PlayerHero";
import PlayerStats from "@/components/player/PlayerStats";
import PlayerPerformanceV2 from "@/components/player/PlayerPerformanceV2";
// Chart-based panels load separately so the profile renders before the chart library arrives.
const PlayerSkills = React.lazy(() => import("@/components/player/PlayerSkills"));
import PlayerCareerTimeline from "@/components/player/PlayerCareerTimeline";
import PlayerTrophies from "@/components/player/PlayerTrophies";
import PlayerMediaGallery from "@/components/player/PlayerMediaGallery";
import PlayerSocials from "@/components/player/PlayerSocials";
import PlayerScoutNotes from "@/components/player/PlayerScoutNotes";
import PlayerAvailability from "@/components/player/PlayerAvailability";
import PlayerCard from "@/components/player/PlayerCard";
import PlayerEditModal from "@/components/player/PlayerEditModal";
import PlayerQRCode from "@/components/player/PlayerQRCode";
import PlayerTransferHistory from "@/components/transfers/PlayerTransferHistory";
import { Button } from "@/components/ui/button";
import { Pencil, CreditCard, ChevronLeft, Flame, Heart, Newspaper, Trophy, ShieldCheck } from "lucide-react";
import AIAnalysisCard from "@/components/ai/AIAnalysisCard";
// Chart-based panels load separately so the profile renders before the chart library arrives.
const EntityAnalyticsPanel = React.lazy(() => import("@/components/analytics/EntityAnalyticsPanel"));
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";
import { usePageMeta } from "@/hooks/usePageMeta";
import { requireRevenueFeature } from "@/lib/revenueControl";
import { isSuperAdmin } from "@/lib/permissionEngine";
import { getPlayerMatchRecords, calculatePlayerMatchStats } from '@/lib/playerMatchStats';

export default function PlayerProfile() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [showEdit, setShowEdit] = useState(false);
  const [showCard, setShowCard] = useState(false);
  const urlParams = new URLSearchParams(window.location.search);
  const profileId = urlParams.get("id");
  const isAdminMode = urlParams.get("admin") === "1" && isSuperAdmin(user);

  const { data: profiles = [], isLoading, refetch } = useQuery({
    queryKey: ["player-profile", profileId, user?.email],
    queryFn: async () => {
      if (profileId) {
        try {
          return await skor.entities.PlayerProfile.filter({ id: profileId });
        } catch {
          return [];
        }
      }
      if (user) return skor.entities.PlayerProfile.filter({ user_id: user.id });
      return [];
    },
    enabled: !!(profileId || user),
  });

  const profile = profiles[0];
  const { data: playerMatchRecords = [] } = useQuery({
    queryKey: ['canonical-player-match-records', profile?.id],
    queryFn: () => getPlayerMatchRecords(profile.id),
    enabled: !!profile?.id,
  });
  const matchStats = calculatePlayerMatchStats(playerMatchRecords);
  const isOwner = !!(user && profile?.user_id === user.id) || isAdminMode;
  const openPlayerCard = async () => {
    try {
      await requireRevenueFeature('player_card_generate', { entity_type: 'player', entity_id: profile?.id });
      setShowCard(true);
    } catch (error) {
      toast.error(error.message, { action: { label: 'View plans', onClick: () => window.location.href = '/pricing?feature=player_card_generate' } });
    }
  };

  usePageMeta({
    title: profile ? `${profile.full_name} | Athlete profile | SKOR Africa` : undefined,
    description: profile
      ? `${profile.full_name}${profile.primary_position ? ` (${profile.primary_position})` : ""} on SKOR Africa: competition history, career stats, appearances, goals and assists.`
      : undefined,
    image: profile?.photo_url || undefined,
    url: profile?.id ? `https://skor.africa/player?id=${profile.id}` : undefined,
    type: "profile",
    structuredData: profile ? { "@context":"https://schema.org", "@type":"Person", name:profile.full_name, image:profile.photo_url||undefined, url:`https://skor.africa/player?id=${profile.id}`, nationality:profile.nationality||undefined, jobTitle:profile.primary_position?`${profile.primary_position} athlete`:"Athlete", memberOf:profile.current_club?{"@type":"SportsOrganization",name:profile.current_club}:undefined } : undefined,
  });



  const { data: tournamentPlayers = [] } = useQuery({
    queryKey: ["tp-profile", profile?.id],
    queryFn: async () => {
      try {
        return await skor.entities.TournamentPlayer.filter({ profile_id: profile?.id });
      } catch {
        return [];
      }
    },
    enabled: !!profile?.id,
  });

  const latestTournamentPlayer = tournamentPlayers[0];

  const { data: pendingTransferOffers = [] } = useQuery({
    queryKey: ["player-transfer-pending", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("tournament_transfer_offers").select("id,player_name,from_club_id,to_club_id,amount,status,player_consent_status").eq("player_user_id", user.id).eq("player_consent_status", "pending").in("selling_club_status", ["accepted","waived"]).order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data || [];
    },
    enabled: !!user?.id && isOwner,
  });

  const { data: playerMediaMoments = [] } = useQuery({
    queryKey: ["player-media-moments", profile?.id],
    queryFn: async () => {
      try {
        return await skor.entities.PlayerMedia?.filter?.({ player_id: profile?.id }, "-created_date", 12) || [];
      } catch { return []; }
    },
    enabled: !!profile?.id,
  });

  const { data: playerStories = [] } = useQuery({
    queryKey: ["player-stories", profile?.id],
    queryFn: async () => {
      try {
        return await skor.entities.MatchStory?.filter?.({ player_id: profile?.id, status: "published" }, "-created_date", 6) || [];
      } catch { return []; }
    },
    enabled: !!profile?.id,
  });

  const { data: playerReactions = [] } = useQuery({
    queryKey: ["player-reactions", profile?.id],
    queryFn: async () => {
      // fan_reactions has no target_type/target_id columns (it only records match reactions),
      // so a player-scoped filter always failed with HTTP 400. Player reactions are not stored yet.
      return [];
    },
    enabled: !!profile?.id,
  });

  const { data: playerFollowers = [] } = useQuery({
    queryKey: ["player-followers", profile?.id],
    queryFn: async () => {
      try {
        return await skor.entities.PlayerFollower?.filter?.({ player_id: profile?.id }, "-created_date", 500) || [];
      } catch { return []; }
    },
    enabled: !!profile?.id,
  });

  const hasFollowedPlayer = !!playerFollowers.find((f) => String(f.user_id) === String(user?.id || user?.email));
  const followPlayerMutation = useMutation({
    mutationFn: () => followPlayer({ user, player: profile }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["player-followers", profile?.id] });
      qc.invalidateQueries({ queryKey: ["player-reactions", profile?.id] });
      toast.success("You are now following this player.");
    },
    onError: (error) => toast.error(error?.message || "Could not follow player."),
  });

  const reactPlayerMutation = useMutation({
    mutationFn: () => trackFanAction({ user, target_type: "player", target_id: profile?.id, reaction_type: "fire", points: 2 }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["player-reactions", profile?.id] });
      toast.success("Reaction added to player profile.");
    },
    onError: (error) => toast.error(error?.message || "Could not react."),
  });

  const handleCreateProfile = async () => {
    const newProfile = await skor.entities.PlayerProfile.create({
      user_id: user.id,
      full_name: user.full_name || "My Name",
      is_public: true,
    });
    
    // Generate unique code for the profile
    if (newProfile?.id) {
      await skor.functions.invoke('generatePlayerUniqueCode', { profileId: newProfile.id });
      // Refetch after code generation
      await refetch();
    }
  };

  if (isLoading) return (
    <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center">
      <div className="w-10 h-10 border-4 border-[#BFFE00]/30 border-t-[#BFFE00] rounded-full animate-spin" />
    </div>
  );

  if (!profile && isOwner === undefined && !profileId) return (
    <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center">
      <div className="w-10 h-10 border-4 border-[#BFFE00]/30 border-t-[#BFFE00] rounded-full animate-spin" />
    </div>
  );

  const isPlayableRole = user?.role !== "organizer" && user?.role !== "manager" && user?.role !== "referee";

  if (!profile && !profileId) return (
    <div className="min-h-screen bg-[#0A0A0A] flex flex-col items-center justify-center gap-6 px-4">
      <div className="text-center">
        {isPlayableRole ? (
          <>
            <h1 className="font-heading text-5xl text-white mb-2">YOUR IDENTITY</h1>
            <p className="text-[#BFFE00] font-heading text-2xl mb-4">IS WAITING</p>
            <p className="text-white/50 text-sm max-w-sm">Create your digital sporting identity. Stand out to scouts, clubs, and coaches across Africa.</p>
          </>
        ) : (
          <>
            <h1 className="font-heading text-4xl text-white mb-2">Create Player Profile</h1>
            <p className="text-[#BFFE00] font-heading text-lg mb-4">Optional for {user?.role}s</p>
            <p className="text-white/50 text-sm max-w-sm">As a {user?.role}, you can optionally create a player profile if you also play.</p>
          </>
        )}
      </div>
      {user ? (
        <Button onClick={handleCreateProfile} className="bg-[#BFFE00] text-black font-heading text-lg px-10 py-6 hover:bg-[#BFFE00]/90">
          {isPlayableRole ? "CREATE MY PROFILE" : "CREATE PLAYER PROFILE (OPTIONAL)"}
        </Button>
      ) : (
        <Button onClick={() => skor.auth.redirectToLogin()} className="bg-[#BFFE00] text-black font-heading text-lg px-10 py-6">
          SIGN IN TO CREATE PROFILE
        </Button>
      )}
    </div>
  );

  if (!profile) return (
    <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center text-white">
      <p className="text-white/50">Player not found.</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white pb-20">
      <div className="mx-auto max-w-5xl px-4 pt-4"><CommercialSponsorSlot placementKey="player_profile_inline" profileId={profile.id} /></div>
      {isAdminMode && (
        <div className="sticky top-0 z-50 border-b border-[#BFFE00]/25 bg-black/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <div><p className="text-[10px] font-black uppercase tracking-[.22em] text-[#BFFE00]">Admin player dashboard</p><p className="text-sm text-white/60">You are managing {profile.full_name || profile.name}. Changes apply to the permanent profile.</p></div>
            <div className="flex gap-2"><Button variant="outline" className="border-white/20 text-white" onClick={() => window.open(profile.public_slug ? `/athlete/${profile.public_slug}` : `/player?id=${profile.id}`, "_blank")}><ShieldCheck className="mr-2 h-4 w-4" /> Public profile</Button><Button className="bg-[#BFFE00] text-black" onClick={() => window.location.href = "/admin?tab=players"}><ChevronLeft className="mr-2 h-4 w-4" /> Player directory</Button></div>
          </div>
        </div>
      )}
      {!isOwner && profileId && !isAdminMode && (
        <button onClick={() => window.history.back()} className="fixed top-4 left-4 z-40 flex items-center gap-2 text-white hover:text-primary transition-colors">
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}
      {isOwner && (
        <div className="fixed bottom-20 md:bottom-6 right-6 z-50 flex flex-col gap-3">
          <Button onClick={openPlayerCard} className="bg-[#BFFE00] text-black hover:bg-[#BFFE00]/90 rounded-full w-12 h-12 p-0 shadow-lg shadow-[#BFFE00]/20">
            <CreditCard className="w-5 h-5" />
          </Button>
          <Button onClick={() => setShowEdit(true)} className="bg-white/10 text-white hover:bg-white/20 rounded-full w-12 h-12 p-0 backdrop-blur border border-white/20">
            <Pencil className="w-5 h-5" />
          </Button>
        </div>
      )}

      <PlayerHero profile={profile} playerStats={matchStats} isOwner={isOwner} onEdit={() => setShowEdit(true)} onShowCard={isOwner ? openPlayerCard : undefined} onProfileUpdate={refetch} />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-8 mt-8">
        <div className="rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#BFFE00]/10 via-white/5 to-white/0 p-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
            <div>
              <p className="text-[#BFFE00] uppercase tracking-[0.25em] text-xs mb-2">Athlete profile</p>
              <h2 className="font-heading text-3xl">{profile.full_name || profile.name}'s sporting record</h2>
              <p className="text-white/55 text-sm mt-2 max-w-2xl">Match performances, competition history and Games results in one sporting record.</p>
            </div>
            <div className="w-full min-w-0 space-y-3 md:w-72 md:shrink-0">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl bg-black/40 p-3 border border-white/10"><Trophy className="w-4 h-4 text-[#BFFE00] mx-auto mb-1"/><p className="font-heading text-2xl">{matchStats.goals}</p><p className="text-[10px] text-white/45">Goals</p></div>
                <div className="rounded-2xl bg-black/40 p-3 border border-white/10"><Heart className="w-4 h-4 text-[#BFFE00] mx-auto mb-1"/><p className="font-heading text-2xl">{playerReactions.length}</p><p className="text-[10px] text-white/45">Fan Pulse</p></div>
                <div className="rounded-2xl bg-black/40 p-3 border border-white/10"><Newspaper className="w-4 h-4 text-[#BFFE00] mx-auto mb-1"/><p className="font-heading text-2xl">{playerStories.length + playerMediaMoments.length}</p><p className="text-[10px] text-white/45">Media</p></div>
              </div>
              <PhotoGate hasPhoto={!!profile.photo_url} canUpload={!!(user && profile?.user_id === user.id)} label="Share player card" className="w-full !min-h-11 bg-[#BFFE00] text-sm text-black">{(photo) => (
              <ShareImageButton
                label="Share player card"
                className="w-full !min-h-11 !rounded-xl !border-0 !bg-[#BFFE00] !text-sm !font-black !text-black"
                title={`${profile.full_name || profile.name} on SKOR Africa`}
                url={`${window.location.origin}/player?id=${encodeURIComponent(profile.id)}`}
                filename={`skor-${String(profile.full_name || "player").replace(/\W+/g, "-")}.png`}
                render={async () => {
                  const tp = latestTournamentPlayer;
                  const [teamRow, tournamentRow] = await Promise.all([
                    tp?.team_id ? supabase.from("teams").select("name").eq("id", tp.team_id).maybeSingle().then((r) => r.data, () => null) : null,
                    tp?.tournament_id ? supabase.from("tournaments").select("name").eq("id", tp.tournament_id).maybeSingle().then((r) => r.data, () => null) : null,
                  ]);
                  return renderPlayerCard({
                  name: profile.full_name || profile.name,
                  position: profile.primary_position || tp?.position,
                  number: tp?.jersey_number,
                  team: teamRow?.name,
                  competition: tournamentRow?.name,
                  rating: matchStats.rating,
                  photo: photo || profile.photo_url,
                  stats: [
                    { label: "Apps", value: matchStats.appearances },
                    { label: "Goals", value: matchStats.goals },
                    { label: "Assists", value: matchStats.assists },
                    matchStats.saves > 0 ? { label: "Saves", value: matchStats.saves } : { label: "Minutes", value: matchStats.minutes },
                  ],
                  });
                }}
              />
              )}</PhotoGate>
              {matchStats.rating != null && <p className="text-[11px] leading-snug text-white/45">Basic rating: from goals, assists, cards and results. Tackles, passes and saves count only where the competition records them.</p>}
              {!isOwner && (
                <div className="flex gap-2">
                  <Button disabled={!user || hasFollowedPlayer || followPlayerMutation.isPending} onClick={() => followPlayerMutation.mutate()} className="bg-[#BFFE00] text-black hover:bg-[#BFFE00]/90 flex-1">
                    <Heart className="w-4 h-4 mr-2" /> {hasFollowedPlayer ? "Following" : "Follow"}
                  </Button>
                  <Button disabled={!user || reactPlayerMutation.isPending} onClick={() => reactPlayerMutation.mutate()} variant="outline" className="border-white/20 text-white hover:bg-white/10">
                    <Flame className="w-4 h-4 mr-2" /> React
                  </Button>
                </div>
              )}
            </div>
          </div>
          <nav aria-label="Athlete profile sections" className="flex flex-wrap gap-3 border-t border-white/10 pt-5 text-sm">
            {[['performances','Performances'],['games','Games history'],['awards','Awards'],['career','Career'],['media','Media']].map(([id,title])=><a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center rounded-xl border border-white/15 px-4 hover:border-[#BFFE00]/50">{title}</a>)}
          </nav>
        </div>
        {isOwner && pendingTransferOffers.length > 0 && <div className="rounded-2xl border border-[#BFFE00]/30 bg-[#BFFE00]/5 p-5"><div className="flex flex-wrap items-center gap-4"><div className="flex-1"><p className="text-xs font-black uppercase tracking-[.18em] text-[#BFFE00]">Transfer decision required</p><h2 className="mt-1 font-heading text-2xl">{pendingTransferOffers.length} transfer {pendingTransferOffers.length===1?'offer is':'offers are'} waiting for you</h2><p className="mt-1 text-sm text-white/45">Your tournament registration will not move until you accept the agreed transfer.</p></div><Button className="bg-[#BFFE00] text-black" onClick={()=>window.location.href='/player-transfer-consent'}>Review transfer</Button></div></div>}
        <PlayerCompetitionAwards profileId={profile.id} />
        <section id="games" className="scroll-mt-24"><AthleteGamesHistory sportPersonId={profile.sport_person_id}/></section><section id="performances" className="scroll-mt-24"><PlayerStats profile={profile} tournamentPlayers={tournamentPlayers} />
        <PlayerPerformanceV2 profile={profile} tournamentPlayers={tournamentPlayers} /></section>
        {isOwner && (
          <React.Suspense fallback={null}><EntityAnalyticsPanel entityType="player" entityId={profile.id} title="Your Profile Traffic & Engagement" /></React.Suspense>
        )}
        <div className="grid min-w-0 gap-6 lg:grid-cols-2"><div className="min-w-0"><PlayerAvailability profile={profile} isOwner={isOwner} onUpdate={refetch} />
        <React.Suspense fallback={<div className="min-h-[240px]" aria-hidden="true" />}><PlayerSkills profile={profile} isOwner={isOwner} onUpdate={refetch} /></React.Suspense>
        </div><div className="min-w-0"><section id="career" className="scroll-mt-24"><PlayerCareerTimeline profileId={profile.id} isOwner={isOwner} />
        </section><PlayerTransferHistory profileId={profile.id} userId={profile.user_id} />
        <PlayerTrophies profileId={profile.id} isOwner={isOwner} />
        </div></div><section id="media" className="scroll-mt-24"><PlayerMediaGallery profileId={profile.id} isOwner={isOwner} />
        </section><PlayerSocials profile={profile} isOwner={isOwner} onUpdate={refetch} />
        <PlayerScoutNotes profileId={profile.id} user={user} />
        {latestTournamentPlayer && (
          <PlayerQRCode profile={profile} tournamentPlayer={latestTournamentPlayer} />
        )}
      </div>
      {profile && (
      <div style={{ padding: "0 16px" }}>
      <AIAnalysisCard
      playerId={profile.id}
      analysisType="player_report"
      isOrganizer={isOwner}
      compact={false}
      />
  </div>
)}
      
      {showEdit && <PlayerEditModal profile={profile} onClose={() => setShowEdit(false)} onSave={refetch} />}
      {showCard && <PlayerCard profile={profile} onClose={() => setShowCard(false)} />}
    </div>
  );
}
