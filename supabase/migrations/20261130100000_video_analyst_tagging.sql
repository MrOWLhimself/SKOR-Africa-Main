-- v328: analyst tagging from match video. Safe to re-run.
-- 1. Analysis events (passes, tackles, duels...) no longer un-publish a result. Any analysis event on a published match
--    set the official result back to "correction required" (same fault as v323), which would break brackets and tables
--    as soon as someone tagged a finished match from video. They now only mark the match's analysis and statistics as
--    "to re-check"; goals, cards and other official events still re-open a result as before.
-- 2. The public video info also gives the second-half sync time, so the tagger can turn a video time into a match minute.
-- 3. skor_refresh_match_analysis_stats: after tagging, recalculate player stats and ratings for the match.

-- Video-tagged events get their own source, so they stay identifiable (dataset for future AI work).
alter table public.match_analysis_events drop constraint if exists match_analysis_events_source_check;
alter table public.match_analysis_events add constraint match_analysis_events_source_check
  check (source = any (array['ANALYST_LIVE', 'ANALYST_MANUAL', 'ANALYST_VIDEO', 'IMPORT', 'ORGANIZER_CORRECTION', 'SYSTEM_LINKED']));

do $$
declare v text; n text;
begin
  v := pg_get_functiondef('private.phase10_invalidate_on_canonical_change()'::regprocedure);
  if position('Analysis events do not change the official result' in v) = 0 then
    n := replace(v, '  -- Match-clock markers do not change the result.',
$b$  -- Analysis events do not change the official result: only flag analysis and statistics for review.
  if tg_table_name = 'match_analysis_events' then
    update public.match_verifications set analysis_verified = false, statistics_verified = false, updated_at = now()
     where match_id = coalesce(new.match_id, old.match_id) and (analysis_verified or statistics_verified);
    return coalesce(new, old);
  end if;
  -- Match-clock markers do not change the result.$b$);
    if n = v then raise exception 'phase10_invalidate_on_canonical_change: marker comment not found (apply v323 first); not patched'; end if;
    execute n;
  end if;
end $$;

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
                         'kickoff_seconds', src.match_start_offset_seconds, 'synced', true,
                         'second_half_seconds', (select video_seconds from sh),
                         'half_minutes', coalesce((select match_minute from sh), nullif((select period_duration_minutes from m), 0), 45)) from src),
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

create or replace function public.skor_refresh_match_analysis_stats(p_match_id text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t text; n int;
begin
  if auth.uid() is null or not coalesce(private.phase6_can_analyze_match(p_match_id, true), false) then
    raise exception 'Only the organiser or a match analyst can update these stats';
  end if;
  select tournament_id into t from public.matches where id = p_match_id;
  if not found then raise exception 'Match not found'; end if;
  perform private.phase8_recalculate_match_stats(p_match_id);
  begin perform public.recalculate_match_ratings(p_match_id); exception when others then raise warning 'ratings: %', sqlerrm; end;
  if t is not null then begin perform private.core_refresh_tournament_player_totals_v1(t); exception when others then raise warning 'totals: %', sqlerrm; end; end if;
  select count(*) into n from public.match_analysis_events where match_id = p_match_id and deleted_at is null;
  return jsonb_build_object('ok', true, 'analysis_events', n);
end $$;
grant execute on function public.skor_refresh_match_analysis_stats(text) to authenticated;
revoke execute on function public.skor_refresh_match_analysis_stats(text) from anon;

-- Check
select position('Analysis events do not change the official result' in pg_get_functiondef('private.phase10_invalidate_on_canonical_change()'::regprocedure)) > 0 as analysis_keeps_results_published,
  to_regprocedure('public.skor_refresh_match_analysis_stats(text)') is not null as refresh_stats;
