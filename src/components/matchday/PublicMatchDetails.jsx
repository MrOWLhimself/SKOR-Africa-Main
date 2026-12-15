import {compareMatchEvents} from '@/lib/matchEventPeriods';
import {AwardedResultNotice} from "./MatchAwardPanel";
import {isWalkover} from '@/lib/footballResults';
import { useTeamLogo } from "@/components/team/TeamCrest";
import { isFreeKickGoal } from "@/lib/goalTypes";
import TeamHeadToHead from '@/components/matchday/TeamHeadToHead';
import RecordedMatchAnalysis from "@/components/matchday/RecordedMatchAnalysis";
import MatchObserverAnalysis from "@/components/matchday/MatchObserverAnalysis";
import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPublicPossession } from "@/lib/matchDesk";
import { Link } from "react-router-dom";
import { skor } from "@/api/skorClient";
import MatchLineupTab from "@/components/matchday/MatchLineupTab";
import BanterThread from "@/components/banter/BanterThread";
import FanMotmVote from "@/components/matchday/FanMotmVote";
import FanMatchJourney from "@/components/fan/FanMatchJourney";
import { MatchHighlights, ShareImageButton, SponsorStrip } from "@/components/engagement/EngagementBits";
import { renderResultCard } from "@/lib/shareCards";
import MediaGallery from "@/components/media/MediaGallery";
import {
  ArrowLeft, CalendarDays, ChevronRight, CircleDot, Clock3,
  MapPin, Share2, Star, Trophy,
} from "lucide-react";
import { toast } from "sonner";
import { trackCustomEvent } from "@/components/analytics/AnalyticsTracker";
import usePersistentMatchClock from "@/hooks/usePersistentMatchClock";
import PlayingTimePanel from "@/components/matchday/PlayingTimePanel";
import { collapseRollingSubs } from "@/lib/rollingSubs";
import { useFormatRules } from "@/lib/footballFormats";

const AC = "#BFFE00";
const EVENT_META = {
  goal: { label: "Goal", icon: "⚽", color: AC },
  free_kick_goal: { label: "Free-kick goal", icon: "⚽", color: AC },
  penalty_goal: { label: "Penalty goal", icon: "⚽", color: AC },
  penalty: { label: "Penalty goal", icon: "⚽", color: AC },
  own_goal: { label: "Own goal", icon: "⚽", color: "#ff6577" },
  assist: { label: "Assist", icon: "A", color: "#b58cff" },
  yellow_card: { label: "Yellow card", icon: "■", color: "#ffd84d" },
  red_card: { label: "Red card", icon: "■", color: "#ff4c64" },
  sub_on: { label: "Substitution", icon: "↔", color: "#58d7ff" },
  sub_off: { label: "Substitution", icon: "↔", color: "#58d7ff" },
  substitution: { label: "Substitution", icon: "↔", color: "#58d7ff" },
  foul: { label: "Foul", icon: "!", color: "#ffad4d" },
  corner: { label: "Corner", icon: "⚑", color: "#fff" },
};

function initials(name = "") {
  return name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "SK";
}

function TeamMark({ id, name, logo: given, side = "home" }) {
  const logo = useTeamLogo(id, given)?.logo || null;
  return (
    <div className={`flex items-center gap-4 min-w-0 ${side === "home" ? "justify-end text-right" : "justify-start"}`}>
      {side === "home" && <TeamName name={name} />}
      <div className="relative shrink-0">
        <div className="absolute -inset-2 rounded-full opacity-40 blur-xl" style={{ background: AC }} />
        <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full border border-white/15 bg-[#151c24] p-2 flex items-center justify-center overflow-hidden shadow-2xl">
          {logo ? <img src={logo} alt="" className="w-full h-full object-contain rounded-full" /> : <span className="font-heading text-2xl text-primary">{initials(name)}</span>}
        </div>
      </div>
      {side !== "home" && <TeamName name={name} />}
    </div>
  );
}

function TeamName({ name }) {
  return <p className="hidden sm:block font-heading text-2xl lg:text-3xl tracking-wide text-white max-w-[220px] leading-none">{name}</p>;
}

function MatchHero({ match, tournament }) {
  const clock = usePersistentMatchClock(match);
  const status = String(match.status || "").toLowerCase();
  const done = ["completed", "finished", "full-time", "ft"].includes(status);
  const live = status === "live";
  const date = match.match_date ? new Date(match.match_date) : null;
  const homePens = match.home_penalty_score ?? match.home_score_pens;
  const awayPens = match.away_penalty_score ?? match.away_score_pens;
  return (
    <section className="relative overflow-hidden border-b border-white/[0.07]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(191,254,0,0.11),transparent_33%),linear-gradient(180deg,#101925_0%,#0b1118_100%)]" />
      <div className="absolute inset-0 opacity-[0.08]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.08) 1px,transparent 1px)", backgroundSize: "38px 38px" }} />
      <div className="relative max-w-7xl mx-auto px-4 sm:px-7 pt-8 pb-7">
        <div className="flex justify-center mb-6">
          <span className="inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-[10px] font-black tracking-[.18em] uppercase" style={{ borderColor: live ? "rgba(255,80,96,.45)" : "rgba(191,254,0,.35)", background: live ? "rgba(255,80,96,.1)" : "rgba(191,254,0,.07)", color: live ? "#ff6475" : AC }}>
            {live && <CircleDot className="w-3 h-3" />}{live ? `Live · ${clock.minute}:${String(clock.second).padStart(2, "0")}` : done ? (isWalkover(match) ? "Awarded walkover" : "Full Time") : "Upcoming"}
          </span>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8">
          <TeamMark id={match.home_team_id} name={match.home_team_name} logo={match.home_team_logo || match.home_logo_url} side="home" />
          <div className="text-center min-w-[118px] sm:min-w-[170px]">
            <div className="font-heading text-[56px] sm:text-[82px] tracking-tight leading-[.85] text-white drop-shadow-2xl">
              {done || live ? <>{match.home_score ?? 0}<span className="text-white/25 px-2">-</span>{match.away_score ?? 0}</> : <span className="text-white/30 text-5xl">VS</span>}
            </div>
            {homePens != null && awayPens != null && <p className="mt-3 text-[11px] font-black uppercase tracking-[.16em] text-primary">{homePens}–{awayPens} on penalties</p>}
            <p className="sm:hidden mt-4 text-[11px] leading-tight font-bold text-white/80">{match.home_team_name}<span className="text-primary mx-2">vs</span>{match.away_team_name}</p>
          </div>
          <TeamMark id={match.away_team_id} name={match.away_team_name} logo={match.away_team_logo || match.away_logo_url} side="away" />
        </div>
        <div className="mt-7 flex justify-center gap-x-5 gap-y-2 flex-wrap text-[11px] text-white/45">
          {match.venue && <span className="inline-flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-primary" />{match.venue}</span>}
          {tournament?.name && <span className="inline-flex items-center gap-1.5"><Trophy className="w-3.5 h-3.5 text-primary" />{tournament.name}</span>}
          {date && !Number.isNaN(date.getTime()) && <span className="inline-flex items-center gap-1.5"><CalendarDays className="w-3.5 h-3.5 text-primary" />{date.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}</span>}
          {match.match_time && <span className="inline-flex items-center gap-1.5"><Clock3 className="w-3.5 h-3.5 text-primary" />{String(match.match_time).slice(0, 5)}</span>}
        </div>
      </div>
    </section>
  );
}

function EventCard({ event, side }) {
  if (event.event_type === "substitutions_summary") {
    return (
      <div className={`flex ${side === "home" ? "justify-start" : "justify-end"}`}>
        <div className={`w-[92%] sm:w-[86%] rounded-xl border border-white/[0.07] bg-white/[0.035] px-3.5 py-3 flex items-center gap-3 ${side === "away" ? "flex-row-reverse text-right" : ""}`}>
          <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-sm font-black" style={{ color: "#58d7ff", background: "#58d7ff12", border: "1px solid #58d7ff25" }}>↔</div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white truncate">Substitutions ({event.summary_count})</p>
            <p className="text-[9px] uppercase tracking-[.13em] font-black mt-0.5" style={{ color: "#58d7ff" }}>Rolling subs · see playing time</p>
          </div>
        </div>
      </div>
    );
  }
  const meta = EVENT_META[isFreeKickGoal(event) ? "free_kick_goal" : event.event_type] || { label: String(event.event_type || "Update").replaceAll("_", " "), icon: "•", color: "#fff" };
  return (
    <div className={`flex ${side === "home" ? "justify-start" : "justify-end"}`}>
      <div className={`w-[92%] sm:w-[86%] rounded-xl border border-white/[0.07] bg-white/[0.035] px-3.5 py-3 flex items-center gap-3 ${side === "away" ? "flex-row-reverse text-right" : ""}`}>
        <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-sm font-black" style={{ color: meta.color, background: `${meta.color}12`, border: `1px solid ${meta.color}25` }}>{meta.icon}</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white truncate">{event.event_type==='substitution'?'In: ':''}{event.player_name || event.scorer_name || event.team_name || "Match update"}</p>
          <p className="text-[9px] uppercase tracking-[.13em] font-black mt-0.5" style={{ color: meta.color }}>{meta.label}</p>
          {event.related_player_name && <p className="text-[10px] text-white/35 mt-0.5">{event.event_type==='substitution'?'Out: ':''}{event.related_player_name}</p>}
        </div>
      </div>
    </div>
  );
}

// Penalty shootout result under the timeline. Kick-by-kick rows appear when the organiser recorded them.
function ShootoutPanel({ match }) {
  const hp = match.home_penalty_score ?? match.home_score_pens, ap = match.away_penalty_score ?? match.away_score_pens;
  const has = hp != null && ap != null && !(Number(hp) === 0 && Number(ap) === 0);
  const { data: kicks } = useQuery({
    queryKey: ["shootout-kicks", match.id],
    enabled: has,
    staleTime: 60000,
    retry: false,
    queryFn: async () => { const { data, error } = await skor.supabase.rpc("skor_shootout_kicks", { p_match: String(match.id) }); if (error) return null; return data; },
  });
  if (!has) return null;
  const winner = Number(hp) > Number(ap) ? match.home_team_name : match.away_team_name;
  const home = kicks?.home || [], away = kicks?.away || [];
  const rows = Math.max(home.length, away.length);
  const Mark = ({ k }) => !k ? <span className="text-white/20">·</span> : k.scored ? <span className="grid h-6 w-6 place-items-center rounded-full bg-[#BFFE00] text-[11px] font-black text-black">✓</span> : <span className="grid h-6 w-6 place-items-center rounded-full bg-red-500/80 text-[11px] font-black text-white">✕</span>;
  return (
    <div className="mt-5 overflow-hidden rounded-2xl border border-[#BFFE00]/25 bg-[#111923]/85">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-4 sm:px-5">
        <div><p className="font-heading text-xl tracking-wide">PENALTY SHOOTOUT</p><p className="mt-1 text-[11px] text-white/45">{winner} win on penalties</p></div>
        <p className="font-heading text-3xl text-[#BFFE00]">{hp} – {ap}</p>
      </div>
      {rows > 0 && (
        <div className="divide-y divide-white/[0.05] px-3 py-2 sm:px-5">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="grid grid-cols-[1fr_auto_32px_auto_1fr] items-center gap-2 py-2 text-sm">
              <p className="truncate text-right text-white/80">{home[i]?.name || (home[i] ? "Kick " + (i + 1) : "")}</p>
              <Mark k={home[i]} />
              <p className="text-center text-[10px] font-black text-white/35">{i + 1}</p>
              <Mark k={away[i]} />
              <p className="truncate text-white/80">{away[i]?.name || (away[i] ? "Kick " + (i + 1) : "")}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EventsTimeline({ match, events: rawEvents, rolling = false }) {
  const [filter, setFilter] = useState("all");
  const events = useMemo(() => (rolling ? collapseRollingSubs(rawEvents) : rawEvents), [rolling, rawEvents]);
  const filtered = events.filter((e) => {
    if (filter === "goals") return ["goal", "penalty_goal", "penalty", "own_goal"].includes(e.event_type);
    if (filter === "cards") return ["yellow_card", "red_card"].includes(e.event_type);
    return true;
  });
  const sorted = [...filtered].sort(compareMatchEvents(match || {}));
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#111923]/85 overflow-hidden shadow-[0_18px_60px_rgba(0,0,0,.22)]">
      <div className="px-4 sm:px-5 py-4 flex items-center justify-between gap-3 flex-wrap border-b border-white/[0.07]">
        <div><p className="font-heading text-xl tracking-wide">MATCH EVENTS</p><p className="text-[10px] text-white/35 mt-1">The official match story, event by event.</p></div>
        <div className="flex gap-1.5 p-1 rounded-xl bg-black/20">
          {[['all','All events'],['goals','Goals'],['cards','Cards']].map(([id,label]) => <button key={id} onClick={() => setFilter(id)} className="px-3 py-1.5 rounded-lg text-[9px] uppercase tracking-wider font-black transition" style={{ background: filter === id ? AC : "transparent", color: filter === id ? "#0b1016" : "rgba(255,255,255,.45)" }}>{label}</button>)}
        </div>
      </div>
      <div className="grid grid-cols-[1fr_44px_1fr] sm:grid-cols-[1fr_58px_1fr] px-3 sm:px-5 py-4 gap-x-2 relative">
        <div className="col-span-3 grid grid-cols-[1fr_44px_1fr] sm:grid-cols-[1fr_58px_1fr] mb-3 text-[10px] font-black uppercase tracking-[.12em]">
          <p className="text-primary truncate">{match.home_team_name}</p><span /><p className="text-primary text-right truncate">{match.away_team_name}</p>
        </div>
        {sorted.length === 0 ? <div className="col-span-3 text-center py-14 text-white/35 text-sm">No approved match events have been published yet.</div> : sorted.map((event) => {
          const home = event.team_id === match.home_team_id;
          return <React.Fragment key={event.id}>
            <div className="py-1.5">{home && <EventCard event={event} side="home" />}</div>
            <div className="relative flex justify-center py-1.5">
              <div className="absolute top-0 bottom-0 w-px bg-white/[0.08]" />
              <div className="relative z-10 h-9 min-w-9 px-1 rounded-full border border-primary/35 bg-[#0d141b] flex items-center justify-center font-heading text-xs text-primary">{event.minute ? `${event.minute}'` : "•"}</div>
            </div>
            <div className="py-1.5">{!home && <EventCard event={event} side="away" />}</div>
          </React.Fragment>;
        })}
      </div>
    </div>
  );
}

function StatRow({ label, home, away, suffix = "" }) {
  const total = Number(home || 0) + Number(away || 0);
  const hp = total ? Math.round((Number(home || 0) / total) * 100) : 50;
  return <div className="py-2.5">
    <div className="grid grid-cols-[40px_1fr_40px] items-center text-[11px]"><b>{home ?? 0}{suffix}</b><span className="text-center text-white/45">{label}</span><b className="text-right">{away ?? 0}{suffix}</b></div>
    <div className="grid grid-cols-2 gap-1 mt-1.5"><div className="h-1 bg-white/10 rounded-full overflow-hidden flex justify-end"><div className="h-full bg-white/70 rounded-full" style={{ width: `${hp}%` }} /></div><div className="h-1 bg-white/10 rounded-full overflow-hidden"><div className="h-full rounded-full" style={{ width: `${100-hp}%`, background: AC }} /></div></div>
  </div>;
}

function StatsSidebar({ match, events, tournamentId }) {
  const { data: poss } = useQuery({ queryKey: ["match-possession-public", match.id], queryFn: () => getPublicPossession(match.id), enabled: !!match.id, refetchInterval: match.status === "Live" ? 15000 : false, retry: false });
  const { data: players = [] } = useQuery({ queryKey: ["public-match-players", tournamentId], queryFn: () => skor.entities.TournamentPlayer.filter({ tournament_id: tournamentId }), enabled: !!tournamentId });
  if(isWalkover(match))return <p className="rounded-2xl border border-white/10 p-4 text-sm text-white/65">Match not played. The awarded score counts in standings, with no attacking statistics or player appearances.</p>;
  const count = (types, teamId) => events.filter((e) => types.includes(e.event_type) && e.team_id === teamId).length;
  const stats = [
    ["Goals", match.home_score ?? count(["goal","penalty_goal","penalty"], match.home_team_id), match.away_score ?? count(["goal","penalty_goal","penalty"], match.away_team_id)],
    ["Yellow cards", count(["yellow_card"], match.home_team_id), count(["yellow_card"], match.away_team_id)],
    ["Red cards", count(["red_card"], match.home_team_id), count(["red_card"], match.away_team_id)],
    ["Substitutions", count(["sub_on","substitution"], match.home_team_id), count(["sub_on","substitution"], match.away_team_id)],
    ["Fouls", count(["foul"], match.home_team_id), count(["foul"], match.away_team_id)],
    ["Shots", count(["shot","shot_off_target","shot_on_target","goal","penalty_goal"], match.home_team_id), count(["shot","shot_off_target","shot_on_target","goal","penalty_goal"], match.away_team_id)],
    ["Shots on target", count(["shot_on_target","goal","penalty_goal"], match.home_team_id), count(["shot_on_target","goal","penalty_goal"], match.away_team_id)],
    ["Corners", count(["corner"], match.home_team_id), count(["corner"], match.away_team_id)],
    ["Offsides", count(["offside"], match.home_team_id), count(["offside"], match.away_team_id)],
    ["Saves", count(["save","goalkeeper_save"], match.home_team_id), count(["save","goalkeeper_save"], match.away_team_id)],
  ];
  const motm = players.find((p) => p.id === match.man_of_match_player_id) || players.find((p) => p.display_name === match.man_of_match_name);
  return <div className="space-y-4">
    <div className="rounded-2xl border border-white/[0.08] bg-[#111923]/85 p-4">
      <p className="font-heading text-xl mb-3">MATCH STATS</p>
      <div className="flex justify-between text-[9px] uppercase tracking-wider font-black mb-1"><span className="text-primary truncate max-w-[42%]">{match.home_team_name}</span><span className="text-primary truncate max-w-[42%] text-right">{match.away_team_name}</span></div>
      {poss?.available && <StatRow label="Possession" home={poss.home_pct} away={poss.away_pct} suffix="%" />}
      {stats.map(([label,h,a]) => <StatRow key={label} label={label} home={h} away={a} />)}
      <p className="mt-3 text-[9px] text-white/25 leading-relaxed">Stats shown here are calculated from recorded SKOR match events. Metrics not recorded by officials are not invented.</p>
    </div>
    <div className="rounded-2xl border border-primary/20 bg-[linear-gradient(145deg,rgba(191,254,0,.08),rgba(255,255,255,.025))] p-4">
      <div className="flex items-center gap-2 text-primary mb-3"><Star className="w-4 h-4" fill="currentColor" /><p className="text-[10px] uppercase tracking-[.15em] font-black">Player of the Match</p></div>
      {match.man_of_match_name ? <>
        <div className="flex items-center gap-3">
          <div className="w-14 h-14 rounded-full border border-primary/50 bg-black/20 overflow-hidden flex items-center justify-center">{motm?.photo_url ? <img src={motm.photo_url} alt="" className="w-full h-full object-cover" /> : <span className="font-heading text-xl text-primary">{initials(match.man_of_match_name)}</span>}</div>
          <div><p className="font-heading text-2xl leading-none">{match.man_of_match_name}</p><p className="text-[10px] text-white/40 mt-1">Official match award</p></div>
        </div>
        {motm && <Link to={`/player?id=${motm.player_profile_id || motm.id}`} className="mt-4 h-10 rounded-xl border border-primary/35 flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-wider text-primary hover:bg-primary/10">View player profile <ChevronRight className="w-3 h-3" /></Link>}
      </> : <p className="text-sm text-white/35">Not yet announced.</p>}
    </div>
  </div>;
}

export default function PublicMatchDetails({ match, tournament, competition, user }) {
  const [tab, setTab] = useState(() => { try { return new URLSearchParams(window.location.search).get("tab") === "fan" ? "FAN ZONE" : "EVENTS"; } catch { return "EVENTS"; } });
  const tournamentId = match.tournament_id || tournament?.id;
  const { data: formatRules } = useFormatRules(tournamentId);
  const rolling = formatRules?.sub_mode === "rolling" && !formatRules?.legacy;
  const { data: events = [] } = useQuery({
    queryKey: ["public-match-detail-events", match.id],
    queryFn: () => skor.entities.MatchEvent.filter({ match_id: match.id }, "minute", 300),
    enabled: !!match.id,
  });
  const approved = useMemo(() => {
    const publishedStatuses = new Set(["approved", "confirmed", "verified", "published"]);
    return events.filter((e) => !e.status || publishedStatuses.has(String(e.status).toLowerCase()));
  }, [events]);
  const share = async () => {
    const url = `${window.location.origin}/matches/${encodeURIComponent(match.id)}?view=result`;
    trackCustomEvent("match_share", { entity_type: "match", entity_id: match.id, tournament_id: tournamentId || null, competition_id: competition?.id || null });
    if (navigator.share) { try { await navigator.share({ title: `${match.home_team_name} ${match.home_score ?? ""}-${match.away_score ?? ""} ${match.away_team_name}`, url }); return; } catch (error) { console.warn('[SKOR recovery] src/components/matchday/PublicMatchDetails.jsx', error); } }
    await navigator.clipboard?.writeText(url); toast.success("Match link copied");
  };
  const tabs = ["EVENTS", "LINEUP", "STATS", "FAN ZONE"];
  return <div className="min-h-screen bg-[#090f15] text-white pb-16">
    <div className="sticky top-0 z-50 h-14 border-b border-white/[0.06] bg-[#090d12]/95 backdrop-blur-xl">
      <div className="max-w-7xl h-full mx-auto px-4 flex items-center justify-between">
        <button onClick={() => window.history.back()} className="w-9 h-9 rounded-full bg-white/[0.05] flex items-center justify-center hover:bg-white/[0.09]"><ArrowLeft className="w-4 h-4" /></button>
        <div className="text-center"><p className="text-[9px] uppercase tracking-[.18em] font-black text-primary">Match Details</p><p className="text-[10px] text-white/35 max-w-[190px] truncate">{competition?.name || tournament?.name || "SKOR Africa"}</p></div>
        <button onClick={share} className="w-9 h-9 rounded-full bg-white/[0.05] flex items-center justify-center hover:bg-white/[0.09]"><Share2 className="w-4 h-4" /></button>
      </div>
    </div>
    <MatchHero match={match} tournament={tournament} />
    <AwardedResultNotice match={match}/>
    <div className="sticky top-14 z-40 border-b border-white/[0.07] bg-[#0b1118]/95 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-3 flex overflow-x-auto no-scrollbar">
        {tabs.map((t) => <button key={t} onClick={() => setTab(t)} className="px-4 sm:px-6 py-3.5 text-[10px] font-black tracking-[.13em] whitespace-nowrap border-b-2 transition" style={{ color: tab === t ? AC : "rgba(255,255,255,.4)", borderColor: tab === t ? AC : "transparent" }}>{t}</button>)}
      </div>
    </div>
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <TeamHeadToHead match={match}/>
      {tab === "EVENTS" && <div className="grid lg:grid-cols-[minmax(0,1fr)_330px] gap-5"><div><div className="mb-5 flex flex-wrap items-center gap-2">{/completed|finished|ft|ended/i.test(match.status || "") && <ShareImageButton label="Share result image" render={() => renderResultCard({ competition: tournament?.name || competition?.name, round: match.round_name, home: match.home_team_name, away: match.away_team_name, homeScore: match.home_score, awayScore: match.away_score, status: match.awarded_decision ? 'AWARDED RESULT' : 'FULL TIME', goals: match.awarded_decision ? [] : approved.filter((e) => /goal/i.test(e.event_type || "") && !/shootout|miss/i.test(e.event_type || "")).map((e) => ({ side: /own/i.test(e.event_type || "") ? (e.team_id === match.home_team_id ? "away" : "home") : (e.team_id === match.home_team_id ? "home" : "away"), player: e.player_name, minute: e.minute })) })} title={`${match.home_team_name} ${match.home_score}-${match.away_score} ${match.away_team_name}`} url={`${window.location.origin}/matches/${encodeURIComponent(match.id)}?view=result`} filename="result.png" />}<SponsorStrip tournamentId={tournamentId} feature="fan_motm" /></div><div className="mb-5"><FanMatchJourney match={match} /></div><div className="mb-5"><FanMotmVote matchId={match.id} /></div><div className="mb-5"><MatchHighlights matchId={match.id} events={approved} /></div><EventsTimeline match={match} events={approved} rolling={rolling} />{rolling && <PlayingTimePanel match={match} nowSecond={((Number(match.match_minute) || 0) * 60) + (Number(match.match_clock_second) || 0)} />}<ShootoutPanel match={match} /><RecordedMatchAnalysis match={match}/></div><StatsSidebar match={match} events={approved} tournamentId={tournamentId} /></div>}
      {tab === "LINEUP" && <div className="max-w-4xl mx-auto"><MatchLineupTab match={match} tournamentId={tournamentId} isOrganizer={false} /></div>}
      {tab === "STATS" && <div className="mx-auto max-w-5xl"><StatsSidebar match={match} events={approved} tournamentId={tournamentId} /><MatchObserverAnalysis match={match}/></div>}
      {tab === "FAN ZONE" && <div className="max-w-3xl mx-auto space-y-5"><FanMotmVote matchId={match.id} /><BanterThread tournamentId={tournamentId} matchId={match.id} homeName={match.home_team_name} awayName={match.away_team_name} status={match.status} /></div>}
      <MediaGallery className="mt-6" matchId={match.id} title="Match gallery" />
    </main>
  </div>;
}
