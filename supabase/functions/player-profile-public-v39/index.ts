import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { headers: { ...cors, 'content-type': 'application/json' } });
const bad = (error: string, status = 400) => new Response(JSON.stringify({ success: false, error }), { status, headers: { ...cors, 'content-type': 'application/json' } });
const number = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const body = req.method === 'GET' ? Object.fromEntries(new URL(req.url).searchParams) : await req.json().catch(() => ({}));
    let profile: any = null;
    if (body.slug) {
      const { data } = await db.from('player_profiles').select('id,public_slug,full_name,nickname,primary_position,secondary_position,nationality,age,height,weight,preferred_foot,jersey_number,current_team,photo_url,cover_url,availability,bio,tiktok,instagram,average_rating,verification_status,representation_status,open_to_trials,open_to_transfer,scouting_visibility,profile_completeness,seo_title,seo_description,sport_person_id').eq('public_slug', body.slug).eq('is_public', true).maybeSingle();
      profile = data;
    } else if (body.id) {
      const { data } = await db.from('player_profiles').select('id,public_slug,full_name,nickname,primary_position,secondary_position,nationality,age,height,weight,preferred_foot,jersey_number,current_team,photo_url,cover_url,availability,bio,tiktok,instagram,average_rating,verification_status,representation_status,open_to_trials,open_to_transfer,scouting_visibility,profile_completeness,seo_title,seo_description,sport_person_id').eq('id', body.id).eq('is_public', true).maybeSingle();
      profile = data;
    } else if (body.skor_id) {
      const { data: person } = await db.from('sport_people').select('id').eq('skor_id', body.skor_id).maybeSingle();
      if (person) {
        const { data } = await db.from('player_profiles').select('id,public_slug,full_name,nickname,primary_position,secondary_position,nationality,age,height,weight,preferred_foot,jersey_number,current_team,photo_url,cover_url,availability,bio,tiktok,instagram,average_rating,verification_status,representation_status,open_to_trials,open_to_transfer,scouting_visibility,profile_completeness,seo_title,seo_description,sport_person_id').eq('sport_person_id', person.id).eq('is_public', true).maybeSingle();
        profile = data;
      }
    }
    if (!profile) return bad('Player not found', 404);

    const { data: player } = await db.from('players').select('id,display_name,photo_url,position,date_of_birth,nationality,is_verified').eq('profile_id', profile.id).maybeSingle();
    const [sp, sports, portfolio, reps, careers, movements, externalStats, media, clubs, tournamentPlayers, matchRecords] = await Promise.all([
      profile.sport_person_id ? db.from('sport_people').select('public_code,skor_id,status').eq('id', profile.sport_person_id).maybeSingle() : Promise.resolve({ data: null }),
      db.from('player_sport_profiles').select('primary_role,secondary_role,dominant_side,status,attributes,bio,is_primary,platform_sports(name,slug,category)').eq('player_profile_id', profile.id).eq('status', 'active'),
      db.from('player_portfolio_items').select('id,player_id,player_profile_id,item_type,title,url,thumbnail_url,source_name,source_url,competition_id,tournament_id,club_id,captured_at,is_featured,verification_status,created_at').eq('player_profile_id', profile.id).in('verification_status', ['verified', 'self_reported']).order('is_featured', { ascending: false }).order('created_at', { ascending: false }),
      db.from('player_representatives').select('representative_type,full_name,agency_name,email,phone,website_url,country,is_primary,verification_status').eq('player_profile_id', profile.id),
      db.from('player_careers').select('id,player_id,profile_id,club_id,team_id,competition_id,season_id,tournament_id,club_name,team_name,competition_name,season,season_name,season_year,year_start,year_end,appearances,goals,assists,yellow_cards,red_cards,clean_sheets,motm_awards,source,is_current,description,created_at').eq('profile_id', profile.id).order('year_start', { ascending: false }),
      player?.id ? db.from('club_player_movements').select('id,player_id,from_club_id,to_club_id,from_club_name,to_club_name,movement_type,effective_date,verification_status,verified_at,source_url').eq('player_id', player.id).eq('verification_status', 'verified').order('effective_date', { ascending: false }) : Promise.resolve({ data: [] }),
      db.from('club_external_player_stats').select('id,external_match_id,player_id,player_profile_id,minutes,goals,assists,yellow_cards,red_cards,clean_sheet,extra_stats,verification_status,created_at,club_external_matches(id,opponent_name,played_at,club_score,opponent_score,venue,verification_status)').eq('player_profile_id', profile.id).eq('verification_status', 'verified'),
      player?.id ? db.from('player_medias').select('id,player_id,media_type,url,caption,thumbnail_url,created_at').eq('player_id', player.id).order('created_at', { ascending: false }) : Promise.resolve({ data: [] }),
      player?.id ? db.from('club_squad_memberships').select('club_id,status,joined_at,left_at,clubs(name,slug,logo_url),club_squads(name,age_group,sport_slug)').eq('player_id', player.id).order('joined_at', { ascending: false }) : Promise.resolve({ data: [] }),
      db.from('tournament_players').select('id,tournament_id,season_id,team_id,display_name,position,jersey_number,goals,assists,appearances,yellow_cards,red_cards,own_goals,motm_awards,avg_rating,clean_sheets,goalkeeper_saves,penalties_scored,penalties_missed').eq('profile_id', profile.id),
      db.from('player_match_records').select('id,match_id,tournament_id,competition_id,season_id,team_id,tournament_player_id,profile_id,player_name,is_starter,entered_minute,exited_minute,minutes_played,goals,assists,yellow_cards,red_cards,own_goals,goalkeeper_saves,appearance_confirmed,evidence_source,verification_status,position_played,starts,substitute_appearances,shots,shots_on_target,shots_off_target,shots_blocked,passes_attempted,passes_completed,key_passes,progressive_passes,tackles_attempted,tackles_won,interceptions,clearances,blocks,fouls_committed,fouls_won,penalties_scored,penalties_missed,penalties_saved,goals_conceded,clean_sheet,player_of_match,pass_accuracy,tackle_success,rating,rating_confidence,ground_duels,ground_duels_won,aerial_duels,aerial_duels_won,recoveries,dribbles_attempted,dribbles_completed,coverage_level,created_at').eq('profile_id', profile.id).neq('verification_status', 'disputed').order('created_at', { ascending: false }),
    ]);

    const records = matchRecords.data || [];
    const playerRows = tournamentPlayers.data || [];
    const confirmedRecords = records.filter((row: any) => row.appearance_confirmed);
    const matchIds = [...new Set(confirmedRecords.map((row: any) => row.match_id).filter(Boolean))];
    const playedTournamentIds = new Set(confirmedRecords.map((row: any) => row.tournament_id).filter(Boolean));
    const playedRows = playerRows.filter((row: any) => playedTournamentIds.has(row.tournament_id) || records.some((record: any) => record.tournament_player_id === row.id));
    const tournamentIds = [...new Set(playedRows.map((row: any) => row.tournament_id).filter(Boolean))];
    const teamIds = [...new Set(playerRows.map((row: any) => row.team_id).filter(Boolean))];
    const [matches, tournaments, teams] = await Promise.all([
      matchIds.length ? db.from('matches').select('id,tournament_id,competition_id,season_id,home_team_id,away_team_id,home_team_name,away_team_name,home_score,away_score,status,match_date,match_time,venue,round_name,group_name').in('id', matchIds) : Promise.resolve({ data: [] }),
      tournamentIds.length ? db.from('tournaments').select('id,name,slug,status,start_date,end_date,competition_id,season_id').in('id', tournamentIds) : Promise.resolve({ data: [] }),
      teamIds.length ? db.from('teams').select('id,name,logo_url').in('id', teamIds) : Promise.resolve({ data: [] }),
    ]);
    const matchMap = new Map((matches.data || []).map((row: any) => [row.id, row]));
    const competitionIds = [...new Set((tournaments.data || []).map((row: any) => row.competition_id).filter(Boolean))];
    const { data: competitions = [] } = competitionIds.length ? await db.from('competitions').select('id,name,slug,logo_url').in('id', competitionIds) : { data: [] };
    const competitionMap = new Map((competitions || []).map((row: any) => [row.id, row]));
    const tournamentMap = new Map((tournaments.data || []).map((row: any) => [row.id, { ...row, competition: competitionMap.get(row.competition_id) || null }]));
    const teamMap = new Map((teams.data || []).map((row: any) => [row.id, row]));

    const totals = {
      appearances: new Set(confirmedRecords.map((row: any) => row.match_id)).size,
      starts: confirmedRecords.filter((row: any) => row.is_starter).length,
      substitute_appearances: confirmedRecords.filter((row: any) => !row.is_starter && ['substitution', 'organizer_confirmation'].includes(row.evidence_source)).length,
      unknown_role_appearances: confirmedRecords.filter((row: any) => !row.is_starter && !['substitution', 'organizer_confirmation'].includes(row.evidence_source)).length,
      minutes: confirmedRecords.reduce((sum: number, row: any) => sum + number(row.minutes_played), 0),
      goals: records.reduce((sum: number, row: any) => sum + number(row.goals), 0),
      assists: records.reduce((sum: number, row: any) => sum + number(row.assists), 0),
      yellow_cards: records.reduce((sum: number, row: any) => sum + number(row.yellow_cards), 0),
      red_cards: records.reduce((sum: number, row: any) => sum + number(row.red_cards), 0),
      own_goals: records.reduce((sum: number, row: any) => sum + number(row.own_goals), 0),
      motm_awards: records.filter((row: any) => row.player_of_match).length,
      clean_sheets: records.filter((row: any) => row.clean_sheet).length,
      goalkeeper_saves: records.reduce((sum: number, row: any) => sum + number(row.goalkeeper_saves), 0),
      penalties_scored: records.reduce((sum: number, row: any) => sum + number(row.penalties_scored), 0),
      penalties_missed: records.reduce((sum: number, row: any) => sum + number(row.penalties_missed), 0),
    };
    const sourceQuery = await db.from('player_season_statistics_unified').select('*').eq('profile_id', profile.id).eq('statistics_source', 'official_season_snapshot');
    if (sourceQuery.error) throw sourceQuery.error;
    const sourceSeasons = sourceQuery.data || [];
    for (const season of sourceSeasons) {
      const covered = records.filter((r: any) => r.tournament_id === season.tournament_id);
      totals.motm_awards += number(season.motm_awards) - covered.filter((r: any) => r.player_of_match).length;
      totals.clean_sheets += number(season.clean_sheets) - covered.filter((r: any) => r.clean_sheet).length;
      totals.appearances += number(season.appearances) - new Set(covered.filter((r: any) => r.appearance_confirmed).map((r: any) => r.match_id)).size;
      for (const field of ['goals','assists','yellow_cards','red_cards']) totals[field] += number(season[field]) - covered.reduce((sum: number, r: any) => sum + number(r[field]), 0);
    }
    const verifiedAppearances = confirmedRecords.filter((row: any) => ['verified', 'organizer_confirmed'].includes(row.verification_status)).length;
    const reconstructedAppearances = confirmedRecords.filter((row: any) => row.verification_status === 'reconstructed').length;

    const tournamentBreakdown = playedRows.map((row: any) => ({
      ...row,
      goals: records.filter((record: any) => record.tournament_player_id === row.id).reduce((sum: number, record: any) => sum + number(record.goals), 0),
      assists: records.filter((record: any) => record.tournament_player_id === row.id).reduce((sum: number, record: any) => sum + number(record.assists), 0),
      tournament: tournamentMap.get(row.tournament_id) || null,
      team: teamMap.get(row.team_id) || null,
      appearances: new Set(confirmedRecords.filter((record: any) => record.tournament_player_id === row.id).map((record: any) => record.match_id)).size,
    }));
    for (const row of tournamentBreakdown) {
      const season = sourceSeasons.find((s: any) => s.tournament_id === row.tournament_id);
      if (season) for (const field of ['goals','assists','appearances','yellow_cards','red_cards','motm_awards','clean_sheets']) row[field] = number(season[field]);
    }
    const recentMatches = confirmedRecords.slice(0, 20).map((record: any) => ({ ...record, match: matchMap.get(record.match_id) || null }));
    const safeProfile = {
      id: profile.id, public_slug: profile.public_slug, full_name: profile.full_name, nickname: profile.nickname,
      primary_position: profile.primary_position, secondary_position: profile.secondary_position, nationality: profile.nationality, age: profile.age,
      height: profile.height, weight: profile.weight, preferred_foot: profile.preferred_foot, jersey_number: profile.jersey_number,
      current_team: profile.current_team, photo_url: profile.photo_url, cover_url: profile.cover_url, availability: profile.availability,
      bio: profile.bio, youtube_url: profile.youtube_url, tiktok_url: profile.tiktok, instagram_url: profile.instagram,
      average_rating: profile.average_rating, career_goals: totals.goals, career_assists: totals.assists,
      career_appearances: totals.appearances, verification_status: profile.verification_status,
      representation_status: profile.representation_status, open_to_trials: profile.open_to_trials,
      open_to_transfer: profile.open_to_transfer, scouting_visibility: profile.scouting_visibility,
      profile_completeness: profile.profile_completeness, seo_title: profile.seo_title, seo_description: profile.seo_description,
    };
    return ok({
      profile: safeProfile, player, sport_person: sp.data, sports: sports.data || [], portfolio: portfolio.data || [],
      representatives: reps.data || [], careers: careers.data || [], movements: movements.data || [],
      external_stats: externalStats.data || [], media: media.data || [], club_history: clubs.data || [],
      statistics: { totals, source_seasons: sourceSeasons, verified_appearances: verifiedAppearances, reconstructed_appearances: reconstructedAppearances, tournament_breakdown: tournamentBreakdown, recent_matches: recentMatches },
    });
  } catch (error) {
    return bad(error?.message || String(error), 500);
  }
});
