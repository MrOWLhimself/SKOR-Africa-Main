-- Individual athlete registration for athlete sports (tennis, table tennis, badminton, squash, combat, board sports...).
-- An athlete (or a doubles pair) enters a tournament; the entry becomes a one-athlete (or two-athlete) "team" so the
-- existing fixtures, consoles, standings and player profiles work unchanged. Organisers approve or reject.
-- Gender, date of birth, contact details and club / school stay private (organisers only).

create table if not exists public.athlete_entries (
  team_id text primary key references public.teams(id) on delete cascade,
  tournament_id text not null references public.tournaments(id) on delete cascade,
  event_type text not null default 'singles' check (event_type in ('singles', 'doubles', 'mixed_doubles')),
  category text,
  club_or_school text,
  details jsonb not null default '[]'::jsonb,   -- [{tournament_player_id, gender, date_of_birth}]
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists athlete_entries_tournament on public.athlete_entries (tournament_id, status);
alter table public.athlete_entries enable row level security;
-- No direct table access: entries are read and written through the functions below.
revoke all on public.athlete_entries from anon, authenticated;

create or replace function private.athlete_entry_sport(p_tournament_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
    'sport', t.sport,
    'athlete_mode', coalesce(r.participant_mode = 'athlete', false)
      or lower(trim(coalesce(t.sport, ''))) in ('tennis', 'table tennis', 'badminton', 'squash', 'taekwondo', 'judo', 'boxing', 'karate', 'wrestling', 'chess', 'scrabble', 'ayo', 'snooker'),
    'doubles', lower(trim(coalesce(t.sport, ''))) in ('tennis', 'table tennis', 'badminton', 'squash'))
  from public.tournaments t
  left join public.sport_rule_profiles r on r.platform_sport_id = t.platform_sport_id and r.slug = 'platform-default' and r.status = 'active'
  where t.id = p_tournament_id
$$;

-- Public context for the entry page.
create or replace function public.skor_athlete_entry_context(p_tournament_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('id', t.id, 'name', t.name, 'sport', t.sport, 'status', t.status, 'registration_open', coalesce(t.registration_open, false),
    'start_date', t.start_date, 'max_entries', t.max_teams, 'competition_id', t.competition_id,
    'entries', (select count(*) from public.athlete_entries e where e.tournament_id = t.id and e.status <> 'rejected'),
    'my_entries', (select coalesce(jsonb_agg(jsonb_build_object('team_id', e.team_id, 'event_type', e.event_type, 'status', e.status, 'name', tm.name)), '[]'::jsonb)
      from public.athlete_entries e join public.teams tm on tm.id = e.team_id where e.tournament_id = t.id and e.created_by = auth.uid())
  ) || private.athlete_entry_sport(t.id)
  from public.tournaments t where t.id = p_tournament_id
$$;

-- p: {event_type, category, club_or_school, athlete: {full_name, gender, date_of_birth, phone, email, photo_url},
--     partner: {full_name, gender, date_of_birth, phone, email, photo_url}}
create or replace function public.skor_register_athlete(p_tournament_id text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t public.tournaments%rowtype; ctx jsonb; ev text := lower(coalesce(nullif(p ->> 'event_type', ''), 'singles'));
  a jsonb := coalesce(p -> 'athlete', '{}'::jsonb); b jsonb := coalesce(p -> 'partner', '{}'::jsonb); v_team text; p1 text; p2 text;
  nm text; em text; details jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in to enter' using errcode = '42501'; end if;
  select * into t from public.tournaments where id = p_tournament_id for update;
  if not found then raise exception 'Tournament not found'; end if;
  ctx := private.athlete_entry_sport(t.id);
  if not coalesce((ctx ->> 'athlete_mode')::boolean, false) then raise exception 'This competition takes team entries, not individual athletes'; end if;
  if not coalesce(t.registration_open, false) or lower(coalesce(t.status, '')) in ('completed', 'cancelled', 'canceled', 'ended') then raise exception 'Entries are closed'; end if;
  if ev not in ('singles', 'doubles', 'mixed_doubles') then raise exception 'Choose singles or doubles'; end if;
  if ev <> 'singles' and not coalesce((ctx ->> 'doubles')::boolean, false) then raise exception 'This sport has no doubles'; end if;
  if length(trim(coalesce(a ->> 'full_name', ''))) not between 3 and 80 then raise exception 'Enter the athlete''s full name'; end if;
  if length(regexp_replace(coalesce(a ->> 'phone', ''), '\D', '', 'g')) not between 7 and 15 then raise exception 'Enter a valid phone number'; end if;
  if ev <> 'singles' and length(trim(coalesce(b ->> 'full_name', ''))) not between 3 and 80 then raise exception 'Enter your partner''s full name'; end if;
  if ev = 'mixed_doubles' and lower(coalesce(a ->> 'gender', '')) = lower(coalesce(b ->> 'gender', '')) then raise exception 'Mixed doubles needs one male and one female athlete'; end if;
  if exists (select 1 from public.athlete_entries e where e.tournament_id = t.id and e.created_by = auth.uid() and e.event_type = ev and e.status in ('pending', 'approved')) then
    raise exception 'You already have an entry in this event';
  end if;
  if t.max_teams is not null and (select count(*) from public.athlete_entries e where e.tournament_id = t.id and e.status in ('pending', 'approved')) >= t.max_teams then
    raise exception 'The entry list is full';
  end if;
  nm := initcap(trim(a ->> 'full_name')) || case when ev <> 'singles' then ' / ' || initcap(trim(b ->> 'full_name')) else '' end;
  select email into em from auth.users where id = auth.uid();

  insert into public.teams (id, name, tournament_id, season_id, competition_id, captain_name, captain_whatsapp, registration_status, manager_user_id, manager_email,
    created_by, registration_source, registration_kind, coach_name)
  values (gen_random_uuid()::text, nm, t.id, t.season_id, t.competition_id, initcap(trim(a ->> 'full_name')), trim(a ->> 'phone'), 'Pending', auth.uid()::text, em,
    auth.uid(), 'athlete_self', 'athlete_entry', nullif(trim(coalesce(p ->> 'club_or_school', '')), ''))
  returning id into v_team;

  insert into public.tournament_players (id, tournament_id, season_id, competition_id, team_id, display_name, player_phone, player_email, photo_url,
    user_id, status, registration_status, source)
  values (gen_random_uuid()::text, t.id, t.season_id, t.competition_id, v_team, initcap(trim(a ->> 'full_name')), trim(a ->> 'phone'),
    coalesce(nullif(trim(a ->> 'email'), ''), em), nullif(a ->> 'photo_url', ''), auth.uid()::text, 'pending_approval', 'pending', 'athlete_entry')
  returning id into p1;
  if ev <> 'singles' then
    insert into public.tournament_players (id, tournament_id, season_id, competition_id, team_id, display_name, player_phone, player_email, photo_url,
      status, registration_status, source)
    values (gen_random_uuid()::text, t.id, t.season_id, t.competition_id, v_team, initcap(trim(b ->> 'full_name')), nullif(trim(coalesce(b ->> 'phone', '')), ''),
      nullif(trim(coalesce(b ->> 'email', '')), ''), nullif(b ->> 'photo_url', ''), 'pending_approval', 'pending', 'athlete_entry')
    returning id into p2;
  end if;
  details := jsonb_build_array(jsonb_build_object('tournament_player_id', p1, 'gender', nullif(a ->> 'gender', ''), 'date_of_birth', nullif(a ->> 'date_of_birth', '')))
    || case when p2 is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('tournament_player_id', p2, 'gender', nullif(b ->> 'gender', ''), 'date_of_birth', nullif(b ->> 'date_of_birth', ''))) end;
  insert into public.athlete_entries (team_id, tournament_id, event_type, category, club_or_school, details)
  values (v_team, t.id, ev, nullif(trim(coalesce(p ->> 'category', '')), ''), nullif(trim(coalesce(p ->> 'club_or_school', '')), ''), details);
  return jsonb_build_object('team_id', v_team, 'name', nm, 'status', 'pending');
end $$;

-- Organiser list (with contacts).
create or replace function public.skor_athlete_entries(p_tournament_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not (private.can_manage_tournament(p_tournament_id) or coalesce(public.is_admin(), false)) then raise exception 'Tournament organiser access required' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('team_id', e.team_id, 'name', tm.name, 'event_type', e.event_type, 'category', e.category, 'club_or_school', e.club_or_school,
      'status', e.status, 'review_note', e.review_note, 'created_at', e.created_at,
      'players', (select coalesce(jsonb_agg(jsonb_build_object('id', tp.id, 'name', tp.display_name, 'phone', tp.player_phone, 'email', tp.player_email, 'photo_url', tp.photo_url,
          'gender', d ->> 'gender', 'date_of_birth', d ->> 'date_of_birth')), '[]'::jsonb)
        from jsonb_array_elements(e.details) d join public.tournament_players tp on tp.id = d ->> 'tournament_player_id'))
      order by e.created_at)
    from public.athlete_entries e join public.teams tm on tm.id = e.team_id where e.tournament_id = p_tournament_id), '[]'::jsonb);
end $$;

-- approve | reject (reason) | withdraw (by the athlete)
create or replace function public.skor_review_athlete_entry(p_team_id text, p_action text, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare e public.athlete_entries%rowtype;
begin
  select * into e from public.athlete_entries where team_id = p_team_id for update;
  if not found then raise exception 'Entry not found'; end if;
  if p_action = 'withdraw' then
    if e.created_by is distinct from auth.uid() then raise exception 'Only the athlete who entered can withdraw' using errcode = '42501'; end if;
  elsif not (private.can_manage_tournament(e.tournament_id) or coalesce(public.is_admin(), false)) then
    raise exception 'Tournament organiser access required' using errcode = '42501';
  end if;
  if p_action not in ('approve', 'reject', 'withdraw') then raise exception 'Unknown action'; end if;
  if p_action = 'reject' and length(trim(coalesce(p_note, ''))) < 5 then raise exception 'Give a reason'; end if;
  update public.athlete_entries set status = case p_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'withdrawn' end,
    review_note = nullif(trim(coalesce(p_note, '')), ''), reviewed_by = auth.uid(), reviewed_at = now() where team_id = p_team_id;
  update public.teams set registration_status = case p_action when 'approve' then 'Approved' when 'reject' then 'Rejected' else 'Withdrawn' end where id = p_team_id;
  update public.tournament_players set status = case p_action when 'approve' then 'active' when 'reject' then 'rejected' else 'withdrawn' end,
    registration_status = case p_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'withdrawn' end
  where team_id = p_team_id;
  return jsonb_build_object('team_id', p_team_id, 'status', case p_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'withdrawn' end);
end $$;

revoke all on function public.skor_register_athlete(text, jsonb) from public, anon;
revoke all on function public.skor_athlete_entries(text) from public, anon;
revoke all on function public.skor_review_athlete_entry(text, text, text) from public, anon;
grant execute on function public.skor_register_athlete(text, jsonb) to authenticated;
grant execute on function public.skor_athlete_entries(text) to authenticated;
grant execute on function public.skor_review_athlete_entry(text, text, text) to authenticated;
grant execute on function public.skor_athlete_entry_context(text) to anon, authenticated;
