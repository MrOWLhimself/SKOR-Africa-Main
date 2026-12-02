-- Prediction results for fans (congratulations pop-up) and match winners for organisers (to share).

-- Caller's predictions scored recently, newest first.
create or replace function public.skor_my_prediction_results(p_days int default 14)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(x order by x->>'scored_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', f.id, 'match_id', f.match_id, 'tournament_id', f.tournament_id,
      'competition', coalesce(c.name, t.name),
      'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score,
      'picked_home', f.predicted_home_score, 'picked_away', f.predicted_away_score,
      'points', coalesce(f.points_awarded, 0),
      'exact', coalesce(f.actual_payload->'items' @> '[{"key":"exact"}]', false),
      'correct_result', f.predicted_outcome is not null and f.predicted_outcome = f.actual_outcome,
      'scored_at', coalesce(f.scored_at, m.actual_full_time_at, m.updated_at)) x
    from public.fan_predictions f
    join public.matches m on m.id = f.match_id
    left join public.tournaments t on t.id = m.tournament_id
    left join public.competitions c on c.id = t.competition_id
    where auth.uid() is not null and f.user_id = auth.uid()::text and f.pick_format is null
      and coalesce(f.is_settled, false) and coalesce(f.actual_outcome, '') <> 'void'
      and coalesce(f.scored_at, m.actual_full_time_at, m.updated_at) > now() - make_interval(days => greatest(1, least(coalesce(p_days, 14), 60)))
    limit 50) z
$$;

-- Organiser: who called a match right. Names use the public predictor name ("First L.").
create or replace function public.skor_prediction_winners(p_match text)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if auth.uid() is null or not private.can_manage_tournament(m.tournament_id) then raise exception 'Organiser access required' using errcode = '42501'; end if;
  return (with p as (
      select f.*, private.predictor_name(f.user_id) nm,
        coalesce(f.actual_payload->'items' @> '[{"key":"exact"}]', false) is_exact,
        f.predicted_outcome is not null and f.predicted_outcome = f.actual_outcome is_right
      from public.fan_predictions f
      where f.match_id = m.id and f.pick_format is null and coalesce(f.is_settled, false) and coalesce(f.actual_outcome, '') <> 'void')
    select jsonb_build_object(
      'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score, 'date', m.match_date, 'status', m.status),
      'settled', (select count(*) from p),
      'total', (select count(*) from public.fan_predictions f where f.match_id = m.id and f.pick_format is null),
      'exact', coalesce((select jsonb_agg(jsonb_build_object('name', nm, 'points', coalesce(points_awarded, 0), 'pick', predicted_home_score || '-' || predicted_away_score, 'confidence', confidence_level) order by points_awarded desc nulls last, created_at) from p where is_exact), '[]'::jsonb),
      'correct', coalesce((select jsonb_agg(jsonb_build_object('name', nm, 'points', coalesce(points_awarded, 0), 'pick', predicted_home_score || '-' || predicted_away_score) order by points_awarded desc nulls last, created_at) from p where is_right and not is_exact), '[]'::jsonb),
      'top', coalesce((select jsonb_agg(jsonb_build_object('name', nm, 'points', coalesce(points_awarded, 0), 'pick', predicted_home_score || '-' || predicted_away_score) order by points_awarded desc nulls last, created_at) from (select * from p where coalesce(points_awarded, 0) > 0 order by points_awarded desc, created_at limit 10) q), '[]'::jsonb)));
end $$;

revoke all on function public.skor_my_prediction_results(int), public.skor_prediction_winners(text) from public, anon;
grant execute on function public.skor_my_prediction_results(int), public.skor_prediction_winners(text) to authenticated;
