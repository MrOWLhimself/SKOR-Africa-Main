import TeamHeadToHead from '@/components/matchday/TeamHeadToHead';
import FootballDetailReport from '@/components/matchday/FootballDetailReport';
import {isWalkover} from '@/lib/footballResults';
import RecordedMatchAnalysis from "@/components/matchday/RecordedMatchAnalysis";
import MatchObserverAnalysis from "@/components/matchday/MatchObserverAnalysis";
import SportMatchView from '@/components/matchday/SportMatchView';
import { sportPublicPresentation } from '@/lib/sportPublicPresentation';
import { Navigate } from "react-router-dom";
import React, { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import { Activity, BarChart3, ChevronLeft, ClipboardPenLine, ShieldAlert, UsersRound, FileText, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import WaugHonours from "@/components/waug/WaugHonours";
import MatchScoreboard from "@/components/matchday/MatchScoreboard";
import FanMatchJourney from "@/components/fan/FanMatchJourney";
import SharedSportMatchPanel from "@/components/matchday/SharedSportMatchPanel";
import MatchControlBar from "@/components/matchday/MatchControlBar";
import SingleMatchSportControls from "@/components/singlematch/SingleMatchSportControls";
import MatchEventFeed from "@/components/matchday/MatchEventFeed";
import MatchAddEventPanel from "@/components/matchday/MatchAddEventPanel";
import MatchEditPanel from "@/components/matchday/MatchEditPanel";
import MatchLineupTab from "@/components/matchday/MatchLineupTab";
import { matchEditAccess } from "@/lib/permissionEngine";
import PublicMatchDetails from "@/components/matchday/PublicMatchDetails";
import BanterThread from "@/components/banter/BanterThread";
import FanMotmVote from "@/components/matchday/FanMotmVote";
import { MatchHighlights } from "@/components/engagement/EngagementBits";
import MatchResultQueryPanel from "@/components/matchday/MatchResultQueryPanel";
import PostMatchAnalysisEntry from "@/components/matchday/PostMatchAnalysisEntry";
import { usePageMeta } from "@/hooks/usePageMeta";
import MatchBroadcastPanel, { MatchReplayVideoPanel } from "@/components/matchday/MatchBroadcastPanel";
import MatchVideoMoments from "@/components/matchday/MatchVideoMoments";
import OfficialScoresheet from "@/components/matchday/OfficialScoresheet";
import { getPublicTournamentSponsors } from "@/lib/publicCommercialData";
import { subscribeMatchStatistics } from "@/lib/matchStatsService";
import { getPublicPossession } from "@/lib/matchDesk";
import { normalizeOperatorError } from "@/lib/organizerHardening";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";
import { MatchAnalysisPanel } from "@/components/analysis/AnalysisStats";
import MatchOfficials from "@/components/referees/MatchOfficials";
import DeskStationsPanel from "@/components/matchday/DeskStationsPanel";

const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Readable match addresses: /matches/<edition-round-home-vs-away-date>. Old UUID links move to the slug.
export default function MatchDay(){
  const route=useParams();
  const [searchParams]=useSearchParams();
  const raw=searchParams.get('match')||route.matchId;
  const isUuid=UUID_RE.test(raw||'');
  const slugQuery=useQuery({queryKey:['match-public-slug',raw],enabled:!!raw,staleTime:3600000,retry:1,queryFn:async()=>{
    if(isUuid){const {data}=await supabase.from('match_public_slugs').select('slug').eq('match_id',raw).eq('is_current',true).maybeSingle();return {match_id:raw,slug:data?.slug||null,current:true};}
    const {data}=await supabase.rpc('resolve_match_slug',{p_slug:raw});return data||{match_id:raw,slug:null,current:true};}});
  if(raw&&slugQuery.isLoading)return <main className="p-8" role="status">Loading match...</main>;
  const resolved=slugQuery.data;
  const rest=(()=>{const p=new URLSearchParams(searchParams);p.delete('match');const q=p.toString();return q?`?${q}`:'';})();
  if(resolved?.slug&&route.matchId&&(isUuid||!resolved.current)&&resolved.slug!==raw)return <Navigate replace to={`/matches/${encodeURIComponent(resolved.slug)}${rest}`}/>;
  return <MatchDayById matchId={resolved?.match_id||raw} slug={resolved?.slug||null}/>;
}

function MatchDayById({matchId,slug}){
  const query=useQuery({queryKey:['match',matchId],queryFn:async()=>{const rows=await skor.entities.Match.filter({id:matchId});const match=rows[0];if(match&&!match.sport&&match.tournament_id){const tournaments=await skor.entities.Tournament.filter({id:match.tournament_id});return {...match,sport:tournaments[0]?.sport};}return match||null;},enabled:!!matchId,staleTime:15000});
  if(!matchId)return <main className="p-8">No match was selected.</main>;
  if(query.isLoading)return <main className="p-8" role="status">Loading match...</main>;
  if(query.isError||!query.data)return <main className="p-8"><h1 className="text-xl font-bold">Match unavailable</h1><p className="mt-3">This fixture may be awaiting publication.</p><button className="mt-3 min-h-11 underline" onClick={()=>query.refetch()}>Retry</button></main>;
  if (/^(basketball|basketball 3x3|3x3 basketball)$/i.test(String(query.data.sport || "").trim())) return <Navigate replace to={`/basketball/game?id=${encodeURIComponent(matchId)}`} />;
  if (query.data.sport && !sportPublicPresentation(query.data.sport).football) return <SportMatchView match={query.data}/>;
  return <LegacyMatchDay matchIdOverride={matchId} slug={slug}/>;
}

const TABS = ["EVENTS", "LINEUP", "STATS", "BANTER", "MANAGE"];
const TAB_META = {
  EVENTS: { label: "Timeline", icon: Activity },
  LINEUP: { label: "Lineups", icon: UsersRound },
  STATS: { label: "Statistics", icon: BarChart3 },
  BANTER: { label: "Banter", icon: MessageCircle },
  MANAGE: { label: "Match setup", icon: ClipboardPenLine },
};

function LegacyMatchDay({ matchIdOverride = null, slug = null }) {
  const { user } = useAuth();
  const routeParams = useParams();
  const params = new URLSearchParams(window.location.search);
  const matchId = matchIdOverride || params.get("match") || routeParams.matchId;
  const tournamentIdParam = params.get("tournament");
  const viewMode = params.get("view");
  const [activeTab, setActiveTab] = useState("EVENTS");
  const qc = useQueryClient();

  const { data: match, isLoading } = useQuery({
    queryKey: ["match", matchId],
    queryFn: async () => {
      const matches = await skor.entities.Match.filter({ id: matchId });
      return matches[0] || null;
    },
    enabled: !!matchId,
  });
  const tournamentId = tournamentIdParam || match?.tournament_id;
  const { data: singleEvent } = useQuery({
    queryKey: ["matchday-single-event", match?.single_match_event_id],
    queryFn: () => skor.entities.SingleMatchEvent.get(match.single_match_event_id),
    enabled: !!match?.single_match_event_id,
  });
  usePageMeta(match ? {
    title: `${match.home_team_name || 'Home'} vs ${match.away_team_name || 'Away'} | SKOR Africa`,
    description: `${match.home_team_name || 'Home'} vs ${match.away_team_name || 'Away'}${match.match_date ? ` on ${match.match_date}` : ''}. Follow the official score, events, lineups and match statistics on SKOR Africa.`,
    url: `https://skor.africa/matches/${slug || match.id}`,
    type: 'sports_event',
    structuredData: {
      '@context': 'https://schema.org', '@type': 'SportsEvent',
      name: `${match.home_team_name || 'Home'} vs ${match.away_team_name || 'Away'}`,
      startDate: match.match_date ? `${match.match_date}${match.match_time ? `T${match.match_time}:00+01:00` : ''}` : undefined,
      eventStatus: String(match.status || '').toLowerCase() === 'completed' ? 'https://schema.org/EventCompleted' : undefined,
      url: `https://skor.africa/matches/${match.id}`,
      location: match.venue ? { '@type': 'Place', name: match.venue } : undefined,
      subjectOf: match.livestream_link ? { '@type': 'VideoObject', name: `${match.home_team_name || 'Home'} vs ${match.away_team_name || 'Away'} match broadcast`, contentUrl: match.livestream_link, uploadDate: match.match_date || undefined } : undefined,
    },
  } : {});

  const { data: tournament } = useQuery({
    queryKey: ["tournament", tournamentId],
    queryFn: () => skor.entities.Tournament.filter({ id: tournamentId }).then(r => r[0]),
    enabled: !!tournamentId,
  });

  const { data: titleSponsors = [] } = useQuery({
    queryKey: ["match-title-sponsor", tournamentId],
    queryFn: async () => (await getPublicTournamentSponsors(tournamentId)).filter((s) => s.tier === "title"),
    enabled: !!tournamentId,
  });
  const titleSponsor = titleSponsors[0] || null;

  const { data: competitionAccessRows = [] } = useQuery({
    queryKey: ["matchday-competition-access", tournament?.competition_id, user?.email, user?.id],
    queryFn: async () => {
      const [byEmail, byId] = await Promise.all([
        user?.email
          ? skor.entities.CompetitionAccess.filter({ competition_id: tournament.competition_id, email: user.email }, "", 20).catch(() => [])
          : [],
        user?.id
          ? skor.entities.CompetitionAccess.filter({ competition_id: tournament.competition_id, user_id: user.id }, "", 20).catch(() => [])
          : [],
      ]);
      const seen = new Set();
      return [...byEmail, ...byId].filter(r => { if (seen.has(r.id)) return false; seen.add(r.id); return true; });
    },
    enabled: !!tournament?.competition_id && !!(user?.email || user?.id),
  });

  const { data: competition } = useQuery({
    queryKey: ["matchday-competition", tournament?.competition_id],
    queryFn: async () => {
      const all = await skor.entities.Competition.list();
      return all.find(c => c.id === tournament.competition_id) || null;
    },
    enabled: !!tournament?.competition_id,
  });

  const matchPermission = matchEditAccess({ user, tournament, competition, match, competitionAccessRows });
  const { data: sharedAccess } = useQuery({
    queryKey: ["shared-match-access", matchId, user?.id],
    enabled: !!matchId && !!user?.id && !!match?.waug_event_id,
    queryFn: async () => {
      const { data, error } = await skor.supabase.rpc("shared_match_access_v1", { p_match_id: matchId });
      if (error) throw error;
      return data;
    },
    staleTime: 15000,
  });
  const isOrganizer = match?.waug_event_id ? sharedAccess?.can_edit === true : matchPermission.canEdit;

  const canEdit = isOrganizer && match?.status !== "Completed" && !isWalkover(match);
  const isLocked = match?.locked && match?.status === "Completed";

  const { data: playerMatchRecords = [] } = useQuery({
    queryKey: ["match-player-records", matchId],
    queryFn: async () => {
      const { data, error } = await skor.supabase
        .from("player_match_records")
        .select("*")
        .eq("match_id", matchId)
        .order("player_name", { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!matchId && !!isOrganizer && match?.status === "Completed",
  });

  const handleStatusChange = async (newStatus) => {
    try {
      if (newStatus === "Completed") {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["match", matchId] }),
          qc.invalidateQueries({ queryKey: ["tournament-standings-public", tournamentId] }),
          qc.invalidateQueries({ queryKey: ["tournament-matches-public", tournamentId] }),
        ]);

        // V70: Full Time already publishes inside the database transaction.
        // Everything below is non-blocking enrichment and must never hold the result.
        if (!match.waug_event_id && !isWalkover(match)) skor.functions.invoke("publish-match-report-v2", { match_id: match.id }).catch(() => null);
      } else {
        // V70 runtime rule: canonical RPCs own match-state mutations.
        // This callback only refreshes UI and triggers non-blocking notifications.
        qc.invalidateQueries({ queryKey: ["match", matchId] });
        if (newStatus === "Live") {
          toast.success("Match is now LIVE!");
          // The authenticated database notification queue owns kickoff delivery.
        }
      }
    } catch (error) {
      toast.error(normalizeOperatorError(error, "Failed to update match status."));
    }
  };

  if (!matchId) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: "#0D1117" }}>
      <p className="text-muted-foreground">No match ID provided.</p>
    </div>
  );

  if (isLoading || !match) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: "#0D1117" }}>
      <div className="w-8 h-8 border-2 border-white/10 border-t-primary rounded-full animate-spin" />
    </div>
  );

  const isFootball = String(match.sport || tournament?.sport || '').toLowerCase() === 'football';
  const visibleTabs = isOrganizer
    ? TABS
    : viewMode === "result"
      ? ["EVENTS", "LINEUP", "STATS", "BANTER"]
      : TABS.filter(t => t !== "MANAGE");

  if (!isOrganizer && viewMode === "result") {
    return <PublicMatchDetails match={match} tournament={tournament} competition={competition} user={user} />;
  }

  if (viewMode === "scoresheet") {
    if (!isOrganizer) return <div className="min-h-screen grid place-items-center bg-[#0D1117] px-4 text-center text-white"><div><ShieldAlert className="mx-auto h-8 w-8 text-[#BFFE00]"/><h1 className="mt-4 text-2xl font-black">Authorised staff only</h1><p className="mt-2 text-sm text-white/45">The official scoresheet contains operational match information.</p></div></div>;
    return <OfficialScoresheet match={match} tournament={tournament} competition={competition} />;
  }

  return (
    <div className="min-h-screen bg-[#070B08] text-white">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-[38rem] bg-[radial-gradient(circle_at_50%_-15%,rgba(42,196,111,.17),transparent_55%)]" />
      {/* Top bar */}
      <div className="sticky top-0 z-40 border-b border-white/[.06]"
        style={{ background: "rgba(13,17,23,0.95)", backdropFilter: "blur(12px)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <button onClick={() => window.history.back()} className="w-9 h-9 rounded-full flex items-center justify-center"
          style={{ background: "rgba(255,255,255,0.06)" }}>
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="text-center">
          <p className="text-xs font-bold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.4)" }}>
            {viewMode === "result" ? "MATCH DETAILS" : (match.round_name || `Round ${match.round_number || 1}`)}
          </p>
          {tournament && <p className="text-[10px]" style={{ color: "rgba(255,255,255,0.3)" }}>{tournament.name}</p>}
          {match?.single_match_event_id && <a href={`/match/manage?id=${match.single_match_event_id}`} className="text-[10px] text-[#BFFE00]">Single Match setup and sport results</a>}
        </div>
        <span className="w-9 h-9" aria-hidden="true" />
        </div>
      </div>

      <main className="relative mx-auto max-w-7xl px-4 pb-24 pt-5 sm:px-6 sm:pt-8">
      <CommercialSponsorSlot placementKey="match_centre_hero" competitionId={match.competition_id || tournament?.competition_id || null} seasonId={match.season_id || tournament?.season_id || null} tournamentId={match.tournament_id || tournamentId} stageId={match.stage_id || null} matchId={match.id} className="mb-4" />
      <MatchScoreboard match={match} tournament={tournament} titleSponsor={titleSponsor} />
      {!isOrganizer && isFootball && !isWalkover(match) && <FanMatchJourney match={match} />}
      {match.waug_event_id && match.status === "Completed" && <p className="mt-3 text-sm text-white/70" role="status">{match.games_result_status === "official" && match.games_result_published_at ? "Official Games result" : "Provisional result, awaiting Games verification"}</p>}
      <MatchVideoMoments match={match} />
      <CommercialSponsorSlot placementKey="match_centre_inline" competitionId={match.competition_id || tournament?.competition_id || null} seasonId={match.season_id || tournament?.season_id || null} tournamentId={match.tournament_id || tournamentId} stageId={match.stage_id || null} matchId={match.id} className="mt-4" />

      {/* Fan view only: fixture documents. Organisers find documents and gate check-in in Match control below. */}
      {!isOrganizer && user && match.tournament_id && <a href={`/match-documents?match=${encodeURIComponent(match.id)}`} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-[#BFFE00]/30 px-4 py-2 text-xs font-bold text-[#BFFE00]"><FileText className="h-4 w-4"/> Fixture documents</a>}
      <div className="mt-3"><MatchOfficials matchId={match.id} refereeName={match.referee_name} /></div>
      {isOrganizer && isFootball && !match.waug_event_id && match.status !== "Completed" && <div className="mt-3"><DeskStationsPanel matchId={match.id} home={match.home_team_name} away={match.away_team_name} /></div>}

      {isOrganizer && (
        <section className="mt-3 overflow-hidden rounded-2xl border border-[#BFFE00]/20 bg-[#101812]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[.06] px-4 py-3">
            <div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Match control</p><p className="mt-0.5 text-xs text-white/40">Clock, periods, result and penalties</p></div>
            <div className="flex gap-1.5">
              {match.tournament_id && <a href={`/match-documents?match=${encodeURIComponent(match.id)}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white/[.06] px-3 text-[11px] font-bold text-white/80 hover:text-white"><FileText className="h-3.5 w-3.5"/>Documents</a>}
              <a href={`/gate?match=${encodeURIComponent(match.id)}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white/[.06] px-3 text-[11px] font-bold text-white/80 hover:text-white"><ShieldAlert className="h-3.5 w-3.5"/>Gate</a>
            </div>
          </div>
          {singleEvent && String(match.sport || '').toLowerCase() !== 'football'
            ? <div className="p-3"><SingleMatchSportControls event={singleEvent} user={user} /></div>
            : !isFootball ? <SharedSportMatchPanel match={match} canEdit={isOrganizer} />
            : <MatchControlBar match={match} tournamentId={tournamentId} tournament={tournament} onStatusChange={handleStatusChange} />}
        </section>
      )}

      {/* Tab bar */}
      <div className="mt-6 flex overflow-x-auto rounded-2xl border border-white/10 bg-[#0D1310] p-1.5 no-scrollbar">
        {visibleTabs.map(tab => { const TabIcon = TAB_META[tab].icon; return (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`flex min-h-11 flex-1 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold transition ${activeTab === tab ? "bg-[#BFFE00] text-[#071008]" : "text-white/45 hover:bg-white/[.04] hover:text-white"}`}>
            <TabIcon className="h-4 w-4" />{TAB_META[tab].label}
          </button>
        )})}
      </div>

      {!isOrganizer && match?.status !== "Completed" && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-xs text-white/45 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-primary" /> View-only mode. Only authorized competition staff can edit match events, lineups, scores, and status.
        </div>
      )}

      {isWalkover(match)&&<p className="mt-4 rounded-xl border border-white/15 p-4 text-sm">Awarded result, match not played. The score counts in standings. No attacking statistics, player appearances or player awards are recorded.</p>}
      {isFootball&&<TeamHeadToHead match={match}/>}
      {/* Tab content */}
      <div className="pt-5">
        {activeTab === "EVENTS" && !isFootball && <SharedSportMatchPanel match={match} canEdit={false} />}
        {activeTab === "EVENTS" && isFootball && !isWalkover(match) && (
          <div className={isOrganizer ? "grid items-start gap-5 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)]" : "mx-auto max-w-4xl"}>
            {isOrganizer && isFootball && <div className="rounded-3xl border border-white/10 bg-[#0D1310] p-4 sm:p-5"><div className="mb-4"><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Record match action</p><h2 className="mt-1 text-xl font-black">Event controls</h2></div><MatchAddEventPanel match={match} tournamentId={tournamentId} isOrganizer={isOrganizer} canEdit={canEdit} /></div>}
            <div className="rounded-3xl border border-white/10 bg-[#0D1310] p-4 sm:p-5"><div className="mb-4 flex items-end justify-between"><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Match story</p><h2 className="mt-1 text-xl font-black">Live timeline</h2></div>{match.status === "Live" && <span className="rounded-full bg-red-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-red-300">Updating live</span>}</div><MatchEventFeed match={match} tournamentId={tournamentId} isOrganizer={isOrganizer} /><RecordedMatchAnalysis match={match}/></div>
            {match?.status === "Completed" && <MatchResultQueryPanel match={match} isOrganizer={isOrganizer} />}
          </div>
        )}
        {activeTab === "BANTER" && <div className="mb-5 space-y-5"><FanMotmVote matchId={match.id} /><MatchHighlights matchId={match.id} /></div>}
        {activeTab === "BANTER" && match.tournament_id && <BanterThread tournamentId={match.tournament_id} matchId={match.id} homeName={match.home_team_name} awayName={match.away_team_name} status={match.status} />}
        {activeTab === "LINEUP" && (
          <div className="space-y-5">{isOrganizer && <a className="inline-flex rounded-xl border border-[#BFFE00]/30 px-4 py-2 text-xs font-bold text-[#BFFE00]" href={`/competition-operations/lineups?match=${encodeURIComponent(match.id)}`}>Review lineups or enter physical team sheet</a>}<CommercialSponsorSlot placementKey="match_lineup_inline" competitionId={match.competition_id || tournament?.competition_id || null} seasonId={match.season_id || tournament?.season_id || null} tournamentId={match.tournament_id || tournamentId} stageId={match.stage_id || null} matchId={match.id} /><MatchLineupTab match={match} tournamentId={tournamentId} isOrganizer={isOrganizer} /></div>
        )}
        {activeTab === "STATS" && !isWalkover(match) && (
          <div className="space-y-5">
            <CommercialSponsorSlot placementKey="match_statistics_inline" competitionId={match.competition_id || tournament?.competition_id || null} seasonId={match.season_id || tournament?.season_id || null} tournamentId={match.tournament_id || tournamentId} stageId={match.stage_id || null} matchId={match.id} />
            {isFootball ? <><MatchStatsTab match={match} tournamentId={tournamentId} isOrganizer={isOrganizer} /><div className="mt-4"><MatchAnalysisPanel match={match} /></div>{isOrganizer&&<FootballDetailReport matchId={match.id}/>}</> : <SharedSportMatchPanel match={match} />}
            {isOrganizer && match?.status === "Completed" && (
              <PostMatchAnalysisEntry matchId={match.id} players={playerMatchRecords} onSaved={() => {
                qc.invalidateQueries({ queryKey: ["match", match.id] });
                qc.invalidateQueries({ queryKey: ["tp", tournamentId] });
                qc.invalidateQueries({ queryKey: ["match-player-records", match.id] });
              }} />
            )}
          </div>
        )}
        {activeTab === "MANAGE" && isOrganizer && (
          <div className="space-y-5"><MatchBroadcastPanel match={match} /><MatchReplayVideoPanel match={match} /><MatchEditPanel match={match} tournamentId={tournamentId} tournament={tournament} /></div>
        )}
      </div>
      </main>
    </div>
  );
}

// Inline stats tab — unchanged from original
function MatchStatsTab({ match, tournamentId, isOrganizer }) {
  const { data: events = [] } = useQuery({
    queryKey: ["events", match?.id],
    queryFn: () => skor.entities.MatchEvent.filter({ match_id: match.id }, "minute", 200),
    enabled: !!match?.id,
  });
  const qc = useQueryClient();
  const [motm, setMotm] = useState(match?.man_of_match_name || "");
  const [motmSaving, setMotmSaving] = useState(false);
  const [statsPeriod, setStatsPeriod] = useState("all");
  const { data: officialTeamStats = [], isLoading: officialStatsLoading, error: officialStatsError } = useQuery({
    queryKey: ["match-team-stats-public", match?.id],
    queryFn: async () => {
      const { data, error } = await skor.supabase.rpc("get_match_team_stats", { p_match_id: match.id });
      if (error) throw error;
      return data || [];
    },
    enabled: !!match?.id,
    refetchInterval: match?.status === "Live" ? 15000 : false,
  });
  React.useEffect(() => {
    if (!match?.id) return undefined;
    return subscribeMatchStatistics(match.id, () => {
      qc.invalidateQueries({ queryKey: ["match-team-stats-public", match.id] });
    });
  }, [match?.id, qc]);

  const { data: possession } = useQuery({
    queryKey: ["match-possession-public", match?.id],
    queryFn: () => getPublicPossession(match.id),
    enabled: !!match?.id,
    refetchInterval: match?.status === "Live" ? 15000 : false,
    retry: false,
  });
  const possRow = (() => {
    const p = statsPeriod === "all" ? possession : possession?.periods?.[statsPeriod === "first" ? "FIRST_HALF" : "SECOND_HALF"];
    return p?.available ? { label: "Possession", home: p.home_pct, away: p.away_pct, pct: true, official: true } : null;
  })();

  const { data: allPlayers = [] } = useQuery({
    queryKey: ["tp", tournamentId],
    queryFn: () => skor.entities.TournamentPlayer.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const periodEvents = events.filter(event => {
    const minute = Number(event.minute || 0);
    return statsPeriod === "all" || (statsPeriod === "first" ? minute <= 45 : minute > 45);
  });
  const count = (types, teamId) => periodEvents.filter(e => types.includes(e.event_type) && e.team_id === teamId).length;
  const officialHome = officialTeamStats.find(row => String(row.team_id) === String(match.home_team_id));
  const officialAway = officialTeamStats.find(row => String(row.team_id) === String(match.away_team_id));
  const officialCoverage = officialHome?.coverage_level || officialAway?.coverage_level || null;
  const availableStats = new Set([
    ...(officialHome?.coverage?.available || []),
    ...(officialAway?.coverage?.available || []),
  ]);
  const pair = (label, types, columns = []) => {
    const eventHome = count(types, match.home_team_id);
    const eventAway = count(types, match.away_team_id);
    const useStored = statsPeriod === "all" && columns.length === 2;
    return { label, home: useStored && match[columns[0]] != null ? Number(match[columns[0]]) : eventHome, away: useStored && match[columns[1]] != null ? Number(match[columns[1]]) : eventAway };
  };
  const rpcPair = (label, key, fallback) => {
    if (statsPeriod === "all" && officialHome && officialAway && availableStats.has(key)) {
      return { label, home: Number(officialHome[key] ?? 0), away: Number(officialAway[key] ?? 0), official: true };
    }
    return fallback;
  };
  const stats = [
    possRow,
    rpcPair("Goals", "goals", statsPeriod === "all" ? { label: "Goals", home: Number(match.home_score ?? count(["goal","penalty_goal","penalty"], match.home_team_id)), away: Number(match.away_score ?? count(["goal","penalty_goal","penalty"], match.away_team_id)) } : pair("Goals", ["goal","penalty_goal","penalty"])),
    rpcPair("Total shots", "shots", pair("Total shots", ["shot_on_target", "shot_off_target"], ["home_shots", "away_shots"])),
    rpcPair("Shots on target", "shots_on_target", pair("Shots on target", ["shot_on_target"], ["home_shots_on_target", "away_shots_on_target"])),
    pair("Big chances", ["big_chance_created"], ["home_big_chances", "away_big_chances"]),
    rpcPair("Corners", "corners", pair("Corners", ["corner"], ["home_corners", "away_corners"])),
    pair("Completed passes", ["pass_completed"], ["home_completed_passes", "away_completed_passes"]),
    rpcPair("Fouls", "fouls", pair("Fouls", ["foul"], ["home_fouls", "away_fouls"])),
    rpcPair("Offsides", "offsides", pair("Offsides", ["offside"], ["home_offsides", "away_offsides"])),
    rpcPair("Saves", "saves", pair("Saves", ["goalkeeper_save", "penalty_saved"], ["home_saves", "away_saves"])),
    rpcPair("Yellow cards", "yellow_cards", pair("Yellow cards", ["yellow_card"])),
    rpcPair("Red cards", "red_cards", pair("Red cards", ["red_card"])),
    pair("Substitutions", ["sub_on", "substitution"]),
  ].filter(stat => stat && (stat.official || stat.home > 0 || stat.away > 0 || !officialCoverage));

  const saveMOTM = async () => {
    setMotmSaving(true);
    const player = allPlayers.find(p => p.display_name === motm || p.id === motm);
    await skor.entities.Match.update(match.id, {
      man_of_match_name: player?.display_name || motm,
      man_of_match_player_id: player?.id || "",
    });
    qc.invalidateQueries({ queryKey: ["match", match.id] });
    toast.success("Man of the Match saved!");
    setMotmSaving(false);
  };

  return (
    <div className="space-y-5">
      <MatchObserverAnalysis match={match} />
      {/* Match stats */}
      <div className="overflow-hidden rounded-3xl border border-white/10 bg-[#0D1310]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[.06] px-4 py-4 sm:px-6">
          <div><div className="flex flex-wrap items-center gap-2"><p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Performance</p>{officialCoverage && <span className="rounded-full border border-[#BFFE00]/20 bg-[#BFFE00]/10 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-[#BFFE00]">{officialCoverage.replaceAll("_"," ")} data</span>}</div><h2 className="mt-1 text-xl font-black">Full match statistics</h2></div>
          <div className="flex rounded-xl bg-black/20 p-1">{[["all","Total"],["first","1st half"],["second","2nd half"]].map(([value,label]) => <button key={value} onClick={() => setStatsPeriod(value)} className={`rounded-lg px-3 py-2 text-[10px] font-black uppercase tracking-wider ${statsPeriod === value ? "bg-[#BFFE00] text-black" : "text-white/40"}`}>{label}</button>)}</div>
        </div>
        {officialStatsLoading && <div className="px-6 py-4 text-xs text-white/40">Loading official statistics...</div>}
        {officialStatsError && <div className="border-b border-amber-400/15 bg-amber-400/5 px-6 py-4 text-xs text-amber-200">Official statistics could not be loaded. Timeline-derived figures are shown where available.</div>}
        {!officialStatsLoading && !officialStatsError && stats.length === 0 && <div className="px-6 py-8 text-center text-sm text-white/35">No official match statistics have been published yet.</div>}
        <div className="divide-y divide-white/[.05]">
          {stats.map(s => {
            const total = s.home + s.away || 1;
            const homePct = Math.round((s.home / total) * 100);
            return (
              <div key={s.label} className="px-4 py-3.5 sm:px-6">
                <div className="mb-2 flex justify-between text-sm">
                  <span className="font-black text-white">{s.home}{s.pct ? "%" : ""}</span>
                  <span className="font-medium text-white/45">{s.label}{s.pct && possession?.in_possession && statsPeriod === "all" ? <span className="ml-1.5 text-[10px] font-bold text-[#BFFE00]">● {String(possession.in_possession) === String(match.home_team_id) ? match.home_team_name : match.away_team_name} on the ball</span> : null}</span>
                  <span className="font-black text-white">{s.away}{s.pct ? "%" : ""}</span>
                </div>
                <div className="flex h-1.5 rounded-full overflow-hidden gap-0.5">
                  <div style={{ width: `${homePct}%`, background: "#BFFE00" }} className="rounded-full" />
                  <div style={{ width: `${100 - homePct}%`, background: "rgba(255,255,255,0.15)" }} className="rounded-full" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {isOrganizer && <PlayerRatingsPanel match={match} tournamentId={tournamentId} players={allPlayers} />}

      {match.waug_event_id && <><WaugHonours eventId={match.waug_event_id} dark />{isOrganizer && <a className="mt-3 inline-flex min-h-11 items-center text-sm text-[#BFFE00] underline" href="/waug2026/admin/results">Manage Games awards and verification</a>}</>}
      {/* Man of the Match */}
      <div hidden={!!match.waug_event_id} className="rounded-2xl p-4" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.07)" }}>
        <p className="font-heading text-sm tracking-widest mb-3" style={{ color: "rgba(255,255,255,0.5)" }}>MAN OF THE MATCH</p>
        {match.man_of_match_name && !isOrganizer ? (
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full flex items-center justify-center font-heading text-lg"
              style={{ background: "rgba(191,254,0,0.15)", color: "#BFFE00" }}>
              ⭐
            </div>
            <p className="font-heading text-xl text-white">{match.man_of_match_name}</p>
          </div>
        ) : isOrganizer ? (
          <div className="flex gap-2">
            <input
              list="motm-players"
              value={motm}
              onChange={e => setMotm(e.target.value)}
              placeholder="Type a name, or pick from the roster..."
              className="flex-1 bg-secondary border border-border rounded-lg px-3 py-2 text-sm text-foreground"
            />
            <datalist id="motm-players">
              {allPlayers.map(p => (
                <option key={p.id} value={p.display_name}>{p.team_id === match.home_team_id ? match.home_team_name : match.away_team_name}</option>
              ))}
            </datalist>
            <button onClick={saveMOTM} disabled={motmSaving || !motm}
              className="px-4 py-2 rounded-lg font-bold text-sm"
              style={{ background: "#BFFE00", color: "#0D1117", opacity: !motm ? 0.5 : 1 }}>
              {motmSaving ? "..." : "Save"}
            </button>
          </div>
        ) : (
          <p className="text-sm" style={{ color: "rgba(255,255,255,0.3)" }}>Not yet announced</p>
        )}
      </div>

    </div>
  );
}
function PlayerRatingsPanel({match,tournamentId,players}){
  const qc=useQueryClient();
  const eligible=players.filter(p=>[match.home_team_id,match.away_team_id].includes(p.team_id));
  const {data:ratings=[]}=useQuery({queryKey:["player-match-ratings",match.id],queryFn:()=>skor.entities.PlayerMatchRating.filter({match_id:match.id}),enabled:!!match?.id});
  const save=async(p,rating)=>{const n=Number(rating);if(!Number.isFinite(n)||n<1||n>10)return;const old=ratings.find(x=>x.tournament_player_id===p.id);const payload={match_id:match.id,tournament_id:tournamentId,tournament_player_id:p.id,rating:n};if(old)await skor.entities.PlayerMatchRating.update(old.id,payload);else await skor.entities.PlayerMatchRating.create(payload);qc.invalidateQueries({queryKey:["player-match-ratings",match.id]});qc.invalidateQueries({queryKey:["tp",tournamentId]});toast.success(`${p.display_name} rated ${n}`)};
  return <div className="rounded-2xl p-4" style={{background:"#161B22",border:"1px solid rgba(255,255,255,0.07)"}}><p className="font-heading text-sm tracking-widest mb-3" style={{color:"rgba(255,255,255,0.5)"}}>PLAYER RATINGS</p><div className="grid sm:grid-cols-2 gap-2 max-h-72 overflow-auto">{eligible.map(p=>{const r=ratings.find(x=>x.tournament_player_id===p.id);return <div key={p.id} className="flex items-center gap-2 bg-white/5 rounded-xl p-2"><span className="flex-1 text-xs truncate">{p.display_name}</span><input type="number" min="1" max="10" step="0.1" defaultValue={r?.rating||''} onBlur={e=>e.target.value&&save(p,e.target.value)} className="w-20 bg-black/30 rounded-lg px-2 py-1 text-sm" placeholder="1-10"/></div>})}</div></div>
}
