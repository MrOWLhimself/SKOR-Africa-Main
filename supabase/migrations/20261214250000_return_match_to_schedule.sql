-- Organiser action: put a played (or wrongly started) match back on the schedule.
-- Everything the match produced is copied into match_operator_action_log first
-- (action RETURNED_TO_SCHEDULE), then cleared so tables and player stats no longer count it.
create or replace function public.core_return_match_to_schedule_v1(p_match_id text, p_reason text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare m public.matches%rowtype; archive jsonb; n_events int; standings_result jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not (private.can_manage_match(p_match_id) or private.current_user_is_admin()) then raise exception 'Only the competition organiser can return this match to the schedule'; end if;
  if length(trim(coalesce(p_reason,''))) not between 8 and 500 then raise exception 'Give a reason of 8 to 500 characters'; end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if m.waug_event_id is not null then raise exception 'This is a Games fixture: correct it through Games operations'; end if;
  if lower(coalesce(m.result_type,'')) in ('walkover','awarded') then raise exception 'Withdraw the awarded result first'; end if;
  if lower(coalesce(m.status,'')) in ('scheduled','not started','upcoming') then raise exception 'This match is already on the schedule'; end if;

  -- Knockout: unwind the bracket the same way Reopen does (refuses if the next round has kicked off).
  if exists (select 1 from public.knockout_slots where match_id = p_match_id)
     and (lower(coalesce(m.status,'')) in ('completed','finished','ended','full time','full-time','ft','closed') or upper(coalesce(m.match_period,'')) = 'FULL_TIME') then
    perform public.core_reopen_match_v1(p_match_id, gen_random_uuid());
    select * into m from public.matches where id = p_match_id for update;
  end if;

  select jsonb_build_object(
    'match', to_jsonb(m),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.minute, e.created_at) from public.match_events e where e.match_id = p_match_id), '[]'::jsonb),
    'appearance_confirmations', coalesce((select jsonb_agg(to_jsonb(a)) from public.player_appearance_confirmations a where a.match_id = p_match_id), '[]'::jsonb),
    'player_awards', coalesce((select jsonb_agg(to_jsonb(a)) from public.match_player_awards a where a.match_id = p_match_id), '[]'::jsonb),
    'ratings', coalesce((select jsonb_agg(to_jsonb(r)) from public.player_match_ratings r where r.match_id = p_match_id), '[]'::jsonb),
    'possession', coalesce((select jsonb_agg(to_jsonb(s)) from public.match_possession_spells s where s.match_id = p_match_id), '[]'::jsonb)
  ) into archive;
  n_events := jsonb_array_length(archive->'events');

  insert into public.match_operator_action_log(match_id, session_id, actor_id, action, before_value, details)
  values (p_match_id, null, auth.uid(), 'RETURNED_TO_SCHEDULE', archive, jsonb_build_object('reason', trim(p_reason), 'events_removed', n_events));

  delete from public.match_events where match_id = p_match_id;
  delete from public.player_appearance_confirmations where match_id = p_match_id;
  delete from public.match_player_awards where match_id = p_match_id;
  delete from public.player_match_ratings where match_id = p_match_id;
  delete from public.match_possession_spells where match_id = p_match_id;
  update public.knockout_slots set status = 'Scheduled', winner_team_id = null where match_id = p_match_id;

  update public.matches set status = 'Scheduled', match_period = 'Pre-Match', home_score = 0, away_score = 0,
    home_score_90 = null, away_score_90 = null, home_score_et = null, away_score_et = null, extra_time_score = null, half_time_score = null,
    home_score_pens = null, away_score_pens = null, home_penalty_score = null, away_penalty_score = null, went_to_pens = false, penalty_kicks = null,
    match_minute = 0, match_clock_second = 0, match_clock_running = false, match_clock_anchor_at = null, stoppage_time = null,
    actual_kickoff_at = null, first_half_start = null, first_half_end = null, second_half_start = null, second_half_end = null, actual_full_time_at = null,
    man_of_match_name = null, man_of_match_player_id = null, fan_motm_player_id = null,
    result_type = null, result_under_review = false, locked = false, official_verified_lock = false,
    final_score_confirmation_status = 'PENDING', final_score_confirmed_at = null, final_score_confirmed_by = null,
    publication_status = case when publication_status = 'DRAFT' then 'DRAFT' else 'PUBLISHED' end,
    suspension_reason = null, abandonment_minute = null, abandonment_period = null, score_at_abandonment = null,
    updated_at = now()
  where id = p_match_id;

  perform private.rebuild_player_match_records(p_match_id);
  if m.tournament_id is not null then
    perform private.core_refresh_tournament_player_totals_v1(m.tournament_id);
    begin standings_result := public.recalculate_tournament_standings_internal(m.tournament_id, 'return_to_schedule');
    exception when others then standings_result := jsonb_build_object('ok', false, 'reason', sqlerrm); end;
  end if;
  return jsonb_build_object('ok', true, 'match_id', p_match_id, 'status', 'Scheduled', 'events_removed', n_events, 'standings', standings_result);
end $$;
revoke all on function public.core_return_match_to_schedule_v1(text,text) from public, anon;
grant execute on function public.core_return_match_to_schedule_v1(text,text) to authenticated;
