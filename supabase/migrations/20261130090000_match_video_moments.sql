-- v327: full-match video with clickable key moments (first step towards SKOR Vision).
-- The video tables existed (match_video_sources, match_video_sync_points) but no screen used them for fans and the
-- timeline was staff-only. Organisers now give one YouTube link plus where kick-off and the second half start in the
-- video; every goal, card and penalty becomes a moment fans can tap to jump to (a few seconds early to show the build-up).
-- Safe to re-run.

-- Organiser: save (or remove) the full-match video for a match.
create or replace function public.skor_set_match_video(p_match_id text, p_url text, p_kickoff_seconds integer default 0,
  p_second_half_seconds integer default null, p_title text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare src public.match_video_sources%rowtype; m public.matches%rowtype; half int;
begin
  if auth.uid() is null then raise exception 'Sign in to manage match video'; end if;
  if not (coalesce(private.phase6_can_analyse_match(p_match_id), false) or coalesce(private.current_user_is_admin(), false)) then
    raise exception 'Only the organiser or match staff can add video to this match';
  end if;
  select * into m from public.matches where id = p_match_id;
  if not found then raise exception 'Match not found'; end if;

  if coalesce(trim(p_url), '') = '' then
    update public.match_video_sources set is_enabled = false, is_primary = false, updated_at = now(), updated_by = auth.uid() where match_id = p_match_id and is_enabled;
    return jsonb_build_object('removed', true);
  end if;
  if private.youtube_id(p_url) is null then raise exception 'Use a YouTube link (youtube.com/watch?v=... or youtu.be/...). Upload the match to YouTube first; "Unlisted" is fine.'; end if;
  if coalesce(p_kickoff_seconds, 0) < 0 or coalesce(p_second_half_seconds, 0) < 0 then raise exception 'Video times cannot be negative'; end if;
  if p_second_half_seconds is not null and p_second_half_seconds <= coalesce(p_kickoff_seconds, 0) then
    raise exception 'The second half must start later in the video than kick-off';
  end if;

  select * into src from public.match_video_sources where match_id = p_match_id and is_enabled and is_primary order by created_at desc limit 1;
  if found then
    update public.match_video_sources set source_url = trim(p_url), provider_video_id = private.youtube_id(p_url),
      provider = 'YOUTUBE',
      title = coalesce(nullif(trim(p_title), ''), title), match_start_offset_seconds = coalesce(p_kickoff_seconds, 0),
      updated_at = now(), updated_by = auth.uid() where id = src.id returning * into src;
  else
    insert into public.match_video_sources (match_id, provider, source_url, provider_video_id, title, is_primary, match_start_offset_seconds, is_enabled, created_by, updated_by)
    values (p_match_id, 'YOUTUBE', trim(p_url), private.youtube_id(p_url),
      nullif(trim(p_title), ''), true, coalesce(p_kickoff_seconds, 0), true, auth.uid(), auth.uid()) returning * into src;
  end if;

  delete from public.match_video_sync_points where video_source_id = src.id and match_period = 'SECOND_HALF';
  if p_second_half_seconds is not null then
    half := coalesce(nullif(m.period_duration_minutes, 0), 45);
    insert into public.match_video_sync_points (match_id, video_source_id, match_period, match_minute, match_second, video_seconds, note, created_by)
    values (p_match_id, src.id, 'SECOND_HALF', half, 0, p_second_half_seconds, 'Second half kick-off', auth.uid());
  end if;
  return jsonb_build_object('saved', true, 'source_id', src.id, 'youtube_id', src.provider_video_id);
end $$;

create or replace function private.youtube_id(p_url text) returns text language sql immutable set search_path to '' as $$
  select nullif(coalesce(
    substring(p_url from 'youtu\.be/([A-Za-z0-9_-]{11})'),
    substring(p_url from '[?&]v=([A-Za-z0-9_-]{11})'),
    substring(p_url from 'youtube\.com/(?:embed|shorts|live)/([A-Za-z0-9_-]{11})')), '');
$$;

-- Public: the match video and its key moments (no staff data).
create or replace function public.skor_match_video_moments(p_match_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  with m as (select * from public.matches where id = p_match_id),
  src as (select s.* from public.match_video_sources s where s.match_id = p_match_id and s.is_enabled order by s.is_primary desc, s.created_at desc limit 1),
  sh as (select sp.video_seconds, sp.match_minute from public.match_video_sync_points sp join src on sp.video_source_id = src.id where sp.match_period = 'SECOND_HALF' order by sp.created_at desc limit 1),
  ev as (
    select e.id, lower(e.event_type) t, coalesce(e.minute, 0) as mn, coalesce(e.event_second, 0) as sc, e.period, e.player_name,
      case when e.team_id = (select home_team_id from m) then 'home' when e.team_id = (select away_team_id from m) then 'away' end side,
      e.created_at
    from public.match_events e
    where e.match_id = p_match_id and lower(coalesce(e.status, 'approved')) not in ('deleted', 'cancelled', 'void', 'rejected', 'pending')
      and lower(e.event_type) in ('goal', 'penalty_goal', 'own_goal', 'red_card', 'second_yellow_red', 'second_yellow', 'yellow_card', 'penalty_miss', 'penalty_save', 'kickoff', 'second_half_start')
  )
  select case when not exists (select 1 from m) then null else jsonb_build_object(
    'video', coalesce((select jsonb_build_object('url', src.source_url, 'youtube_id', src.provider_video_id, 'title', src.title,
                         'kickoff_seconds', src.match_start_offset_seconds, 'synced', true) from src),
                      (select jsonb_build_object('url', m.livestream_link, 'youtube_id', private.youtube_id(m.livestream_link), 'synced', false)
                         from m where coalesce(m.livestream_link, '') ~* '^https?://')),
    'moments', coalesce((select jsonb_agg(jsonb_build_object('id', ev.id, 'type', ev.t, 'minute', ev.mn, 'player', ev.player_name, 'side', ev.side,
        'video_seconds', case when (select 1 from src) is null then null else greatest(0,
          case when (ev.period ilike '%second%' or ev.period in ('2H', 'SH') or (ev.period is null and ev.mn >= coalesce((select match_minute from sh), 999)))
                    and (select video_seconds from sh) is not null
               then (select video_seconds from sh) + (ev.mn - (select match_minute from sh)) * 60 + ev.sc
               else (select match_start_offset_seconds from src) + ev.mn * 60 + ev.sc end
          - case when ev.t in ('goal', 'penalty_goal', 'own_goal') then 10 when ev.t in ('kickoff', 'second_half_start') then 0 else 5 end) end)
      order by ev.mn, ev.sc, ev.created_at) from ev), '[]'::jsonb)) end;
$$;

grant execute on function public.skor_match_video_moments(text) to anon, authenticated;
grant execute on function public.skor_set_match_video(text, text, integer, integer, text) to authenticated;
revoke execute on function public.skor_set_match_video(text, text, integer, integer, text) from anon;


-- v327b: organiser "Today" fixture checks: undated fixtures, odd kick-off times (e.g. 03:00 typed for 3pm), and players
-- without a shirt number in teams that play in the next 14 days.
create or replace function public.skor_org_schedule_checks(p_tournament_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare tz text; today date;
begin
  if not coalesce(private.can_manage_tournament(p_tournament_id), false) and not coalesce(private.current_user_is_admin(), false) then
    raise exception 'Organiser access only' using errcode = '42501';
  end if;
  select coalesce(timezone, 'Africa/Lagos') into tz from public.tournaments where id = p_tournament_id;
  today := (now() at time zone coalesce(tz, 'Africa/Lagos'))::date;
  return jsonb_build_object(
    'undated', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'round', coalesce(m.match_label, m.round_name), 'home', nullif(m.home_team_name, ''), 'away', nullif(m.away_team_name, ''),
        'placeholder', coalesce(m.home_placeholder, '') || case when m.home_placeholder is not null then ' v ' || coalesce(m.away_placeholder, '') else '' end) order by m.round_number, m.match_label)
      from public.matches m where m.tournament_id = p_tournament_id and m.match_date is null and lower(coalesce(m.status, '')) in ('scheduled', 'upcoming', 'pending', '')), '[]'::jsonb),
    'odd_times', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'date', m.match_date, 'time', m.match_time, 'home', m.home_team_name, 'away', m.away_team_name) order by m.match_date, m.match_time)
      from public.matches m where m.tournament_id = p_tournament_id and m.match_date >= today and lower(coalesce(m.status, '')) in ('scheduled', 'upcoming', 'pending')
        and nullif(m.match_time, '') is not null and (m.match_time < '06:00' or m.match_time >= '22:00')), '[]'::jsonb),
    'no_numbers', coalesce((select jsonb_agg(x order by x->>'team') from (
        select jsonb_build_object('team_id', tm.id, 'team', tm.name, 'count', count(*), 'players', (array_agg(tp.display_name order by tp.display_name))[1:6]) x
        from public.teams tm join public.tournament_players tp on tp.team_id = tm.id
        where tm.tournament_id = p_tournament_id and tp.jersey_number is null
          and lower(coalesce(tp.status, 'active')) not in ('rejected', 'removed', 'withdrawn', 'transferred_out', 'released', 'inactive')
          and exists (select 1 from public.matches m where m.tournament_id = p_tournament_id and (m.home_team_id = tm.id or m.away_team_id = tm.id)
                       and lower(coalesce(m.status, '')) in ('scheduled', 'upcoming', 'pending') and m.match_date between today and today + 14)
        group by tm.id, tm.name) q), '[]'::jsonb));
end $$;
grant execute on function public.skor_org_schedule_checks(text) to authenticated;
revoke execute on function public.skor_org_schedule_checks(text) from anon;

-- v327c: kick-off without lineups. The Match Desk asks for both teams' lineups before kick-off; an organiser can start
-- anyway with a reason, which is recorded here (shown in the lineup history for each team that had no lineup).
create or replace function public.skor_log_kickoff_without_lineups(p_match_id text, p_reason text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare m public.matches%rowtype; t text; n int := 0;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not (coalesce(private.can_manage_match(p_match_id), false) or coalesce(private.phase5_can_operate_match(p_match_id), false) or coalesce(private.current_user_is_admin(), false)) then
    raise exception 'Only the organiser or match staff can start this match';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'Give a reason for starting without lineups'; end if;
  select * into m from public.matches where id = p_match_id;
  foreach t in array array[m.home_team_id, m.away_team_id] loop
    if t is null then continue; end if;
    if not exists (select 1 from public.match_lineup_submissions s where s.match_id = p_match_id and s.team_id = t
                   and upper(coalesce(s.status, '')) in ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'LOCKED', 'FINALIZED', 'MATCH_STARTED')) then
      begin
        insert into public.match_lineup_audit (submission_id, match_id, team_id, action, actor_id, version_number, details)
        values ((select s.id from public.match_lineup_submissions s where s.match_id = p_match_id and s.team_id = t limit 1), p_match_id, t,
                'KICKOFF_WITHOUT_LINEUP', auth.uid(), null, jsonb_build_object('reason', trim(p_reason)));
        n := n + 1;
      exception when others then
        raise warning 'kick-off without lineup not logged for team %: %', t, sqlerrm; -- never block a kick-off
      end;
    end if;
  end loop;
  return jsonb_build_object('logged', n);
end $$;
grant execute on function public.skor_log_kickoff_without_lineups(text, text) to authenticated;
revoke execute on function public.skor_log_kickoff_without_lineups(text, text) from anon;

-- Check: all four functions exist.
select to_regprocedure('public.skor_match_video_moments(text)') is not null as video_moments,
  to_regprocedure('public.skor_set_match_video(text,text,integer,integer,text)') is not null as set_video,
  to_regprocedure('public.skor_org_schedule_checks(text)') is not null as fixture_checks,
  to_regprocedure('public.skor_log_kickoff_without_lineups(text,text)') is not null as kickoff_log;
