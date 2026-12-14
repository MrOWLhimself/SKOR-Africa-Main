import SportMatchCentreCard, { matchSport } from './SportMatchCentreCard';
import { sportPublicPresentation } from '@/lib/sportPublicPresentation';
import React from "react";
import { Link } from "react-router-dom";
import { CalendarClock, ChevronRight, MapPin, Shield, Trophy } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import MatchStatusPill from "./MatchStatusPill";
import { isAwardedResult, isWalkover } from "@/lib/footballResults";
import TeamCrest from "./TeamCrest";
import PredictionButton from "@/components/fan/PredictionButton";
import EntityLink from "@/components/navigation/EntityLink";
import { formatMatchDate, getCompetitionName, getMatchHref, getScore, getTeamLogo, getTeamName, normalizeStatus, MATCH_STATUS } from "./matchCentreUtils";

export default function MatchCentreCard({ match, tournamentsById, competitionsById }) {
  if (!sportPublicPresentation(matchSport(match, tournamentsById, competitionsById)).football) return <SportMatchCentreCard match={match} tournamentsById={tournamentsById} competitionsById={competitionsById} />;
  const status = normalizeStatus(match.status);
  const homeName = getTeamName(match, "home");
  const awayName = getTeamName(match, "away");
  const awaitingOfficial=!!match.waug_event_id&&status===MATCH_STATUS.COMPLETED&&!(match.games_result_status==='official'&&match.games_result_published_at);
  const showScore = !awaitingOfficial&&(status === MATCH_STATUS.LIVE || status === MATCH_STATUS.COMPLETED);
  const competitionName = getCompetitionName(match, tournamentsById, competitionsById);
  const competition = competitionsById?.[match.competition_id];
  const tournament = tournamentsById?.[match.tournament_id];

  return (
    <Card className="group overflow-hidden border-border/60 bg-card/80 hover:border-primary/40 transition-all">
      <CardContent className="p-0">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border/60 bg-muted/20">
          <div className="min-w-0 flex items-center gap-2 text-xs text-muted-foreground">
            <Trophy className="w-3.5 h-3.5 shrink-0 text-primary" />
            {match.waug_event_id?<Link to="/waug2026" className="truncate font-medium">{competitionName}</Link>:<EntityLink type="competition" id={competition?.id} slug={competition?.slug} tournamentId={tournament?.id} name={competitionName} className="truncate font-medium">{competitionName}</EntityLink>}
          </div>
          <MatchStatusPill status={status} awarded={isWalkover(match) ? "Walkover" : isAwardedResult(match) ? "Awarded" : ""} />
        </div>

        <div className="p-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <TeamCrest logo={getTeamLogo(match, "home")} name={homeName} />
              <div className="min-w-0">
                {match.waug_event_id?<Link to={`/waug2026/institutions/${match.waug_home_institution_id}`} className="font-heading text-lg leading-tight truncate">{homeName}</Link>:<EntityLink type="team" id={match.home_team_id} clubId={match.home_club_id} name={homeName} className="font-heading text-lg leading-tight truncate">{homeName}</EntityLink>}
                <p className="text-[11px] text-muted-foreground uppercase tracking-wide">Home</p>
              </div>
            </div>

            <div className="text-center min-w-[84px]">
              {showScore ? (
                <div className="font-heading text-3xl leading-none text-foreground">
                  {getScore(match, "home")}<span className="text-muted-foreground px-1">:</span>{getScore(match, "away")}
                </div>
              ) : (
                <div className="font-heading text-xl text-muted-foreground">{awaitingOfficial?'Pending':'VS'}</div>
              )}
              <p className="text-[10px] text-muted-foreground mt-1 uppercase tracking-wide">{match.round || match.stage || match.group_name || "Match"}</p>
            </div>

            <div className="flex items-center justify-end gap-3 min-w-0 text-right">
              <div className="min-w-0">
                {match.waug_event_id?<Link to={`/waug2026/institutions/${match.waug_away_institution_id}`} className="font-heading text-lg leading-tight truncate">{awayName}</Link>:<EntityLink type="team" id={match.away_team_id} clubId={match.away_club_id} name={awayName} className="font-heading text-lg leading-tight truncate">{awayName}</EntityLink>}
                <p className="text-[11px] text-muted-foreground uppercase tracking-wide">Away</p>
              </div>
              <TeamCrest logo={getTeamLogo(match, "away")} name={awayName} />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" />{formatMatchDate(match)}</span>
              {match.venue && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{match.venue}</span>}
              {match.referee_name && <span className="flex items-center gap-1"><Shield className="w-3.5 h-3.5" />{match.referee_name}</span>}
            </div>
            <Link to={getMatchHref(match)} className="inline-flex items-center gap-1 text-primary opacity-80 group-hover:opacity-100 transition-opacity">
              Open Match <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        <div className="px-4 pb-3 flex justify-end"><Link to={match.waug_event_id?`/matches/${match.id}`:`/matches/${match.id}/statistics`} className="text-xs font-semibold text-primary hover:underline">Statistics</Link></div>

        {!match.waug_event_id && match.status && String(match.status).toLowerCase() !== "live" && (
          <div className="px-4 pb-4 flex justify-end">
            <PredictionButton match={match} compact />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
