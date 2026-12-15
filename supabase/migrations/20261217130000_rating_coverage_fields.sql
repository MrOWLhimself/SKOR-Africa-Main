-- A3: coverage information next to ratings (additive fields only).
--   get_match_ratings: basic_rating, coverage, minutes_estimated, confidence, completeness
--   athlete_profile matches: cov (coverage_level), est (minutes estimated: no lineup, record built from events)
-- Down: restore get_match_ratings without the new keys; re-apply athlete_profile from 20261216100000.
create or replace function public.get_match_ratings(p_match_id text)
returns jsonb language sql stable security definer set search_path = '' as $function$
 select coalesce(jsonb_agg(jsonb_build_object('player_id',r.tournament_player_id,'player_name',coalesce(tp.display_name,pm.player_name),'team_id',r.team_id,
   'rating',r.final_rating,'mode',r.rating_mode,'eligible',r.eligible,'minutes',r.minutes_played,'position_group',r.position_group,'publication_status',r.publication_status,
   'basic_rating',r.basic_rating,'coverage',pm.coverage_level,'minutes_estimated',coalesce(pm.evidence_source='match_event',false),
   'confidence',pm.rating_confidence,'completeness',pm.data_completeness)
   order by r.final_rating desc nulls last,r.minutes_played desc),'[]'::jsonb)
 from public.player_match_ratings r left join public.tournament_players tp on tp.id=r.tournament_player_id
 left join public.player_match_records pm on pm.match_id=r.match_id and pm.tournament_player_id=r.tournament_player_id
 where r.match_id=p_match_id and r.status='CURRENT';
$function$;

do $mig$
declare d text; d2 text;
begin
  d := pg_get_functiondef('public.athlete_profile(text)'::regprocedure);
  d2 := replace(d, $a$'og', coalesce(own_goals, 0), 'mins', minutes_played,$a$,
    $a$'og', coalesce(own_goals, 0), 'cov', coverage_level, 'est', coalesce(evidence_source = 'match_event', false), 'mins', minutes_played,$a$);
  if d2 = d then raise exception 'athlete_profile did not match the expected text'; end if;
  execute d2;
end $mig$;
