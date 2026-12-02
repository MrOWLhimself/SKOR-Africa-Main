-- v289
--  1. SKOR Ballers: richer group profile (cover, photo gallery, several playing days, kit colours, links, fee, rules).
--  2. Lineups: a lineup can only contain players registered for that team in that competition (every save path).
--  3. Match Desk events: penalty won / conceded, hit the woodwork, error leading to a shot / goal, goal-line clearance.
--  4. Match Desk stations: the organiser splits recording between people (e.g. passes for Team A, passes for Team B,
--     attack, defence, goalkeeping). Each person records only their part, with the same validation and stats.

-- ---------- 1. SKOR Ballers profile ----------
alter table public.street_sets add column if not exists cover_url text;
alter table public.street_sets add column if not exists gallery text[] not null default '{}';
alter table public.street_sets add column if not exists schedule jsonb not null default '[]'::jsonb;   -- [{day, time, location}]
alter table public.street_sets add column if not exists kit_colors jsonb not null default '[]'::jsonb; -- [{name, color}] bibs / team colours
alter table public.street_sets add column if not exists whatsapp_url text;
alter table public.street_sets add column if not exists instagram_url text;
alter table public.street_sets add column if not exists fee text;
alter table public.street_sets add column if not exists rules text;

update public.street_sets set schedule = jsonb_build_array(jsonb_build_object('day', playing_day, 'time', start_time, 'location', location_name))
where schedule = '[]'::jsonb and playing_day is not null;

create or replace function private.street_clean_url(p text) returns text language sql immutable set search_path to '' as $$
  select case when p ~* '^https://[^\s]{4,500}$' then p end;
$$;

create or replace function public.street_update_set(p_set uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare sched jsonb; kits jsonb; gal text[];
begin
  if not private.street_can_admin(p_set) then raise exception 'Only the Set owner or an admin can change settings'; end if;
  if jsonb_typeof(p->'schedule') = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object('day', left(x->>'day', 12), 'time', left(coalesce(x->>'time', ''), 5), 'location', left(nullif(trim(coalesce(x->>'location', '')), ''), 120))), '[]'::jsonb)
    into sched from (select x from jsonb_array_elements(p->'schedule') x where x->>'day' in ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday') limit 7) z;
  end if;
  if jsonb_typeof(p->'kit_colors') = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object('name', left(coalesce(nullif(trim(x->>'name'), ''), 'Team'), 20), 'color', x->>'color')), '[]'::jsonb)
    into kits from (select x from jsonb_array_elements(p->'kit_colors') x where x->>'color' ~ '^#[0-9a-fA-F]{6}$' limit 8) z;
  end if;
  if jsonb_typeof(p->'gallery') = 'array' then
    select coalesce(array_agg(u), '{}') into gal from (select private.street_clean_url(x) u from jsonb_array_elements_text(p->'gallery') x limit 12) z where u is not null;
  end if;
  update public.street_sets set
    name = coalesce(left(nullif(btrim(p->>'name'), ''), 60), name),
    description = case when p ? 'description' then left(p->>'description', 1000) else description end,
    location_name = case when p ? 'location_name' then left(p->>'location_name', 120) else location_name end,
    schedule = coalesce(sched, schedule),
    playing_day = coalesce(sched->0->>'day', nullif(p->>'playing_day', ''), playing_day),
    start_time = coalesce(nullif(sched->0->>'time', ''), nullif(p->>'start_time', ''), start_time),
    team_size = coalesce((p->>'team_size')::int, team_size),
    match_minutes = coalesce((p->>'match_minutes')::int, match_minutes),
    team_mode = coalesce(nullif(p->>'team_mode', ''), team_mode),
    visibility = coalesce(nullif(p->>'visibility', ''), visibility),
    membership_policy = coalesce(nullif(p->>'membership_policy', ''), membership_policy),
    member_limit = case when p ? 'member_limit' then nullif(p->>'member_limit', '')::int else member_limit end,
    logo_url = case when p ? 'logo_url' then private.street_clean_url(nullif(p->>'logo_url', '')) else logo_url end,
    cover_url = case when p ? 'cover_url' then private.street_clean_url(nullif(p->>'cover_url', '')) else cover_url end,
    gallery = coalesce(gal, gallery),
    kit_colors = coalesce(kits, kit_colors),
    whatsapp_url = case when p ? 'whatsapp_url' then private.street_clean_url(nullif(p->>'whatsapp_url', '')) else whatsapp_url end,
    instagram_url = case when p ? 'instagram_url' then private.street_clean_url(nullif(p->>'instagram_url', '')) else instagram_url end,
    fee = case when p ? 'fee' then left(nullif(trim(p->>'fee'), ''), 60) else fee end,
    rules = case when p ? 'rules' then left(nullif(trim(p->>'rules'), ''), 1500) else rules end,
    updated_at = now()
  where id = p_set;
  return jsonb_build_object('ok', true);
end $$;

-- Team colours: any colour (hex), not just the preset list.
create or replace function private.street_team_color_guard() returns trigger language plpgsql set search_path to '' as $$
begin
  if new.color is null or new.color !~ '^#[0-9a-fA-F]{6}$' then new.color := '#BFFE00'; end if;
  return new;
end $$;
drop trigger if exists street_team_color_guard on public.street_teams;
create trigger street_team_color_guard before insert or update of color on public.street_teams for each row execute function private.street_team_color_guard();
drop trigger if exists street_side_color_guard on public.street_match_sides;
create trigger street_side_color_guard before insert or update of color on public.street_match_sides for each row execute function private.street_team_color_guard();

-- Group detail: the new profile fields.
create or replace function public.street_set_detail(p_slug text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare s public.street_sets; me public.street_set_members; can_view boolean; d date := (now() at time zone 'Africa/Lagos')::date; sess public.street_sessions;
begin
  select * into s from public.street_sets where slug = p_slug and status = 'active';
  if s.id is null then raise exception 'Set not found'; end if;
  me := private.street_me(s.id);
  can_view := s.visibility = 'public' or me.id is not null or private.current_user_is_admin();
  select * into sess from public.street_sessions where set_id = s.id and (status = 'open' or session_date = d) order by (status = 'open') desc, session_date desc limit 1;
  return jsonb_build_object(
    'set', jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name, 'description', s.description, 'location', s.location_name, 'day', s.playing_day, 'time', s.start_time,
            'team_size', s.team_size, 'match_minutes', s.match_minutes, 'team_mode', s.team_mode, 'visibility', s.visibility, 'membership_policy', s.membership_policy,
            'member_limit', s.member_limit, 'logo', s.logo_url, 'invite_code', case when private.street_can_admin(s.id) then s.invite_code end,
            'cover', s.cover_url, 'gallery', to_jsonb(s.gallery), 'schedule', s.schedule, 'kit_colors', s.kit_colors, 'whatsapp_url', case when can_view then s.whatsapp_url end,
            'instagram_url', s.instagram_url, 'fee', s.fee, 'rules', s.rules),
    'me', case when me.id is not null then jsonb_build_object('member_id', me.id, 'role', me.role, 'name', me.display_name) else
            (select jsonb_build_object('member_id', m.id, 'role', m.role, 'status', m.status) from public.street_set_members m where m.set_id = s.id and m.user_id = auth.uid()) end,
    'can_run', private.street_can_run(s.id), 'can_admin', private.street_can_admin(s.id), 'can_view', can_view,
    'members', case when can_view then coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.display_name, 'role', m.role, 'status', m.status, 'position', m.preferred_position, 'is_user', m.user_id is not null) order by m.role = 'owner' desc, m.display_name)
                 from public.street_set_members m where m.set_id = s.id and (m.status = 'active' or (m.status = 'pending' and private.street_can_admin(s.id)))), '[]'::jsonb) else '[]'::jsonb end,
    'teams', case when can_view then coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'color', t.color, 'captain_member_id', t.captain_member_id,
                 'members', coalesce((select jsonb_agg(tm.member_id) from public.street_team_members tm where tm.team_id = t.id and tm.to_date is null), '[]'::jsonb)) order by t.name)
                 from public.street_teams t where t.set_id = s.id and t.is_active), '[]'::jsonb) else '[]'::jsonb end,
    'session', case when sess.id is not null then jsonb_build_object('id', sess.id, 'date', sess.session_date, 'status', sess.status) end,
    'sessions', case when can_view then coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'date', x.session_date, 'status', x.status,
                 'matches', (select count(*) from public.street_matches m where m.session_id = x.id and m.status = 'finalized')) order by x.session_date desc)
                 from (select * from public.street_sessions where set_id = s.id order by session_date desc limit 30) x), '[]'::jsonb) else '[]'::jsonb end
  );
end $$;

-- ---------- 2. lineups: registered players only ----------
-- Every row saved into a competition lineup (draft, submit, legacy submit) must be a player registered for that team in
-- that competition. Eligibility (approved, not pending/suspended) is still checked at submission.
create or replace function private.lineup_registered_guard() returns trigger
language plpgsql security definer set search_path to '' as $$
declare m public.matches;
begin
  if auth.uid() is null then return new; end if;   -- background sync jobs (no signed-in user) are not affected
  select * into m from public.matches where id = new.match_id;
  if m.id is null or m.single_match_event_id is not null or m.waug_event_id is not null or m.tournament_id is null then return new; end if;
  if not exists (select 1 from public.tournament_players tp where tp.tournament_id = m.tournament_id and tp.team_id = new.team_id) then return new; end if;  -- no registered squad system for this team
  if nullif(new.tournament_player_id, '') is null then
    raise exception '% is not a registered player. Choose players from your registered squad for this competition.', coalesce(new.display_name, 'This player');
  end if;
  if not exists (select 1 from public.tournament_players tp where tp.id = new.tournament_player_id and tp.team_id = new.team_id and tp.tournament_id = m.tournament_id) then
    raise exception '% is not registered for this team in this competition.', coalesce(new.display_name, 'This player');
  end if;
  return new;
end $$;
drop trigger if exists lineup_registered_guard on public.match_lineup_players;
create trigger lineup_registered_guard before insert or update of tournament_player_id, team_id on public.match_lineup_players for each row execute function private.lineup_registered_guard();

-- The legacy submit path now applies the same eligibility rules as the main one.
do $d$ declare def text; nd text; begin
  def := pg_get_functiondef('public.submit_match_lineup(text,text,jsonb)'::regprocedure);
  if position('lineup_eligibility_v289' in def) = 0 then
    nd := replace(def, '  select id into v_lineup_id from public.match_lineup_submissions where match_id=p_match_id and team_id=p_team_id;',
      '  -- lineup_eligibility_v289
  if exists (select 1 from jsonb_array_elements(p_players) x left join public.tournament_players tp on tp.id = coalesce(x->>''tournament_player_id'', x->>''player_id'')
             where tp.id is null or tp.team_id <> p_team_id or tp.tournament_id is distinct from v_match.tournament_id
               or lower(trim(coalesce(tp.status, ''''))) in (''pending'', ''pending_approval'', ''submitted'', ''rejected'', ''declined'', ''suspended'', ''inactive'', ''released'', ''transferred_out'', ''withdrawn'')
               or lower(trim(coalesce(tp.registration_status, ''''))) in (''pending'', ''pending_approval'', ''submitted'', ''rejected'', ''declined'', ''suspended'', ''inactive'', ''released'', ''transferred_out'', ''withdrawn''))
  then raise exception ''Every player must be registered and approved for this team in this competition.''; end if;
  select id into v_lineup_id from public.match_lineup_submissions where match_id=p_match_id and team_id=p_team_id;');
    if nd = def then raise notice 'submit_match_lineup: anchor not found'; else execute nd; end if;
  end if;
end $d$;

-- ---------- 3+4. Match Desk events and stations ----------
-- Which part of the desk an event belongs to (official event types and analysis codes).
create or replace function private.skor_event_group(p text) returns text language sql immutable set search_path to '' as $$
  select case
    when lower(p) in ('pass_completed', 'pass_failed', 'progressive_pass', 'through_ball', 'long_pass_completed', 'dribble_completed', 'dribble_failed', 'carry', 'progressive_carry', 'ball_loss',
                      'pass', 'dribble', 'possession_loss') then 'Possession'
    when lower(p) in ('goal', 'penalty_goal', 'penalty_miss', 'assist', 'shot', 'shot_on_target', 'shot_off_target', 'shot_blocked', 'big_chance_created', 'big_chance_missed', 'key_pass', 'cross_completed',
                      'touch_in_box', 'foul_won', 'offside', 'corner', 'penalty_won', 'hit_woodwork', 'chance_created', 'cross') then 'Attack'
    when lower(p) in ('tackle_won', 'tackle_lost', 'interception', 'clearance', 'block', 'duel_won', 'duel_lost', 'aerial_duel_won', 'aerial_duel_lost', 'recovery', 'own_goal', 'penalty_conceded',
                      'goal_line_clearance', 'error_lead_to_shot', 'error_lead_to_goal', 'tackle', 'pressure', 'aerial_duel', 'ground_duel', 'last_man_action') then 'Defence'
    when lower(p) in ('goalkeeper_save', 'penalty_saved', 'goalkeeper_change', 'catch', 'punch', 'high_claim') then 'Goalkeeping'
    when lower(p) in ('foul', 'yellow_card', 'red_card', 'second_yellow_red', 'substitution', 'sub_on', 'sub_off', 'injury', 'incident') then 'Discipline'
    else 'Other' end;
$$;

create table if not exists public.match_desk_stations (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  user_id text, user_email text not null, display_name text,
  label text not null,
  team_side text not null default 'both' check (team_side in ('home', 'away', 'both')),
  groups text[] not null check (groups <@ array['Possession', 'Attack', 'Defence', 'Goalkeeping', 'Discipline']::text[] and cardinality(groups) > 0),
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
create index if not exists match_desk_stations_match_idx on public.match_desk_stations (match_id, status);
alter table public.match_desk_stations enable row level security;

-- Is the signed-in person on an active station for this match, team and part of the desk?
create or replace function private.skor_station_can(p_match text, p_team text, p_group text) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.match_desk_stations s join public.matches m on m.id = s.match_id
    where s.match_id = p_match and s.status = 'active' and p_group = any(s.groups)
      and (s.user_id = auth.uid()::text or lower(s.user_email) = lower(coalesce(auth.jwt()->>'email', '')))
      and (s.team_side = 'both' or (s.team_side = 'home' and p_team = m.home_team_id) or (s.team_side = 'away' and p_team = m.away_team_id)));
$$;

-- Official events: new types + station permission (works with or without the v286 referee patch).
do $d$ declare def text; nd text; begin
  def := pg_get_functiondef('public.core_record_match_event_v1(text,text,text,text,text,text,text,integer,integer,jsonb,uuid)'::regprocedure);
  nd := def;
  if position('penalty_won' in nd) = 0 then
    nd := replace(nd, '''incident'',''goalkeeper_change'')', '''incident'',''goalkeeper_change'',''penalty_won'',''penalty_conceded'',''hit_woodwork'',''error_lead_to_shot'',''error_lead_to_goal'',''goal_line_clearance'')');
  end if;
  if position('skor_station_can' in nd) = 0 then
    nd := regexp_replace(nd, 'and\s+not\s+private\.current_user_is_admin\(\)',
      'and not private.current_user_is_admin() and not private.skor_station_can(p_match_id, p_team_id, private.skor_event_group(lower(trim(coalesce(p_event_type, '''')))))');
  end if;
  if nd = def then raise notice 'core_record_match_event_v1: nothing changed';
  else
    if position('penalty_won' in nd) = 0 then raise notice 'core_record_match_event_v1: event list anchor not found'; end if;
    execute nd;
  end if;
end $d$;

-- Analysis events (passes, tackles, ...): station permission.
do $d$ declare def text; nd text; begin
  def := pg_get_functiondef('public.phase6_record_analysis_event(text,text,text,text,text,text[],text,integer,integer,text,numeric,numeric,uuid,jsonb,text)'::regprocedure);
  if position('skor_station_can' in def) = 0 then
    nd := replace(def, 'if not private.phase6_can_analyze_match(p_match_id,true) then',
      'if not (private.phase6_can_analyze_match(p_match_id,true) or private.skor_station_can(p_match_id, p_team_id, private.skor_event_group(p_event_code))) then');
    if nd = def then raise notice 'phase6_record_analysis_event: anchor not found'; else execute nd; end if;
  end if;
  def := pg_get_functiondef('public.phase6_delete_analysis_event(uuid,text)'::regprocedure);
  if position('skor_station_can' in def) = 0 then
    nd := replace(def, 'or (private.phase6_can_analyze_match(ev.match_id,true) and ev.analyst_id=auth.uid())',
      'or (private.phase6_can_analyze_match(ev.match_id,true) and ev.analyst_id=auth.uid()) or (private.skor_station_can(ev.match_id, ev.team_id, private.skor_event_group(ev.event_type)) and ev.analyst_id=auth.uid())');
    if nd = def then raise notice 'phase6_delete_analysis_event: anchor not found'; else execute nd; end if;
  end if;
  -- Undo: a station member can undo an official event they recorded themselves.
  def := pg_get_functiondef('public.operator_undo_match_event(text,uuid)'::regprocedure);
  if position('skor_station_can' in def) = 0 then
    nd := replace(def, 'if not private.phase5_can_operate_match(ev.match_id) then',
      'if not (private.phase5_can_operate_match(ev.match_id) or (ev.created_by = auth.uid() and private.skor_station_can(ev.match_id, ev.team_id, private.skor_event_group(ev.event_type)))) then');
    if nd = def then raise notice 'operator_undo_match_event: anchor not found'; else execute nd; end if;
  end if;
end $d$;

-- Organiser: list / add / revoke stations for a match.
create or replace function public.skor_desk_stations(p_match text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not (private.can_manage_match(p_match) or private.current_user_is_admin()) then raise exception 'Organisers only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'label', s.label, 'email', s.user_email, 'name', s.display_name, 'team_side', s.team_side, 'groups', s.groups, 'status', s.status,
      'linked', s.user_id is not null,
      'events', (select count(*) from public.match_events e where e.match_id = s.match_id and e.created_by::text = s.user_id) + (select count(*) from public.match_analysis_events a where a.match_id = s.match_id and a.analyst_id::text = s.user_id and a.deleted_at is null))
    order by s.created_at) from public.match_desk_stations s where s.match_id = p_match and s.status = 'active'), '[]'::jsonb);
end $$;

create or replace function public.skor_desk_station_save(p_match text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare em text := lower(trim(coalesce(p->>'email', ''))); u record; m public.matches; v_id uuid; grp text[];
begin
  if not (private.can_manage_match(p_match) or private.current_user_is_admin()) then raise exception 'Organisers only'; end if;
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  if em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Enter the person''s email'; end if;
  select coalesce(array_agg(g), '{}') into grp from jsonb_array_elements_text(coalesce(p->'groups', '[]'::jsonb)) g where g in ('Possession', 'Attack', 'Defence', 'Goalkeeping', 'Discipline');
  if cardinality(grp) = 0 then raise exception 'Choose at least one part of the desk'; end if;
  select id, coalesce(raw_user_meta_data->>'full_name', split_part(email, '@', 1)) nm into u from auth.users where lower(email) = em limit 1;
  insert into public.match_desk_stations (match_id, user_id, user_email, display_name, label, team_side, groups)
  values (p_match, u.id::text, em, u.nm, left(coalesce(nullif(trim(p->>'label'), ''), array_to_string(grp, ' + ')), 60),
    case when p->>'team_side' in ('home', 'away', 'both') then p->>'team_side' else 'both' end, grp)
  returning id into v_id;
  if u.id is not null then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id)
    values (u.id, 'match_desk', 'Match Desk station', 'You''re recording ' || left(coalesce(nullif(trim(p->>'label'), ''), array_to_string(grp, ' + ')), 60) || ' for ' || m.home_team_name || ' vs ' || m.away_team_name || '.',
      '/match-desk/' || m.id, 'match', m.id);
  end if;
  return jsonb_build_object('id', v_id, 'linked', u.id is not null);
end $$;

create or replace function public.skor_desk_station_remove(p_station uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare s public.match_desk_stations;
begin
  select * into s from public.match_desk_stations where id = p_station;
  if s.id is null then raise exception 'Station not found'; end if;
  if not (private.can_manage_match(s.match_id) or private.current_user_is_admin()) then raise exception 'Organisers only'; end if;
  update public.match_desk_stations set status = 'revoked' where id = p_station;
end $$;

-- Station page: the match, my parts of the desk and the players.
create or replace function public.skor_desk_station_context(p_match text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.matches; mine jsonb; lid text;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null then raise exception 'Match not found'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'label', s.label, 'team_side', s.team_side, 'groups', s.groups) order by s.created_at), '[]'::jsonb) into mine
  from public.match_desk_stations s where s.match_id = p_match and s.status = 'active'
    and (s.user_id = auth.uid()::text or lower(s.user_email) = lower(coalesce(auth.jwt()->>'email', '')));
  if jsonb_array_length(mine) = 0 and not (private.can_manage_match(p_match) or private.current_user_is_admin()) then raise exception 'You don''t have a Match Desk station for this match. Ask the organiser.'; end if;
  return jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'home', m.home_team_name, 'away', m.away_team_name, 'home_id', m.home_team_id, 'away_id', m.away_team_id, 'home_score', m.home_score, 'away_score', m.away_score,
      'status', m.status, 'period', m.match_period, 'minute', m.match_minute, 'clock_second', m.match_clock_second, 'clock_running', m.match_clock_running, 'clock_anchor', m.match_clock_anchor_at,
      'tournament_id', m.tournament_id, 'match_period', m.match_period,
      'home_logo', (select logo_url from public.teams where id = m.home_team_id), 'away_logo', (select logo_url from public.teams where id = m.away_team_id),
      'home_color', (select home_color from public.teams where id = m.home_team_id), 'away_color', (select home_color from public.teams where id = m.away_team_id)),
    'stations', mine,
    'players', coalesce(
      (select jsonb_agg(jsonb_build_object('tournament_player_id', p.tournament_player_id, 'display_name', p.display_name, 'jersey_number', p.jersey_number, 'team_id', p.team_id,
          'on_pitch', upper(coalesce(p.state, '')) = 'ACTIVE' or (p.started and p.exited_minute is null)) order by p.team_id, p.jersey_number)
       from public.match_player_participation p where p.match_id = p_match having count(*) > 0),
      (select jsonb_agg(jsonb_build_object('tournament_player_id', lp.tournament_player_id, 'display_name', lp.display_name, 'jersey_number', lp.jersey_number, 'team_id', lp.team_id, 'on_pitch', lp.is_starting) order by lp.team_id, lp.jersey_number)
       from public.match_lineup_players lp join public.match_lineup_submissions s on s.id::text = lp.lineup_id
       where s.match_id = p_match and upper(s.status) in ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'LOCKED', 'MATCH_STARTED', 'FINALIZED') having count(*) > 0),
      (select jsonb_agg(jsonb_build_object('tournament_player_id', tp.id, 'display_name', tp.display_name, 'jersey_number', tp.jersey_number, 'team_id', tp.team_id, 'on_pitch', true) order by tp.team_id, tp.jersey_number)
       from public.tournament_players tp where tp.tournament_id = m.tournament_id and tp.team_id in (m.home_team_id, m.away_team_id)),
      '[]'::jsonb));
end $$;

-- Link email-only stations to the account when the person opens the desk.
create or replace function public.skor_desk_station_claim(p_match text) returns void
language sql security definer set search_path to '' as $$
  update public.match_desk_stations set user_id = auth.uid()::text, display_name = coalesce(display_name, split_part(lower(coalesce(auth.jwt()->>'email', '')), '@', 1))
  where match_id = p_match and status = 'active' and user_id is null and lower(user_email) = lower(coalesce(auth.jwt()->>'email', '')) and auth.uid() is not null;
$$;

-- Organisers' match list shows which matches have stations.
grant execute on function public.skor_desk_stations(text), public.skor_desk_station_save(text, jsonb), public.skor_desk_station_remove(uuid),
  public.skor_desk_station_context(text), public.skor_desk_station_claim(text) to authenticated;
revoke execute on function public.skor_desk_stations(text), public.skor_desk_station_save(text, jsonb), public.skor_desk_station_remove(uuid),
  public.skor_desk_station_context(text), public.skor_desk_station_claim(text) from anon;
