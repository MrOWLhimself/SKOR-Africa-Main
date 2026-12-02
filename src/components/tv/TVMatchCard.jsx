import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useMatchEvents } from "@/hooks/useMatchEvents";
import { Share2, Edit2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import FixtureScoreDisplay from "@/components/fixtures/FixtureScoreDisplay";
import ManualMatchModal from "@/components/fixtures/ManualMatchModal";
import KickoffGraphicButton from "@/components/graphics/KickoffGraphicButton";
import FixtureRoleActions from "@/components/fixtures/FixtureRoleActions";

function StatusBadge({ status }) {
  const cfg = {
    Completed: { label: "FULL TIME", bg: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.5)" },
    Live: { label: "🔴 LIVE", bg: "rgba(229,57,53,0.18)", color: "#E53935", pulse: true },
    Scheduled: { label: "UPCOMING", bg: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.35)" },
  };
  const c = cfg[status] || cfg.Scheduled;
  return (
    <span className={`text-[10px] font-extrabold uppercase tracking-widest px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${c.pulse ? "animate-pulse" : ""}`}
      style={{ background: c.bg, color: c.color }}>
      {c.label}
    </span>
  );
}

export default function TVMatchCard({ match, showScorers = false, compact = false, isOrganizer = false, tournamentId = null, teams = [] }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const qc = useQueryClient();

  const isLive = match?.status === "Live";
  const { data: events = [] } = useMatchEvents(match?.id, {
    isLive,
    enabled: showScorers,
  });



  const homeGoals = events.filter(e => ["goal", "penalty_goal"].includes(e.event_type) && e.team_id === match.home_team_id);
  const awayGoals = events.filter(e => ["goal", "penalty_goal"].includes(e.event_type) && e.team_id === match.away_team_id);
  const homeYellow = events.filter(e => e.event_type === "yellow_card" && e.team_id === match.home_team_id);
  const awayYellow = events.filter(e => e.event_type === "yellow_card" && e.team_id === match.away_team_id);

  const shareMatch = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const url = `${window.location.origin}/matches/${match.id}`;
    if (navigator.share) {
      navigator.share({ title: `${match.home_team_name} vs ${match.away_team_name}`, url }).catch(() => null);
    } else {
      navigator.clipboard.writeText(url).then(() => toast.success("Match link copied!")).catch(() => {
        const ta = document.createElement("textarea");
        ta.value = url; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta);
        toast.success("Match link copied!");
      });
    }
  };

  if (compact) {
    return (
      <div className="w-full text-left rounded-xl p-4 hover:border-white/20 transition-colors" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
        <button onClick={() => isOrganizer ? setMenuOpen(true) : window.location.href = `/matches/${match.id}`} className="w-full text-left">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[10px] uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.4)" }}>
            {match.round_name || `Round ${match.round_number}`}
          </span>
          <StatusBadge status={match.status} />
        </div>
        <FixtureScoreDisplay match={match} compact={true} />
        </button>
        <div className="mt-3 flex justify-end"><FixtureRoleActions match={match} compact /></div>
      </div>
    );
  }

  return (
    <>
      {/* Main organizer menu */}
      {isOrganizer && (
        <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>{match.home_team_name} vs {match.away_team_name}</DialogTitle>
            </DialogHeader>
            <div className="space-y-2">
              <button
                onClick={() => window.location.href = `/matches/${match.id}`}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-secondary transition-colors text-left"
              >
                <Edit2 className="w-5 h-5" style={{ color: "#BFFE00" }} />
                <div>
                  <p className="font-semibold">Open Match Centre</p>
                  <p className="text-xs text-muted-foreground">Kickoff, events, score and Full Time</p>
                </div>
              </button>
              <button
                onClick={() => { setShowEditModal(true); setMenuOpen(false); }}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-secondary transition-colors text-left"
              >
                <Edit2 className="w-5 h-5" style={{ color: "#BFFE00" }} />
                <div>
                  <p className="font-semibold">Edit Fixture</p>
                  <p className="text-xs text-muted-foreground">Teams, schedule, venue and optional referee</p>
                </div>
              </button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Edit Match Modal */}
      <ManualMatchModal
        open={showEditModal}
        onClose={() => setShowEditModal(false)}
        tournamentId={tournamentId || match.tournament_id}
        competitionId={match.competition_id}
        seasonId={match.season_id}
        teams={teams}
        match={match}
      />

      <div className="rounded-2xl overflow-hidden" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
        {/* Header */}
         <div className="px-4 pt-4 pb-3 flex items-center justify-between"
           style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
           <div>
             <p className="font-heading text-sm tracking-wider text-white">{match.round_name || `Round ${match.round_number || 1}`}</p>
             <p className="text-xs mt-0.5" style={{ color: "rgba(255,255,255,0.4)" }}>
               {match.match_date ? new Date(match.match_date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "TBD"}
               {match.match_time ? ` · ${match.match_time}` : ""}
             </p>
           </div>
           <StatusBadge status={match.status} />
         </div>

        {/* Score area */}
        <div className="px-4 py-5">
        <FixtureScoreDisplay match={match} compact={false} />
      </div>

      {/* Goal scorers */}
      {showScorers && match.status === "Completed" && (homeGoals.length > 0 || awayGoals.length > 0 || homeYellow.length > 0 || awayYellow.length > 0) && (
        <div className="px-4 pb-3 flex justify-between" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
          <div className="flex flex-col gap-0.5 pt-2">
            {homeGoals.map((ev, i) => (
              <p key={i} className="text-xs" style={{ color: "rgba(255,255,255,0.5)" }}>⚽ {ev.player_name} {ev.minute}'</p>
            ))}
            {homeYellow.map((ev, i) => (
              <p key={i} className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>🟡 {ev.player_name} {ev.minute}'</p>
            ))}
          </div>
          <div className="flex flex-col items-end gap-0.5 pt-2">
            {awayGoals.map((ev, i) => (
              <p key={i} className="text-xs" style={{ color: "rgba(255,255,255,0.5)" }}>{ev.minute}' {ev.player_name} ⚽</p>
            ))}
            {awayYellow.map((ev, i) => (
              <p key={i} className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>{ev.minute}' {ev.player_name} 🟡</p>
            ))}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="px-4 py-2.5 flex items-center gap-3 flex-wrap" style={{ borderTop: "1px solid rgba(255,255,255,0.04)", background: "rgba(0,0,0,0.2)" }}>
        <button onClick={shareMatch} className="flex items-center gap-1.5 text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>
          <Share2 className="w-3.5 h-3.5" /> Share
        </button>
        {!isOrganizer&&<div onClick={e => e.stopPropagation()}><FixtureRoleActions match={match} compact /></div>}

        {isOrganizer && match.status !== "Completed" && (
          <div onClick={e => e.stopPropagation()}>
            <KickoffGraphicButton match={match} size="sm" variant="ghost" label="Kickoff Graphic"
              className="text-xs h-7 px-2" style={{ color: "#BFFE00" }} />
          </div>
        )}

        {isOrganizer && (
          <button
            onClick={(e) => { e.stopPropagation(); setShowEditModal(true); }}
            className="text-xs font-semibold px-2 py-1 rounded-lg"
            style={{ background: "rgba(191,254,0,0.1)", color: "#BFFE00" }}>
            Edit Fixture
          </button>
        )}
        {isOrganizer&&<button onClick={() => window.location.href = `/matches/${match.id}`} className="ml-auto text-xs font-semibold" style={{ color: "#BFFE00" }}>Match Centre →</button>}
      </div>
      </div>
      </>
      );
      }
