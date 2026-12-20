-- Skor Cast Phase 1 completion.
--  * New on-screen cards: standings (top 6, match teams highlighted) and Player of the Match.
--  * Overlay settings: centre layouts and an organiser logo.
--  * cast_snapshot: sport, standings, MOTM, basketball block, plan entitlements
--    (watermark can only be hidden on a branded plan, 2 sponsors unless sponsor placement is on).
--  * cast_set_state: adjust_seconds (the desk's -10s / +10s buttons).
--  * Telegram: kick-off and goal posts carry a "Watch live" link when the match stream is live.
--
-- Rollback: the audit row CAST_PHASE1_COMPLETE keeps the previous definitions of
-- cast_snapshot, cast_set_state and private.capture_telegram_channel_v154. To undo:
--   execute each old definition from audit_logs.old_value;
--   alter table public.telegram_channel_outbox drop column watch_url;
--   alter table public.overlay_settings drop column logo_url;
--   restore the two check constraints to their previous lists (listed below).

insert into public.audit_logs(action_type, entity_type, entity_id, summary, old_value, new_value)
values ('CAST_PHASE1_COMPLETE', 'function', 'cast_snapshot',
  'Skor Cast Phase 1 completion: standings/MOTM cards, basketball, layouts, entitlements, +/-10s, Telegram watch link',
  jsonb_build_object(
    'cast_snapshot', pg_get_functiondef('public.cast_snapshot(text,text)'::regprocedure),
    'cast_set_state', pg_get_functiondef('public.cast_set_state(text,jsonb)'::regprocedure),
    'capture_telegram_channel_v154', pg_get_functiondef('private.capture_telegram_channel_v154()'::regprocedure),
    'card_check', 'none,lineup_home,lineup_away,stats,scorers,sponsor,halftime,fulltime,upcoming,goal',
    'position_check', 'top-left,top-right,bottom-left,bottom-right'),
  jsonb_build_object('cards_added', 'standings,motm', 'positions_added', 'top-center,bottom-center', 'columns_added', 'overlay_settings.logo_url,telegram_channel_outbox.watch_url'));

alter table public.match_overlay_state drop constraint match_overlay_state_card_ck;
alter table public.match_overlay_state add constraint match_overlay_state_card_ck check (active_card = any (array[
  'none','lineup_home','lineup_away','stats','scorers','sponsor','halftime','fulltime','upcoming','goal','standings','motm']));

alter table public.overlay_settings drop constraint overlay_settings_pos_ck;
alter table public.overlay_settings add constraint overlay_settings_pos_ck check (scorebug_position = any (array[
  'top-left','top-center','top-right','bottom-left','bottom-center','bottom-right']));
alter table public.overlay_settings add column if not exists logo_url text;
alter table public.overlay_settings add constraint overlay_settings_logo_ck check (logo_url is null or logo_url ~* '^https://');

alter table public.telegram_channel_outbox add column if not exists watch_url text;
alter table public.telegram_channel_outbox add constraint telegram_channel_outbox_watch_ck check (watch_url is null or watch_url ~* '^https://');

create or replace function public.cast_snapshot(p_match_id text, p_key text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  m public.matches; st public.match_streams; o public.match_overlay_state; bm public.basketball_matches;
  v_events jsonb; v_lineups jsonb; v_stats jsonb; v_sponsors jsonb; v_settings jsonb; v_t jsonb;
  v_home jsonb; v_away jsonb; v_next jsonb; v_standings jsonb; v_motm jsonb; v_bbx jsonb;
  v_branding boolean := false; v_sponsor_plan boolean := false; v_sport text;
  v_ref public.standings;
begin
  select * into st from public.match_streams where match_id = p_match_id;
  if st.match_id is null or p_key is null or st.cast_key <> p_key then
    raise exception 'This overlay link is not valid. Copy it again from the match desk.' using errcode = '42501';
  end if;
  select * into m from public.matches where id = p_match_id;
  select * into o from public.match_overlay_state where match_id = p_match_id;
  select * into bm from public.basketball_matches where match_id = p_match_id;
  v_sport := lower(coalesce(nullif(m.sport, ''), (select t.sport from public.tournaments t where t.id = m.tournament_id), 'football'));
  if bm.match_id is not null and v_sport not like '%basketball%' then v_sport := 'basketball'; end if;

  if m.tournament_id is not null then
    v_branding := coalesce(public.has_commercial_entitlement('competition', m.tournament_id, 'competition.custom_branding'), false);
    v_sponsor_plan := coalesce(public.has_commercial_entitlement('competition', m.tournament_id, 'competition.sponsor_placement'), false);
  end if;

  select jsonb_build_object('name', t.name, 'short', coalesce(nullif(t.short_code, ''), upper(left(regexp_replace(t.name, '[^A-Za-z0-9]', '', 'g'), 3))),
                            'logo', t.logo_url, 'color', coalesce(t.home_color, '#BFFE00'))
    into v_home from public.teams t where t.id = m.home_team_id;
  select jsonb_build_object('name', t.name, 'short', coalesce(nullif(t.short_code, ''), upper(left(regexp_replace(t.name, '[^A-Za-z0-9]', '', 'g'), 3))),
                            'logo', t.logo_url, 'color', coalesce(t.home_color, '#FFFFFF'))
    into v_away from public.teams t where t.id = m.away_team_id;
  select jsonb_build_object('name', t.name, 'logo', t.logo_url, 'accent', t.accent_color)
    into v_t from public.tournaments t where t.id = m.tournament_id;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'type', lower(e.event_type), 'minute', e.minute,
      'side', case when e.team_id = m.home_team_id then 'home' when e.team_id = m.away_team_id then 'away' end,
      'player', e.player_name, 'related', e.related_player_name,
      'at', e.created_at) order by e.minute nulls last, e.created_at), '[]'::jsonb)
    into v_events
  from public.match_events e
  where e.match_id = p_match_id
    and lower(e.event_type) in ('goal','penalty_goal','own_goal','yellow_card','red_card','second_yellow','second_yellow_red','substitution','sub_on')
    and coalesce(lower(e.status), '') not in ('deleted','voided','void','rejected','cancelled','retracted','superseded');
  select coalesce(jsonb_object_agg(side, players), '{}'::jsonb) into v_lineups from (
    select case when lp.team_id = m.home_team_id then 'home' else 'away' end side,
           jsonb_agg(jsonb_build_object('name', lp.display_name, 'no', coalesce(lp.jersey_number, lp.registered_jersey_number),
                                        'gk', coalesce(lp.is_goalkeeper, false), 'c', coalesce(lp.is_captain, false), 'start', coalesce(lp.is_starting, false), 'on', (coalesce(lp.is_starting, false) or lp.subbed_in_minute is not null) and lp.subbed_out_minute is null)
                     order by coalesce(lp.is_starting, false) desc, coalesce(lp.is_goalkeeper, false) desc, lp.order_index nulls last, lp.display_name) players
    from public.match_lineup_players lp
    where lp.match_id = p_match_id and lp.team_id in (m.home_team_id, m.away_team_id)
    group by 1) x;
  select coalesce(jsonb_object_agg(k, jsonb_build_object('home', h, 'away', a)), '{}'::jsonb) into v_stats from (
    select k, count(*) filter (where e.team_id = m.home_team_id) h, count(*) filter (where e.team_id = m.away_team_id) a
    from public.match_events e
    cross join lateral (values
      (case when lower(e.event_type) in ('goal','penalty_goal','shot_on_target','shot_off_target','shot_blocked','hit_woodwork','big_chance_missed') then 'shots' end),
      (case when lower(e.event_type) in ('goal','penalty_goal','shot_on_target') then 'on_target' end),
      (case when lower(e.event_type) = 'corner' then 'corners' end),
      (case when lower(e.event_type) = 'foul' then 'fouls' end),
      (case when lower(e.event_type) = 'yellow_card' then 'yellow' end),
      (case when lower(e.event_type) in ('red_card','second_yellow','second_yellow_red') then 'red' end),
      (case when lower(e.event_type) in ('save','goalkeeper_save','penalty_save') then 'saves' end)
    ) v(k)
    where e.match_id = p_match_id and v.k is not null
      and coalesce(lower(e.status), '') not in ('deleted','voided','void','rejected','cancelled','retracted','superseded')
    group by k) s;
  -- Sponsors: two on the free plan, all of them with sponsor placement.
  select coalesce(jsonb_agg(x.j order by x.ord), '[]'::jsonb) into v_sponsors from (
    select jsonb_build_object('name', sp.company_name, 'logo', sp.logo_url, 'tier', sp.tier, 'tagline', sp.tagline) j,
           row_number() over (order by sp.display_order nulls last, sp.company_name) ord
    from public.tournament_sponsors sp
    where sp.tournament_id = m.tournament_id and coalesce(sp.is_active, true) and sp.logo_url is not null) x
  where v_sponsor_plan or x.ord <= 2;
  select to_jsonb(os) - 'tournament_id' into v_settings from public.overlay_settings os where os.tournament_id = m.tournament_id;
  -- The watermark can only be hidden on a plan with custom branding.
  v_settings := coalesce(v_settings, '{}'::jsonb)
    || jsonb_build_object('show_watermark', (not v_branding) or coalesce((v_settings->>'show_watermark')::boolean, true));
  if not v_branding then v_settings := v_settings - 'logo_url'; end if;
  select jsonb_build_object('home', n.home_team_name, 'away', n.away_team_name, 'date', n.match_date, 'time', n.match_time, 'venue', n.venue)
    into v_next
  from public.matches n
  where n.tournament_id = m.tournament_id and n.id <> m.id and n.status = 'Scheduled'
    and n.match_date >= coalesce(m.match_date, current_date)
  order by n.match_date, n.match_time nulls last limit 1;

  -- Standings: the table the home (or away) team sits in, top 6, plus the two match teams.
  select * into v_ref from public.standings s
  where s.tournament_id = m.tournament_id and s.team_id in (m.home_team_id, m.away_team_id)
  order by (m.group_name is not null and s.group_name = m.group_name) desc,
           (m.stage_id is not null and s.stage_id::text = m.stage_id::text) desc,
           s.played desc nulls last, s.team_id = m.home_team_id desc
  limit 1;
  if v_ref.id is not null then
    select jsonb_build_object('group', v_ref.group_name, 'rows', coalesce(jsonb_agg(jsonb_build_object(
        'pos', r.rank_position, 'team', r.team_name, 'p', r.played, 'gd', r.goal_difference, 'pts', r.points,
        'hl', case when r.team_id = m.home_team_id then 'home' when r.team_id = m.away_team_id then 'away' end)
        order by r.rank_position nulls last, r.points desc), '[]'::jsonb))
      into v_standings
    from (
      select s.*, row_number() over (order by s.rank_position nulls last, s.points desc nulls last) rn
      from public.standings s
      where s.tournament_id = v_ref.tournament_id
        and coalesce(s.group_name, '') = coalesce(v_ref.group_name, '')
        and coalesce(s.stage_id::text, '') = coalesce(v_ref.stage_id::text, '')
    ) r
    where r.rn <= 6 or r.team_id in (m.home_team_id, m.away_team_id);
  end if;

  if coalesce(nullif(m.man_of_match_name, ''), m.man_of_match_player_id::text) is not null then
    select jsonb_build_object('name', coalesce(nullif(m.man_of_match_name, ''), lp.display_name),
        'side', case when lp.team_id = m.home_team_id then 'home' when lp.team_id = m.away_team_id then 'away' end,
        'no', coalesce(lp.jersey_number, lp.registered_jersey_number))
      into v_motm
    from (select 1) one
    left join lateral (select * from public.match_lineup_players x
                       where x.match_id = m.id and m.man_of_match_player_id is not null
                         and x.player_id::text = m.man_of_match_player_id::text limit 1) lp on true;
    if v_motm->>'name' is null then v_motm := null; end if;
  end if;

  if bm.match_id is not null then
    with ev as (
      select e.*, case when e.team_id = m.home_team_id then 'home' when e.team_id = m.away_team_id then 'away' end side
      from public.basketball_events e where e.match_id = m.id
    ), pts as (
      select side, sum(case
          when event_type = 'shot_2' and made then case when v_sport like '%3x3%' then 1 else 2 end
          when event_type = 'shot_3' and made then case when v_sport like '%3x3%' then 2 else 3 end
          when event_type = 'ft' and made then 1
          when event_type = 'two_point_made' then case when v_sport like '%3x3%' then 1 else 2 end
          when event_type = 'three_point_made' then case when v_sport like '%3x3%' then 2 else 3 end
          when event_type = 'free_throw_made' then 1 else 0 end) p,
        count(*) filter (where event_type = 'foul' and player_id is not null
                         and coalesce(foul_type, '') not in ('technical_bench','technical_coach')
                         and least(coalesce(quarter, 1), coalesce(bm.num_quarters, 4)) = least(coalesce(bm.current_quarter, 1), coalesce(bm.num_quarters, 4))) f
      from ev where side is not null group by side)
    select jsonb_build_object(
        'quarter', coalesce(bm.current_quarter, 1), 'quarters', coalesce(bm.num_quarters, 4),
        'clock_seconds', private.bbx_clock_now(bm), 'clock_running', coalesce(bm.clock_running, false),
        'status', bm.match_status, 'bonus_at', bm.fouls_to_bonus,
        'home_score', coalesce((select p from pts where side = 'home'), 0),
        'away_score', coalesce((select p from pts where side = 'away'), 0),
        'home_fouls', coalesce((select f from pts where side = 'home'), 0),
        'away_fouls', coalesce((select f from pts where side = 'away'), 0),
        'home_timeouts', bm.home_timeouts_remaining, 'away_timeouts', bm.away_timeouts_remaining,
        'has_events', exists(select 1 from ev))
      into v_bbx;
  end if;

  return jsonb_build_object(
    'server_now', now(),
    'sport', v_sport,
    'match', jsonb_build_object('id', m.id, 'status', m.status, 'period', m.match_period, 'round', coalesce(m.round_name, m.stage),
      'venue', m.venue, 'home_score', coalesce(m.home_score, 0), 'away_score', coalesce(m.away_score, 0),
      'pens', case when m.went_to_pens then jsonb_build_object('home', m.home_score_pens, 'away', m.away_score_pens) end,
      'period_minutes', coalesce(m.period_duration_minutes, 45),
      'desk_clock', jsonb_build_object('minute', m.match_minute, 'second', m.match_clock_second,
                                       'running', coalesce(m.match_clock_running, false), 'anchor', m.match_clock_anchor_at)),
    'home', coalesce(v_home, jsonb_build_object('name', m.home_team_name, 'short', upper(left(coalesce(m.home_team_name, 'HOM'), 3)))),
    'away', coalesce(v_away, jsonb_build_object('name', m.away_team_name, 'short', upper(left(coalesce(m.away_team_name, 'AWY'), 3)))),
    'competition', v_t,
    'overlay', coalesce(to_jsonb(o) - 'match_id', '{}'::jsonb),
    'events', v_events, 'lineups', v_lineups, 'stats', v_stats,
    'sponsors', v_sponsors, 'settings', v_settings, 'next_match', v_next,
    'standings', v_standings, 'motm', v_motm, 'basketball', v_bbx,
    'plan', jsonb_build_object('branding', v_branding, 'sponsor_placement', v_sponsor_plan, 'sponsor_limit', case when v_sponsor_plan then null else 2 end),
    'rolling', private.match_is_rolling(m.id), 'watch_url', st.watch_url, 'is_live', st.is_live);
end $function$;

-- adjust_seconds: nudge the overlay clock by a few seconds without stopping it.
create or replace function public.cast_set_state(p_match_id text, p_patch jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  s public.match_overlay_state;
  v_action text := coalesce(p_patch->>'action', '');
  v_now timestamptz := now();
  v_adj bigint;
begin
  if auth.uid() is null or not private.cast_can_operate(p_match_id) then
    raise exception 'Only the match analyst or organiser can control the overlay.' using errcode = '42501';
  end if;
  insert into public.match_overlay_state(match_id) values (p_match_id) on conflict do nothing;
  select * into s from public.match_overlay_state where match_id = p_match_id for update;
  if v_action = 'start' and not s.clock_running then
    s.clock_running := true; s.period_started_at := v_now;
    if s.period in ('PRE','HT','ETB') then
      s.period := case s.period when 'PRE' then '1H' when 'HT' then '2H' else 'ET2' end;
      s.paused_elapsed_ms := 0; s.stoppage_minutes := 0;
    end if;
  elsif v_action = 'pause' and s.clock_running then
    s.paused_elapsed_ms := s.paused_elapsed_ms + greatest(0, (extract(epoch from (v_now - s.period_started_at)) * 1000)::bigint);
    s.clock_running := false; s.period_started_at := null;
  elsif v_action = 'reset' then
    s.clock_running := false; s.period_started_at := null; s.paused_elapsed_ms := 0; s.stoppage_minutes := 0;
  elsif v_action = 'set_period' then
    s.period := coalesce(p_patch->>'period', s.period);
    s.clock_running := false; s.period_started_at := null; s.paused_elapsed_ms := 0; s.stoppage_minutes := 0;
    if s.period = 'HT' then s.active_card := 'halftime'; elsif s.period = 'FT' then s.active_card := 'fulltime'; end if;
  elsif v_action not in ('', 'start', 'pause') then
    raise exception 'Unknown overlay action %', v_action;
  end if;
  if p_patch ? 'elapsed_seconds' then
    s.paused_elapsed_ms := greatest(0, (p_patch->>'elapsed_seconds')::bigint * 1000);
    s.period_started_at := case when s.clock_running then v_now end;
  end if;
  if p_patch ? 'adjust_seconds' then
    v_adj := greatest(-600, least(600, (p_patch->>'adjust_seconds')::bigint));
    if s.clock_running then
      -- Fold the running time in first so the result never goes below zero.
      s.paused_elapsed_ms := s.paused_elapsed_ms + greatest(0, (extract(epoch from (v_now - s.period_started_at)) * 1000)::bigint);
      s.period_started_at := v_now;
    end if;
    s.paused_elapsed_ms := greatest(0, s.paused_elapsed_ms + v_adj * 1000);
  end if;
  if p_patch ? 'stoppage_minutes' then s.stoppage_minutes := (p_patch->>'stoppage_minutes')::int; end if;
  if p_patch ? 'scorebug_visible' then s.scorebug_visible := (p_patch->>'scorebug_visible')::boolean; end if;
  if p_patch ? 'active_card' then s.active_card := p_patch->>'active_card'; end if;
  if p_patch ? 'card_payload' then s.card_payload := coalesce(p_patch->'card_payload', '{}'::jsonb); end if;
  update public.match_overlay_state set
    clock_running = s.clock_running, period = s.period, period_started_at = s.period_started_at,
    paused_elapsed_ms = s.paused_elapsed_ms, stoppage_minutes = s.stoppage_minutes,
    scorebug_visible = s.scorebug_visible, active_card = s.active_card, card_payload = s.card_payload,
    updated_at = v_now
  where match_id = p_match_id
  returning * into s;
  return to_jsonb(s) || jsonb_build_object('server_now', v_now);
end $function$;

-- Telegram: kick-off and goal posts get the live stream link when one is on.
create or replace function private.capture_telegram_channel_v154()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare cfg public.telegram_channel_config%rowtype; kind text; v_event_key text; old_status text; new_status text; title text; message text; v_watch text;
begin
 select * into cfg from public.telegram_channel_config where id='main' and enabled and verified_at is not null and chat_id is not null;
 if not found then return new; end if;
 if new.waug_event_id is not null then return new; end if;
 if not exists(select 1 from public.tournaments t where t.id=new.tournament_id and t.is_public is true and lower(t.status) not in('draft','cancelled','canceled')) then return new; end if;
 old_status:=lower(coalesce(old.status,''));new_status:=lower(coalesce(new.status,''));
 if new_status in('completed','ended','finished','ft','full time') and old_status not in('completed','ended','finished','ft','full time') then
  kind:='full_time';title:='Full time';v_event_key:='full_time:'||new.id;
 elsif new_status in('live','half time','in progress') and old_status not in('live','half time','in progress') then
  kind:='kickoff';title:='Kickoff';v_event_key:='kickoff:'||new.id;
 elsif new_status in('live','half time','in progress') and
  (coalesce(new.home_score,0)+coalesce(new.away_score,0))>(coalesce(old.home_score,0)+coalesce(old.away_score,0)) then
  kind:='goal';title:='Goal';v_event_key:='goal:'||new.id||':'||coalesce(new.home_score,0)||':'||coalesce(new.away_score,0);
 else return new; end if;
 message:=coalesce(new.home_team_name,'Home')||' '||coalesce(new.home_score,0)||' - '||coalesce(new.away_score,0)||' '||coalesce(new.away_team_name,'Away');
 if lower(coalesce(new.result_type,''))='walkover' then title:='Walkover awarded';message:='Awarded result, match not played. '||message; end if;
 if kind in ('kickoff','goal') then
  select s.watch_url into v_watch from public.match_streams s
  where s.match_id=new.id and s.is_live and s.watch_url ~* '^https://';
 end if;
 insert into public.telegram_channel_outbox(event_key,match_id,chat_id,kind,title,message,target_url,watch_url)
 values(v_event_key,new.id,cfg.chat_id,kind,title,message,'https://skor.africa/match-centre?match='||new.id,v_watch)
 on conflict(event_key) do nothing;
 return new;
end $function$;
