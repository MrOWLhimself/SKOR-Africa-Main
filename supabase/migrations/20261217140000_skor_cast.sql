-- Skor Cast Phase 1: OBS browser-source overlay for live matches.
-- Reversible: see the "down" block at the end of this file.

create table if not exists public.match_streams (
  match_id   text primary key references public.matches(id) on delete cascade,
  cast_key   text not null default encode(extensions.gen_random_bytes(12), 'hex'),
  watch_url  text,
  is_live    boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint match_streams_watch_url_ck check (watch_url is null or watch_url ~* '^https://')
);

create table if not exists public.match_overlay_state (
  match_id          text primary key references public.matches(id) on delete cascade,
  clock_running     boolean not null default false,
  period            text not null default 'PRE',
  period_started_at timestamptz,
  paused_elapsed_ms bigint not null default 0,
  stoppage_minutes  integer not null default 0,
  scorebug_visible  boolean not null default true,
  active_card       text not null default 'none',
  card_payload      jsonb not null default '{}'::jsonb,
  updated_at        timestamptz not null default now(),
  constraint match_overlay_state_period_ck check (period in ('PRE','1H','HT','2H','ET1','ETB','ET2','PENS','FT')),
  constraint match_overlay_state_card_ck check (active_card in
    ('none','lineup_home','lineup_away','stats','scorers','sponsor','halftime','fulltime','upcoming','goal')),
  constraint match_overlay_state_stoppage_ck check (stoppage_minutes between 0 and 30),
  constraint match_overlay_state_elapsed_ck check (paused_elapsed_ms >= 0)
);

create table if not exists public.overlay_settings (
  tournament_id            text primary key references public.tournaments(id) on delete cascade,
  scorebug_position        text not null default 'top-left',
  show_watermark           boolean not null default true,
  sponsor_rotation_seconds integer not null default 20,
  accent_color             text,
  updated_at               timestamptz not null default now(),
  constraint overlay_settings_pos_ck check (scorebug_position in ('top-left','top-right','bottom-left','bottom-right')),
  constraint overlay_settings_rot_ck check (sponsor_rotation_seconds between 5 and 120),
  constraint overlay_settings_accent_ck check (accent_color is null or accent_color ~* '^#[0-9a-f]{6}$')
);

alter table public.match_streams enable row level security;
alter table public.match_overlay_state enable row level security;
alter table public.overlay_settings enable row level security;

-- The overlay state holds no personal data: anyone may read it (needed for realtime).
drop policy if exists match_overlay_state_read on public.match_overlay_state;
create policy match_overlay_state_read on public.match_overlay_state for select to anon, authenticated using (true);
-- Writes only through cast_set_state (security definer).

-- Stream rows carry the private cast key: only match managers and analysts can read them.
drop policy if exists match_streams_manager_read on public.match_streams;
create policy match_streams_manager_read on public.match_streams for select to authenticated
  using (private.can_manage_match(match_id) or private.phase5_can_referee_write(match_id));

drop policy if exists overlay_settings_read on public.overlay_settings;
create policy overlay_settings_read on public.overlay_settings for select to anon, authenticated using (true);
drop policy if exists overlay_settings_manage on public.overlay_settings;
create policy overlay_settings_manage on public.overlay_settings for all to authenticated
  using (private.can_manage_tournament(tournament_id)) with check (private.can_manage_tournament(tournament_id));

grant select on public.match_overlay_state to anon, authenticated;
grant select on public.match_streams to authenticated;
grant select, insert, update on public.overlay_settings to authenticated;
grant select on public.overlay_settings to anon;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='match_overlay_state') then
    alter publication supabase_realtime add table public.match_overlay_state;
  end if;
end $$;

create or replace function private.cast_can_operate(p_match_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.current_user_is_admin(), false)
      or coalesce(private.can_manage_match(p_match_id), false)
      or coalesce(private.phase5_can_referee_write(p_match_id), false)
$$;

create or replace function public.cast_server_time()
returns timestamptz language sql stable set search_path = '' as $$ select now() $$;

-- Operator: get (or create) the overlay link key and stream details for a match.
create or replace function public.cast_get_link(p_match_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.match_streams;
begin
  if auth.uid() is null or not private.cast_can_operate(p_match_id) then
    raise exception 'Only the match analyst or organiser can open Skor Cast for this match.' using errcode = '42501';
  end if;
  insert into public.match_streams(match_id, watch_url)
  select m.id, case when m.livestream_link ~* '^https://' then m.livestream_link end
  from public.matches m where m.id = p_match_id
  on conflict (match_id) do nothing;
  insert into public.match_overlay_state(match_id) values (p_match_id) on conflict do nothing;
  select * into r from public.match_streams where match_id = p_match_id;
  if r.match_id is null then raise exception 'Match not found.'; end if;
  return jsonb_build_object('match_id', r.match_id, 'key', r.cast_key, 'watch_url', r.watch_url, 'is_live', r.is_live);
end $$;

create or replace function public.cast_rotate_key(p_match_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.cast_can_operate(p_match_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  update public.match_streams set cast_key = encode(extensions.gen_random_bytes(12), 'hex'), updated_at = now()
  where match_id = p_match_id;
  perform private.phase5_audit(p_match_id, 'CAST_KEY_ROTATED', null, null, null, '{}'::jsonb);
  return public.cast_get_link(p_match_id);
end $$;

create or replace function public.cast_set_stream(p_match_id text, p_watch_url text, p_is_live boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_url text := nullif(btrim(coalesce(p_watch_url, '')), '');
begin
  if auth.uid() is null or not private.cast_can_operate(p_match_id) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if v_url is not null and v_url !~* '^https://' then
    raise exception 'The watch link must start with https://';
  end if;
  perform public.cast_get_link(p_match_id);
  update public.match_streams set watch_url = v_url, is_live = coalesce(p_is_live, false), updated_at = now()
  where match_id = p_match_id;
  perform private.phase5_audit(p_match_id, 'CAST_STREAM_SET', null, null,
    jsonb_build_object('watch_url', v_url, 'is_live', coalesce(p_is_live, false)), '{}'::jsonb);
  return public.cast_get_link(p_match_id);
end $$;

-- Operator: change the overlay. p_patch keys: action (start|pause|reset|set_period),
-- period, elapsed_seconds, stoppage_minutes, scorebug_visible, active_card, card_payload.
create or replace function public.cast_set_state(p_match_id text, p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.match_overlay_state;
  v_action text := coalesce(p_patch->>'action', '');
  v_now timestamptz := now();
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
end $$;

-- Public: what a match page needs for the LIVE badge and embed.
create or replace function public.skor_match_stream(p_match_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'watch_url', coalesce(s.watch_url, case when m.livestream_link ~* '^https://' then m.livestream_link end),
    'is_live', coalesce(s.is_live, false))
  from public.matches m left join public.match_streams s on s.match_id = m.id
  where m.id = p_match_id
$$;

-- Overlay: everything the OBS page draws. Needs the cast key. Returns public match data only.
create or replace function public.cast_snapshot(p_match_id text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m public.matches;
  st public.match_streams;
  o public.match_overlay_state;
  v_events jsonb; v_lineups jsonb; v_stats jsonb; v_sponsors jsonb; v_settings jsonb; v_t jsonb;
  v_home jsonb; v_away jsonb; v_next jsonb;
begin
  select * into st from public.match_streams where match_id = p_match_id;
  if st.match_id is null or p_key is null or st.cast_key <> p_key then
    raise exception 'This overlay link is not valid. Copy it again from the match desk.' using errcode = '42501';
  end if;
  select * into m from public.matches where id = p_match_id;
  select * into o from public.match_overlay_state where match_id = p_match_id;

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
                                        'gk', coalesce(lp.is_goalkeeper, false), 'c', coalesce(lp.is_captain, false), 'start', coalesce(lp.is_starting, false))
                     order by coalesce(lp.is_starting, false) desc, coalesce(lp.is_goalkeeper, false) desc, lp.order_index nulls last, lp.display_name) players
    from public.match_lineup_players lp
    where lp.match_id = p_match_id and lp.team_id in (m.home_team_id, m.away_team_id)
    group by 1) x;

  select coalesce(jsonb_object_agg(k, jsonb_build_object('home', h, 'away', a)), '{}'::jsonb) into v_stats from (
    select k,
      count(*) filter (where e.team_id = m.home_team_id) h,
      count(*) filter (where e.team_id = m.away_team_id) a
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

  select coalesce(jsonb_agg(jsonb_build_object('name', sp.company_name, 'logo', sp.logo_url, 'tier', sp.tier, 'tagline', sp.tagline)
                            order by sp.display_order nulls last, sp.company_name), '[]'::jsonb)
    into v_sponsors
  from public.tournament_sponsors sp
  where sp.tournament_id = m.tournament_id and coalesce(sp.is_active, true) and sp.logo_url is not null;

  select to_jsonb(os) - 'tournament_id' into v_settings from public.overlay_settings os where os.tournament_id = m.tournament_id;

  select jsonb_build_object('home', n.home_team_name, 'away', n.away_team_name, 'date', n.match_date, 'time', n.match_time, 'venue', n.venue)
    into v_next
  from public.matches n
  where n.tournament_id = m.tournament_id and n.id <> m.id and n.status = 'Scheduled'
    and n.match_date >= coalesce(m.match_date, current_date)
  order by n.match_date, n.match_time nulls last limit 1;

  return jsonb_build_object(
    'server_now', now(),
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
    'sponsors', v_sponsors, 'settings', coalesce(v_settings, '{}'::jsonb), 'next_match', v_next,
    'watch_url', st.watch_url, 'is_live', st.is_live);
end $$;

revoke all on function public.cast_get_link(text), public.cast_rotate_key(text), public.cast_set_stream(text, text, boolean),
  public.cast_set_state(text, jsonb) from public, anon;
grant execute on function public.cast_get_link(text), public.cast_rotate_key(text), public.cast_set_stream(text, text, boolean),
  public.cast_set_state(text, jsonb) to authenticated;
grant execute on function public.cast_snapshot(text, text), public.cast_server_time(), public.skor_match_stream(text) to anon, authenticated;
revoke all on function private.cast_can_operate(text) from public, anon;

/* down:
alter publication supabase_realtime drop table public.match_overlay_state;
drop function if exists public.cast_snapshot(text, text), public.skor_match_stream(text), public.cast_set_state(text, jsonb),
  public.cast_set_stream(text, text, boolean), public.cast_rotate_key(text), public.cast_get_link(text),
  public.cast_server_time(), private.cast_can_operate(text);
drop table if exists public.overlay_settings, public.match_overlay_state, public.match_streams;
*/
