import SportMatchCentreCard, { matchSport } from './SportMatchCentreCard';
import { sportPublicPresentation } from '@/lib/sportPublicPresentation';
import React from "react";
import { Link } from "react-router-dom";
import { Radio, ArrowUpRight, CalendarClock, CheckCircle2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import EntityLink from "@/components/navigation/EntityLink";
import TeamCrest from "./TeamCrest";
import {
  getCompetitionName,
  getMatchHref,
  getScore,
  getTeamLogo,
  getTeamName,
  normalizeStatus,
  MATCH_STATUS,
} from "./matchCentreUtils";

function formatKickoff(match) {
  const date = match.match_date || match.date || match.kickoff_date || "";
  const time = match.match_time || match.time || match.kickoff_time_only || "";
  if (!date) return null;
  try {
    const dt = time ? new Date(`${date}T${time}`) : new Date(date);
    if (Number.isNaN(dt.getTime())) return date;
    const dateStr = dt.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    const timeStr = time
      ? dt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
      : "";
    return timeStr ? `${dateStr} • ${timeStr}` : dateStr;
  } catch {
    return date;
  }
}

export default function FeaturedLiveMatch({ match, tournamentsById, competitionsById }) {
  if (!match) return null;

  if (!sportPublicPresentation(matchSport(match, tournamentsById, competitionsById)).football) return <SportMatchCentreCard match={match} tournamentsById={tournamentsById} competitionsById={competitionsById} featured />;
  const homeName = getTeamName(match, "home");
  const awayName = getTeamName(match, "away");
  const status = normalizeStatus(match.status);
  const isLive = status === MATCH_STATUS.LIVE;
  const isCompleted = status === MATCH_STATUS.COMPLETED;
  const awaitingOfficial=!!match.waug_event_id&&isCompleted&&!(match.games_result_status==='official'&&match.games_result_published_at);
  const kickoff = formatKickoff(match);
  const competition = competitionsById?.[match.competition_id];
  const tournament = tournamentsById?.[match.tournament_id];
  const competitionName = getCompetitionName(match, tournamentsById, competitionsById);

  const statusBadge = isLive
    ? { icon: <Radio className="w-3.5 h-3.5 animate-pulse" />, label: "Live Now", cls: "border-red-500/30 bg-red-500/10 text-red-300" }
    : isCompleted
    ? { icon: <CheckCircle2 className="w-3.5 h-3.5" />, label: awaitingOfficial?"Awaiting official result":"Full Time", cls: "border-border bg-muted/50 text-muted-foreground" }
    : { icon: <CalendarClock className="w-3.5 h-3.5" />, label: "Upcoming", cls: "border-primary/30 bg-primary/10 text-primary" };

  return (
    <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-[linear-gradient(135deg,#092D1B_0%,#07543A_48%,#087A55_100%)] p-5 shadow-2xl shadow-black/25 sm:p-8">
      <div className="absolute -left-24 -top-28 h-72 w-72 rounded-full bg-[#BFFE00]/10 blur-3xl" />
      <div className="absolute -bottom-24 right-0 h-72 w-72 rounded-full bg-cyan-300/10 blur-3xl" />
      <div className="relative">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
          <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs uppercase tracking-wide mb-4 ${statusBadge.cls}`}>
            {statusBadge.icon} {statusBadge.label}
          </div>
          <h2 className="text-xl font-black sm:text-2xl">
            {match.waug_event_id?<Link to="/waug2026">{competitionName}</Link>:<EntityLink type="competition" id={competition?.id} slug={competition?.slug} tournamentId={tournament?.id} name={competitionName}>{competitionName}</EntityLink>}
          </h2>
          <p className="mt-1 text-xs font-bold uppercase tracking-[.14em] text-white/45">{match.round_name || match.round || match.group_name || match.stage || "Featured match"}</p>
          </div>
          <Link to={getMatchHref(match)} className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-black text-white transition hover:bg-white/15">Open match <ArrowUpRight className="h-4 w-4" /></Link>
        </div>

        <div className="mt-8 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8">
            <div className="text-center">
              <TeamCrest logo={getTeamLogo(match, "home")} name={homeName} size="lg" />
              {match.waug_event_id?<Link to={`/waug2026/institutions/${match.waug_home_institution_id}`} className="mt-3 block truncate text-sm font-black sm:text-xl">{homeName}</Link>:<EntityLink type="team" id={match.home_team_id} clubId={match.home_club_id} name={homeName} className="mt-3 block truncate text-sm font-black sm:text-xl">{homeName}</EntityLink>}
            </div>
            <div className="min-w-[7rem] text-center sm:min-w-[12rem]">
              {!awaitingOfficial&&(isLive || isCompleted) ? (
                <>
                  <div className="font-heading text-5xl leading-none sm:text-7xl">
                    {getScore(match, "home")}<span className="px-2 text-white/35">:</span>{getScore(match, "away")}
                  </div>
                  <p className={`mt-2 text-xs font-black uppercase tracking-widest ${isLive ? "text-red-200" : "text-white/55"}`}>
                    {isLive ? "Live" : "FT"}
                  </p>
                </>
              ) : (
                <>
                  <div className="font-heading text-3xl leading-none text-muted-foreground">{awaitingOfficial?'Pending':'vs'}</div>
                  {kickoff && (
                    <p className="text-xs text-primary mt-2">{match.match_time || match.time || ""}</p>
                  )}
                </>
              )}
            </div>
            <div className="text-center">
              <TeamCrest logo={getTeamLogo(match, "away")} name={awayName} size="lg" />
              {match.waug_event_id?<Link to={`/waug2026/institutions/${match.waug_away_institution_id}`} className="mt-3 block truncate text-sm font-black sm:text-xl">{awayName}</Link>:<EntityLink type="team" id={match.away_team_id} clubId={match.away_club_id} name={awayName} className="mt-3 block truncate text-sm font-black sm:text-xl">{awayName}</EntityLink>}
            </div>
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-white/15 pt-5 text-xs text-white/65 sm:text-sm">
          {kickoff && <span className="inline-flex items-center gap-2"><CalendarClock className="h-4 w-4" />{kickoff}</span>}
          {match.venue && <span className="inline-flex items-center gap-2"><MapPin className="h-4 w-4" />{match.venue}</span>}
        </div>
          <Button asChild className="mt-5 w-full min-h-12 bg-[#BFFE00] font-black text-[#071008] hover:bg-[#D4FF55]">
            <Link to={getMatchHref(match)}>
              {isLive ? "Enter Live Matchday" : isCompleted ? "View Match Report" : "View Matchday"}
            </Link>
          </Button>
      </div>
    </div>
  );
}
