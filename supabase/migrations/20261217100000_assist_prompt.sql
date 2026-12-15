-- A1: assist prompt. One rule for assists: the `assist` event is the record that counts (player stats only count
-- assist events); the goal mirrors it in related_player_id and carries metadata.assist_status:
--   'set'     an assist event exists for this goal
--   'none'    the analyst said nobody assisted
--   'skipped' the analyst skipped the question (shows in "Assists to check")
-- Down: drop function public.skor_set_goal_assist(text,text,text,text); drop function public.skor_assists_to_check(text,integer);
--       drop function public.skor_assist_coverage(text,timestamptz);

create or replace function public.skor_set_goal_assist(p_goal_event_id text, p_status text, p_assist_player_id text default null, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.match_events%rowtype; m public.matches%rowtype; st text := lower(coalesce(p_status, '')); old jsonb;
  aid text; apid text; aname text; locked boolean; organiser boolean;
begin
  if st not in ('set', 'none', 'skipped') then raise exception 'Status must be set, none or skipped'; end if;
  select * into g from public.match_events where id = p_goal_event_id for update;
  if not found or g.event_type <> 'goal' then raise exception 'Open-play goal not found'; end if;
  if upper(coalesce(g.metadata->>'goal_type', '')) in ('PENALTY', 'OWN_GOAL') or g.metadata->>'set_piece' = 'direct_free_kick' then
    raise exception 'This goal type does not take an assist'; end if;
  select * into m from public.matches where id = g.match_id;
  organiser := private.current_user_is_admin() or private.can_manage_match(g.match_id);
  locked := coalesce(m.official_verified_lock, false);
  if locked then
    if not organiser then raise exception 'This match is locked. Ask an organiser to change the assist.'; end if;
    if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'Give a reason for changing a locked match'; end if;
  elsif not (organiser or private.phase5_can_referee_write(g.match_id)) then
    raise exception 'Only this match''s analysts and organisers can change assists';
  end if;
  if st = 'set' then
    if p_assist_player_id is null then raise exception 'Choose the player who assisted'; end if;
    -- Lineup participation first, else the registered squad of the scorer's team (matches without a lineup).
    select coalesce(pp.tournament_player_id, pp.player_id, pp.lineup_player_id), pp.display_name into apid, aname
      from public.match_player_participation pp
      where pp.match_id = g.match_id and pp.team_id = g.team_id
        and p_assist_player_id in (pp.tournament_player_id, pp.player_id, pp.lineup_player_id) limit 1;
    if apid is null then
      select tp.id, tp.display_name into apid, aname from public.tournament_players tp
        where tp.id = p_assist_player_id and tp.team_id = g.team_id and tp.tournament_id = m.tournament_id;
    end if;
    if apid is null then raise exception 'The assist must come from a player on the scorer''s team'; end if;
    if apid = g.player_id then raise exception 'The scorer cannot assist their own goal'; end if;
  end if;
  old := to_jsonb(g);
  delete from public.match_events a where a.match_id = g.match_id and a.event_type = 'assist'
    and (a.source_event_id = g.id or a.metadata->>'goal_event_id' = g.id);
  if st = 'set' then
    aid := gen_random_uuid()::text;
    insert into public.match_events(id, match_id, tournament_id, season_id, competition_id, team_id, player_id, player_name, related_player_id, related_player_name,
      event_type, minute, event_second, period, status, created_by, source_system, source_event_id, metadata)
    values (aid, g.match_id, g.tournament_id, g.season_id, g.competition_id, g.team_id, apid, aname, g.player_id, g.player_name,
      'assist', g.minute, g.event_second, g.period, 'approved', auth.uid(), case when locked then 'ORGANIZER_CORRECTION' else 'SKOR_ASSIST_PROMPT' end, g.id,
      jsonb_build_object('goal_event_id', g.id));
  end if;
  update public.match_events set related_player_id = case when st = 'set' then apid end, related_player_name = case when st = 'set' then aname end,
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('assist_status', st),
    correction_reason = coalesce(nullif(trim(coalesce(p_reason, '')), ''), correction_reason), updated_by = auth.uid(), updated_at = now()
  where id = g.id;
  perform private.rebuild_player_match_records(g.match_id);
  perform private.phase5_audit(g.match_id, 'ASSIST_STATUS_SET', g.id, old, (select to_jsonb(e) from public.match_events e where e.id = g.id),
    jsonb_build_object('status', st, 'assist_player_id', apid, 'reason', p_reason, 'locked', locked));
  return jsonb_build_object('goal_id', g.id, 'assist_status', st, 'assist_player_id', apid, 'assist_player_name', aname, 'assist_event_id', aid);
end $$;
revoke all on function public.skor_set_goal_assist(text, text, text, text) from public, anon;
grant execute on function public.skor_set_goal_assist(text, text, text, text) to authenticated;

-- Open-play goals that still need an answer: no assist event and no 'none' mark.
create or replace function public.skor_assists_to_check(p_tournament_id text, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.current_user_is_admin() or private.can_manage_tournament(p_tournament_id)) then raise exception 'Organiser permission required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('goal_id', g.id, 'match_id', m.id, 'match_date', m.match_date, 'minute', g.minute,
      'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score,
      'team_id', g.team_id, 'team_name', case when g.team_id = m.home_team_id then m.home_team_name else m.away_team_name end,
      'scorer_id', g.player_id, 'scorer', g.player_name, 'status', coalesce(g.metadata->>'assist_status', 'unasked'),
      'locked', coalesce(m.official_verified_lock, false)) order by m.match_date desc, g.minute)
    from public.match_events g join public.matches m on m.id = g.match_id
    where m.tournament_id = p_tournament_id and g.event_type = 'goal' and private.event_is_verified(g.status)
      and coalesce(m.match_date, g.created_at::date) >= current_date - greatest(1, least(coalesce(p_days, 30), 365))
      and upper(coalesce(g.metadata->>'goal_type', 'OPEN_PLAY')) not in ('PENALTY', 'OWN_GOAL') and coalesce(g.metadata->>'set_piece', '') <> 'direct_free_kick'
      and coalesce(g.metadata->>'assist_status', '') not in ('none', 'set')
      and not exists (select 1 from public.match_events a where a.match_id = g.match_id and a.event_type = 'assist'
                      and (a.source_event_id = g.id or a.metadata->>'goal_event_id' = g.id
                   or (a.team_id = g.team_id and a.minute is not distinct from g.minute and private.event_is_verified(a.status))))), '[]'::jsonb);
end $$;
revoke all on function public.skor_assists_to_check(text, integer) from public, anon;
grant execute on function public.skor_assists_to_check(text, integer) to authenticated;

-- Share of open-play goals with an answer (assist set or 'none'), for the admin dashboard (target 70%).
create or replace function public.skor_assist_coverage(p_tournament_id text default null, p_since timestamptz default '2026-12-16')
returns jsonb language sql stable security definer set search_path = '' as $$
  with g as (
    select g.id, (coalesce(g.metadata->>'assist_status', '') in ('none', 'set')
      or exists (select 1 from public.match_events a where a.match_id = g.match_id and a.event_type = 'assist'
                 and (a.source_event_id = g.id or a.metadata->>'goal_event_id' = g.id
                   or (a.team_id = g.team_id and a.minute is not distinct from g.minute and private.event_is_verified(a.status))))) answered
    from public.match_events g join public.matches m on m.id = g.match_id
    where g.event_type = 'goal' and g.created_at >= p_since and private.event_is_verified(g.status)
      and (p_tournament_id is null or m.tournament_id = p_tournament_id)
      and upper(coalesce(g.metadata->>'goal_type', 'OPEN_PLAY')) not in ('PENALTY', 'OWN_GOAL') and coalesce(g.metadata->>'set_piece', '') <> 'direct_free_kick')
  select jsonb_build_object('open_play_goals', count(*), 'answered', count(*) filter (where answered),
    'percent', case when count(*) = 0 then null else round(100.0 * count(*) filter (where answered) / count(*), 1) end, 'target', 70, 'since', p_since) from g;
$$;
grant execute on function public.skor_assist_coverage(text, timestamptz) to authenticated;
