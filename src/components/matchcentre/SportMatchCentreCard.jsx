import React from 'react';
import { Link } from 'react-router-dom';
import { sportPublicPresentation, publishedScore } from '@/lib/sportPublicPresentation';
import { resultLabel } from '@/lib/sportPublicDetails';
import { formatMatchDate, getCompetitionName, getMatchHref, getTeamName } from './matchCentreUtils';
import MatchStatusPill from './MatchStatusPill';

export function matchSport(match, tournaments = {}, competitions = {}) {
 const tournament = tournaments[match.tournament_id];
 return match.sport || tournament?.sport || competitions[match.competition_id || tournament?.competition_id]?.sport || 'Football';
}
export default function SportMatchCentreCard({match,tournamentsById={},competitionsById={},featured=false}) {
 const sport=matchSport(match,tournamentsById,competitionsById), p=sportPublicPresentation(sport);
 const show=publishedScore(match), scalar=!['performance','cricket'].includes(p.family);
 const scoreLabel=p.sport==='volleyball'||p.family==='racket'?(p.sport==='squash'?'Games won':'Sets won'):p.family==='board'?'Game points':p.sport==='basketball'?'Points':p.family==='combat'?'Bout score':p.family==='esports'?'Series score':'Score';
 return <article className={`rounded-2xl border border-border bg-card p-5 ${featured?'sm:p-8':''}`}>
  <div className="flex flex-wrap justify-between gap-3"><div><p className="text-xs text-muted-foreground">{getCompetitionName(match,tournamentsById,competitionsById)}</p><p className="mt-1 font-semibold">{sport} · {match.round_name||match.stage||(match.round_number?`Round ${match.round_number}`:p.unit)}</p></div><MatchStatusPill status={match.status}/></div>
  <div className="mt-5 space-y-3">{['home','away'].map(side=><div key={side} className="flex items-center justify-between gap-4"><span className="font-semibold">{getTeamName(match,side)}</span>{show&&scalar&&<strong className="text-2xl">{match[`${side}_score`]}</strong>}</div>)}</div>
  {show&&scalar&&<p className="mt-3 text-xs text-muted-foreground">{scoreLabel}{resultLabel(match)?` · ${resultLabel(match)}`:''}{p.sport==='scrabble'?` · Spread ${Math.abs(Number(match.home_score)-Number(match.away_score))}`:''}</p>}
  <p className="mt-4 text-sm text-muted-foreground">{formatMatchDate(match)}{match.venue?` · ${match.venue}`:''}</p>
  <Link className="mt-5 inline-flex min-h-11 items-center font-semibold text-primary" to={getMatchHref(match)}>View {p.unit.toLowerCase()} {show?'result':'details'} →</Link>
 </article>;
}
