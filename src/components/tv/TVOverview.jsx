import {isFinishedSeason} from "@/lib/competitionRecap";
import React, { useState } from "react";
import CompletedTournamentReport from "./CompletedTournamentReport";
import TVMatchCard from "./TVMatchCard";
import { ChevronRight, Phone } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Send } from "lucide-react";
import { toast } from "sonner";
import SponsorBannerCard from "@/components/sponsors/SponsorBannerCard";
import AIAnalysisCard from "@/components/ai/AIAnalysisCard";
import AIAccuracyWidget from "@/components/ai/AIAccuracyWidget";
import { isSuperAdmin } from "@/lib/permissionEngine";
import useCanManageTournament from "@/hooks/useCanManageTournament";

function MiniStandingsRow({ standing, rank }) {
  const colors = ["#2E7D32", "#2E7D32", "#2E7D32", null, null];
  const barColor = colors[rank] || null;
  return (
    <div className="flex items-center gap-3 py-2.5" style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
      <div className="w-1.5 h-5 rounded-full shrink-0" style={{ background: barColor || "transparent" }} />
      <span className="font-heading text-sm w-4" style={{ color: "rgba(255,255,255,0.4)" }}>{rank + 1}</span>
      <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 font-heading text-[10px]"
        style={{ background: "rgba(255,255,255,0.06)", color: "#BFFE00" }}>
        {standing.team_name?.[0]}
      </div>
      <span className="text-sm font-semibold flex-1 truncate" style={{ color: "rgba(255,255,255,0.85)" }}>{standing.team_name}</span>
      <span className="font-heading text-base text-white">{standing.points}</span>
    </div>
  );
}

function TopScorerRow({ player, rank }) {
  return (
    <div className="flex items-center gap-3 py-2.5" style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
      <span className="font-heading text-sm w-5 text-center shrink-0" style={{ color: "rgba(255,255,255,0.4)" }}>{rank + 1}</span>
      <div className="w-8 h-8 rounded-full flex items-center justify-center font-heading text-sm shrink-0"
        style={{ background: rank === 0 ? "rgba(191,254,0,0.15)" : "rgba(255,255,255,0.06)", color: rank === 0 ? "#BFFE00" : "rgba(255,255,255,0.7)" }}>
        {player.display_name?.[0] || "P"}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold truncate" style={{ color: rank === 0 ? "#BFFE00" : "rgba(255,255,255,0.85)" }}>{player.display_name}</p>
        <p className="text-xs truncate" style={{ color: "rgba(255,255,255,0.4)" }}>{player.position || ""}</p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <span className="font-heading text-xl text-white">{player.goals}</span>
        <span className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>⚽</span>
      </div>
    </div>
  );
}

const STICKERS = ["🔥","⚽","🏆","💪","😂","👏","😭","🎯","💥","🤩","😤","🥳","🙌","❤️","😱"];

function TournamentComments({ tournamentId, user }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [showStickers, setShowStickers] = useState(false);

  const { data: posts = [] } = useQuery({
    queryKey: ["fan-posts", tournamentId],
    queryFn: () => skor.entities.FanPost.filter({ tournament_id: tournamentId, is_approved: true }, "-created_date", 20),
    refetchInterval: 15000,
  });

  const postMutation = useMutation({
    mutationFn: () => skor.entities.FanPost.create({
      tournament_id: tournamentId,
      user_id: user?.id || "anon",
      user_name: user?.full_name || "Fan",
      content: text,
      post_type: "text",
      is_approved: true,
      likes_count: 0,
    }),
    onSuccess: () => { qc.invalidateQueries(["fan-posts", tournamentId]); setText(""); setShowStickers(false); },
    onError: () => toast.error("Failed to post"),
  });

  const likeMutation = useMutation({
    mutationFn: (post) => {
      const liked = (post.liked_by || "").split(",").filter(Boolean);
      const uid = user?.id || "anon";
      const already = liked.includes(uid);
      return skor.entities.FanPost.update(post.id, {
        likes_count: already ? Math.max(0, (post.likes_count || 0) - 1) : (post.likes_count || 0) + 1,
        liked_by: already ? liked.filter(x => x !== uid).join(",") : [...liked, uid].join(","),
      });
    },
    onSuccess: () => qc.invalidateQueries(["fan-posts", tournamentId]),
  });

  const timeAgo = (date) => {
    if (!date) return "";
    const diff = Date.now() - new Date(date).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m`;
    if (mins < 1440) return `${Math.floor(mins / 60)}h`;
    return `${Math.floor(mins / 1440)}d`;
  };

  return (
    <div>
      {user ? (
        <div className="mb-4 rounded-2xl p-3 space-y-2" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full flex items-center justify-center font-heading text-sm shrink-0"
              style={{ background: "rgba(191,254,0,0.12)", color: "#BFFE00" }}>
              {user?.full_name?.[0] || "Y"}
            </div>
            <input value={text} onChange={e => setText(e.target.value)}
              placeholder="What's on your mind?"
              onKeyDown={e => e.key === "Enter" && text.trim() && postMutation.mutate()}
              className="flex-1 bg-transparent text-sm placeholder:text-white/30 focus:outline-none text-white" />
            <button onClick={() => setShowStickers(s => !s)} className="text-lg leading-none">😄</button>
            <button onClick={() => postMutation.mutate()} disabled={!text.trim() || postMutation.isPending}
              className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 disabled:opacity-40"
              style={{ background: "#BFFE00" }}>
              <Send className="w-3 h-3" style={{ color: "#0D1117" }} />
            </button>
          </div>
          {showStickers && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {STICKERS.map(s => (
                <button key={s} onClick={() => { setText(t => t + s); setShowStickers(false); }}
                  className="text-xl hover:scale-125 transition-transform">{s}</button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <button onClick={() => skor.auth.redirectToLogin(window.location.href)}
          className="w-full text-sm py-2.5 rounded-xl mb-4 font-semibold"
          style={{ background: "rgba(191,254,0,0.08)", color: "#BFFE00", border: "1px solid rgba(191,254,0,0.15)" }}>
          Sign in to comment 💬
        </button>
      )}

      <div className="space-y-2">
        {posts.slice(0, 5).map(post => {
          const liked = (post.liked_by || "").split(",").includes(user?.id || "anon");
          return (
            <div key={post.id} className="rounded-xl px-3 py-2.5 flex items-start gap-2"
              style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.05)" }}>
              <div className="w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 mt-0.5"
                style={{ background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.6)" }}>
                {post.user_name?.[0] || "F"}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-white">{post.user_name}</span>
                  <span className="text-[10px]" style={{ color: "rgba(255,255,255,0.3)" }}>{timeAgo(post.created_date)}</span>
                </div>
                <p className="text-sm mt-0.5" style={{ color: "rgba(255,255,255,0.75)" }}>{post.content}</p>
              </div>
              <button onClick={() => likeMutation.mutate(post)}
                className="flex items-center gap-1 text-xs shrink-0"
                style={{ color: liked ? "#E53935" : "rgba(255,255,255,0.3)" }}>
                ❤️ {post.likes_count || 0}
              </button>
            </div>
          );
        })}
        {posts.length === 0 && (
          <p className="text-center text-xs py-4" style={{ color: "rgba(255,255,255,0.3)" }}>Be the first to comment! 🎙️</p>
        )}
      </div>
    </div>
  );
}

export default function TVOverview({ tournament, matches, standings, players, teams, onTabChange, user, sponsors = [], titleSponsor, officialPartnerSponsor, officialSponsor }) {
  const canManage = useCanManageTournament(tournament?.id);
  // Show full report dashboard when tournament is completed
  if (isFinishedSeason(tournament?.status)) {
    return <CompletedTournamentReport tournament={tournament} matches={matches} players={players} teams={teams} standings={standings} user={user} />;
  }

  const upcoming = matches.filter(m => m.status === "Scheduled").sort((a, b) => new Date(a.match_date || 0) - new Date(b.match_date || 0));
  const recent = matches.filter(m => m.status === "Completed").slice(-3).reverse();
  const topStandings = [...standings].sort((a,b)=>(Number(a.rank_position||0)&&Number(b.rank_position||0)?Number(a.rank_position)-Number(b.rank_position):Number(b.points||0)-Number(a.points||0)||Number(b.goal_difference||0)-Number(a.goal_difference||0))).slice(0,5);
  const topScorers = [...players].filter(p => (p.goals || 0) > 0).sort((a, b) => (b.goals || 0) - (a.goals || 0)).slice(0, 3);

  const contacts = (() => { try { return JSON.parse(tournament.contacts_info || "null"); } catch { return null; } })();

  const isOrganizer = !!user && (canManage || isSuperAdmin(user));

  // Branded section labels
  const sponsorLabel = officialSponsor?.section_label || officialSponsor?.company_name;
  const standingsLabel = sponsorLabel ? `${sponsorLabel} STANDINGS` : "TABLE";
  const topScorersLabel = sponsorLabel ? `${sponsorLabel} GOLDEN BOOT` : "TOP SCORERS";

  return (
    <div className="space-y-8">
      {/* Official Partner banner card */}
      {officialPartnerSponsor && <SponsorBannerCard sponsor={officialPartnerSponsor} />}

      {/* Next Match */}
      {upcoming[0] && (
        <div>
          <SectionLabel label="NEXT MATCH" onViewAll={() => onTabChange("MATCHES")} />
          <TVMatchCard match={upcoming[0]} showScorers={false} />
        </div>
      )}

      {/* Recent Results */}
      {recent.length > 0 && (
        <div>
          <SectionLabel label="RECENT RESULTS" onViewAll={() => onTabChange("MATCHES")} />
          <div className="space-y-3">
            {recent.map(m => <TVMatchCard key={m.id} match={m} compact showScorers />)}
          </div>
        </div>
      )}

      {/* Mini Table */}
      {topStandings.length > 0 && (
        <div>
          <SectionLabel label={standingsLabel} onViewAll={() => onTabChange("TABLE")} viewAllLabel="Full Table" />
          <div className="rounded-2xl px-4 py-1" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
            {topStandings.map((s, i) => <MiniStandingsRow key={s.id} standing={s} rank={i} />)}
          </div>
        </div>
      )}

      {/* Top Scorers */}
      {topScorers.length > 0 && (
        <div>
          <SectionLabel label={topScorersLabel} onViewAll={() => onTabChange("PLAYERS")} viewAllLabel="View All" />
          <div className="rounded-2xl px-4 py-1" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
            {topScorers.map((p, i) => <TopScorerRow key={p.id} player={p} rank={i} />)}
          </div>
        </div>
      )}

      {/* ── SKÔR AI ANALYSIS (Phase 2) ── */}
      {(tournament.status === "Live" || tournament.status === "Open") && (
        <div>
          <SectionLabel label="SKÔR AI ANALYSIS" />
          <AIAnalysisCard
            tournamentId={tournament.id}
            analysisType="tournament_overview"
            isOrganizer={isOrganizer}
            compact={true}
          />
        </div>
      )}

      {/* AI Accuracy Widget */}
      {tournament.status !== "Draft" && (
        <AIAccuracyWidget tournamentId={tournament.id} />
      )}

      {/* AI Knockout Predictions (Phase 3) */}
      {matches.some(m => m.stage === "knockout" && m.status === "Scheduled") && (
        <div>
          <SectionLabel label="SKÔR AI KNOCKOUT PREDICTIONS" />
          <AIAnalysisCard
            tournamentId={tournament.id}
            analysisType="knockout_prediction"
            isOrganizer={isOrganizer}
            compact={true}
          />
        </div>
      )}

      {/* Comments */}
      <div>
        <SectionLabel label="COMMENTS" onViewAll={() => onTabChange("MEDIA")} viewAllLabel="See All" />
        <TournamentComments tournamentId={tournament.id} user={user} />
      </div>

      {/* Info strip */}
      <div className="rounded-2xl p-4 space-y-3" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
        <p className="text-[10px] font-extrabold uppercase tracking-widest" style={{ color: "#BFFE00" }}>TOURNAMENT INFO</p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>Organizer</p>
            <p className="text-sm font-semibold text-white">{tournament.organizer_name || tournament.created_by?.split("@")[0] || "Organizer"}</p>
          </div>
          <div>
            <p className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>Format</p>
            <p className="text-sm font-semibold text-white">{tournament.tournament_type}</p>
          </div>
          <div>
            <p className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>Teams</p>
            <p className="text-sm font-semibold text-white">{teams.length} / {tournament.max_teams || "—"}</p>
          </div>
          <div>
            <p className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>Sport</p>
            <p className="text-sm font-semibold text-white">{tournament.sport}</p>
          </div>
        </div>
        {contacts?.whatsapp && (
          <a href={`https://wa.me/${contacts.whatsapp.replace(/\D/g, "")}`} target="_blank"
            className="flex items-center gap-2 text-sm font-semibold rounded-xl px-4 py-2.5 w-full justify-center"
            style={{ background: "rgba(37,211,102,0.1)", color: "#25D366", border: "1px solid rgba(37,211,102,0.2)" }}>
            <Phone className="w-4 h-4" /> WhatsApp Organizer
          </a>
        )}
      </div>
    </div>
  );
}

function SectionLabel({ label, onViewAll, viewAllLabel = "View All" }) {
  return (
    <div className="flex items-center justify-between mb-3">
      <p className="font-heading text-lg tracking-wider text-white">{label}</p>
      {onViewAll && (
        <button onClick={onViewAll} className="flex items-center gap-1 text-xs font-semibold"
          style={{ color: "#BFFE00" }}>
          {viewAllLabel} <ChevronRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
