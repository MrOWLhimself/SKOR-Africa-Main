-- A2/A4: lineup after full time and the organiser "Match data" settings.
-- Down: drop function public.skor_record_late_lineup(text,text,text[],text); drop function public.skor_competition_data_settings(text);
--       drop function public.skor_set_competition_data_settings(text,jsonb);

-- Who started, recorded after kick-off (usually at full time) by the match's analyst or an organiser.
-- Uses the normal lineup tables: a submission that is LOCKED after kick-off builds participation (existing trigger),
-- then the match's player records and ratings are rebuilt and an unpublished Team of the Week for its round is refreshed.
create or replace function public.skor_record_late_lineup(p_match_id text, p_team_id text, p_player_ids text[], p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.matches%rowtype; sub uuid; n int; ids text[]; r public.totw_rounds%rowtype; rn int; rated jsonb;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if p_team_id is distinct from m.home_team_id and p_team_id is distinct from m.away_team_id then raise exception 'Team is not playing in this match'; end if;
  if not (private.current_user_is_admin() or private.can_manage_match(p_match_id) or private.phase5_can_referee_write(p_match_id)) then
    raise exception 'Only this match''s analysts and organisers can add a lineup'; end if;
  if m.waug_event_id is not null then raise exception 'Games lineups are managed in the Games desk'; end if;
  if coalesce(m.official_verified_lock, false) and not (private.current_user_is_admin() or private.can_manage_match(p_match_id)) then
    raise exception 'This match is locked. Ask an organiser to add the lineup.'; end if;
  if private.team_has_lineup_v1(p_match_id, p_team_id) then raise exception 'This team already has a lineup for this match'; end if;
  select array_agg(distinct x) into ids from unnest(coalesce(p_player_ids, '{}')) x where nullif(x, '') is not null;
  if coalesce(array_length(ids, 1), 0) = 0 then raise exception 'Tick the players who started'; end if;
  if array_length(ids, 1) > coalesce(private.side_size_for_match(p_match_id), 11) then
    raise exception 'A starting lineup has at most % players', coalesce(private.side_size_for_match(p_match_id), 11); end if;
  if exists (select 1 from unnest(ids) x where not exists (select 1 from public.tournament_players tp where tp.id = x and tp.team_id = p_team_id and tp.tournament_id = m.tournament_id)) then
    raise exception 'Every player must be registered for this team in this competition'; end if;
  insert into public.match_lineup_submissions(match_id, team_id, tournament_id, competition_id, submitted_by, status, submitted_at, change_request_notes)
  values (p_match_id, p_team_id, m.tournament_id, m.competition_id, auth.uid(), 'SUBMITTED', now(), coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Recorded after kick-off from the match desk'))
  on conflict do nothing returning id into sub;
  if sub is null then select id into sub from public.match_lineup_submissions where match_id = p_match_id and team_id = p_team_id order by submitted_at desc limit 1; end if;
  insert into public.match_lineup_players(lineup_id, match_id, team_id, player_id, tournament_player_id, display_name, position, jersey_number, is_starting, is_substitute, is_goalkeeper, order_index, created_by)
  select sub::text, p_match_id, p_team_id, tp.id, tp.id, tp.display_name, tp.position, nullif(tp.jersey_number::text, '')::numeric, true, false,
    coalesce(lower(tp.position) ~ '^(gk|goal)', false), row_number() over (order by tp.jersey_number nulls last) - 1, auth.uid()
  from public.tournament_players tp where tp.id = any(ids);
  get diagnostics n = row_count;
  update public.match_lineup_submissions set status = 'LOCKED', locked_by = auth.uid(), locked_at = now(), updated_at = now() where id = sub;
  perform private.rebuild_player_match_records(p_match_id);
  if lower(coalesce(m.status, '')) in ('completed', 'ft', 'finished', 'ended', 'full_time') then
    rated := public.recalculate_match_ratings(p_match_id, null);
    rn := private.totw_period_no(m);
    select * into r from public.totw_rounds where tournament_id = m.tournament_id and round_no = rn;
    if r.id is not null and r.status <> 'published' then
      begin perform private.totw_generate(m.tournament_id, rn, r.formation, r.status, 48, auth.uid());
      exception when others then raise warning 'totw refresh %: %', r.id, sqlerrm; end;
    end if;
  end if;
  perform private.phase5_audit(p_match_id, 'LATE_LINEUP_RECORDED', null, null, jsonb_build_object('team_id', p_team_id, 'players', ids),
    jsonb_build_object('reason', p_reason, 'submission_id', sub));
  return jsonb_build_object('submission_id', sub, 'players', n, 'ratings', rated);
end $$;
revoke all on function public.skor_record_late_lineup(text, text, text[], text) from public, anon;
grant execute on function public.skor_record_late_lineup(text, text, text[], text) to authenticated;

-- Organiser settings for match data: lineup rule and Team of the Week options in one place.
create or replace function public.skor_competition_data_settings(p_tournament_id text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.tournaments%rowtype;
begin
  if not (private.current_user_is_admin() or private.can_manage_tournament(p_tournament_id)) then raise exception 'Organiser permission required'; end if;
  select * into t from public.tournaments where id = p_tournament_id;
  return jsonb_build_object('require_lineup_to_complete', coalesce((t.matchday_lineup_rules->>'require_lineup_to_complete')::boolean, false),
    'totw_period', coalesce(t.totw_period, 'round'), 'totw_formation', t.totw_formation, 'totw_auto', coalesce(t.totw_auto, false),
    'totw_fan_vote', coalesce((t.matchday_lineup_rules->>'totw_fan_vote')::boolean, true), 'fan_motm_enabled', coalesce(t.fan_motm_enabled, false),
    'players_on_field', coalesce(t.players_on_field, 11), 'assist_coverage', public.skor_assist_coverage(p_tournament_id, now() - interval '28 days'));
end $$;
revoke all on function public.skor_competition_data_settings(text) from public, anon;
grant execute on function public.skor_competition_data_settings(text) to authenticated;

create or replace function public.skor_set_competition_data_settings(p_tournament_id text, p_settings jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f text := nullif(p_settings->>'totw_formation', ''); side int;
begin
  if not (private.current_user_is_admin() or private.can_manage_tournament(p_tournament_id)) then raise exception 'Organiser permission required'; end if;
  if p_settings ? 'totw_period' and p_settings->>'totw_period' not in ('round', 'week') then raise exception 'Group Team of the Week by round or by week'; end if;
  if f is not null then
    select coalesce(players_on_field, 11) into side from public.tournaments where id = p_tournament_id;
    if private.totw_slots(f) is null or ((private.totw_slots(f)->>'GK')::int + (private.totw_slots(f)->>'DEF')::int + (private.totw_slots(f)->>'MID')::int + (private.totw_slots(f)->>'FWD')::int) <> side then
      raise exception 'Choose a formation for % players', side; end if;
  end if;
  update public.tournaments set
    matchday_lineup_rules = coalesce(matchday_lineup_rules, '{}'::jsonb)
      || case when p_settings ? 'require_lineup_to_complete' then jsonb_build_object('require_lineup_to_complete', (p_settings->>'require_lineup_to_complete')::boolean) else '{}'::jsonb end
      || case when p_settings ? 'totw_fan_vote' then jsonb_build_object('totw_fan_vote', (p_settings->>'totw_fan_vote')::boolean) else '{}'::jsonb end,
    totw_period = case when p_settings ? 'totw_period' then p_settings->>'totw_period' else totw_period end,
    totw_formation = case when p_settings ? 'totw_formation' then f else totw_formation end,
    totw_auto = case when p_settings ? 'totw_auto' then (p_settings->>'totw_auto')::boolean else totw_auto end,
    fan_motm_enabled = case when p_settings ? 'fan_motm_enabled' then (p_settings->>'fan_motm_enabled')::boolean else fan_motm_enabled end,
    updated_at = now()
  where id = p_tournament_id;
  return public.skor_competition_data_settings(p_tournament_id);
end $$;
revoke all on function public.skor_set_competition_data_settings(text, jsonb) from public, anon;
grant execute on function public.skor_set_competition_data_settings(text, jsonb) to authenticated;
