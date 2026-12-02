import React from 'react';
import { Link } from 'react-router-dom';
import { publicPlayerPath, publicClubPath, publicCompetitionPath, publicMatchPath, publicSeasonPath, publicTournamentPath } from '@/lib/publicEntityRoutes';

export function entityHref({type,id,slug,profileId,playerId,tournamentId,clubId,clubSlug,competitionId,competitionSlug,seasonId}){
  if(type==='player') return publicPlayerPath({id,slug,public_slug:slug,profile_id:profileId,player_id:playerId});
  if(type==='club') return publicClubPath({id,slug,club_id:clubId||id,club_slug:clubSlug||slug});
  if(type==='team') return publicClubPath({id,team_id:id,club_id:clubId,club_slug:clubSlug});
  if(type==='competition') return publicCompetitionPath({id:competitionId||id,slug:competitionSlug||slug,competition_id:competitionId||id});
  if(type==='match') return publicMatchPath({id});
  if(type==='season') return publicSeasonPath({id:seasonId||id,season_id:seasonId||id,tournament_id:tournamentId},{id:competitionId,slug:competitionSlug});
  // Tournament is retained only as a compatibility fallback for old records without a competition identity.
  if(type==='tournament') return publicTournamentPath({id:tournamentId||id,slug});
  return null;
}

export default function EntityLink({type,id,slug,profileId,playerId,tournamentId,clubId,clubSlug,competitionId,competitionSlug,seasonId,name,children,className='',title,onClick}){
  const href=entityHref({type,id,slug,profileId,playerId,tournamentId,clubId,clubSlug,competitionId,competitionSlug,seasonId});
  if(!href) return <span className={className} title={title}>{children??name}</span>;
  return <Link to={href} onClick={onClick} className={`${className} hover:text-primary hover:underline underline-offset-2`} title={title}>{children??name}</Link>;
}
