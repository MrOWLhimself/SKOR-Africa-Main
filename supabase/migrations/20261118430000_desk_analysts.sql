-- v295: Match Desk analysts. SKOR admins can let a person use the admin Match Desk for one competition (or all):
-- record every event (official and analysis), possession, undo their own entries. They cannot start/end matches,
-- change results or open any other admin page.

create table if not exists public.match_desk_analysts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  tournament_id text references public.tournaments(id) on delete cascade,   -- null = every competition
  granted_by uuid default auth.uid(), created_at timestamptz not null default now()
);
create unique index if not exists match_desk_analysts_uq on public.match_desk_analysts (user_id, coalesce(tournament_id, '*'));
alter table public.match_desk_analysts enable row level security;

create or replace function private.skor_desk_analyst(p_match text) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and exists (select 1 from public.match_desk_analysts a where a.user_id = auth.uid()
    and (a.tournament_id is null or a.tournament_id = (select m.tournament_id from public.matches m where m.id = p_match)));
$$;

-- Stations check (used by official events, analysis events and undo) also lets analysts through, for any team and part.
create or replace function private.skor_station_can(p_match text, p_team text, p_group text) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and (private.skor_desk_analyst(p_match) or exists (
    select 1 from public.match_desk_stations s join public.matches m on m.id = s.match_id
    where s.match_id = p_match and s.status = 'active' and p_group = any(s.groups)
      and (s.user_id = auth.uid()::text or lower(s.user_email) = lower(coalesce(auth.jwt()->>'email', '')))
      and (s.team_side = 'both' or (s.team_side = 'home' and p_team = m.home_team_id) or (s.team_side = 'away' and p_team = m.away_team_id))));
$$;

-- Analysis (passes, tackles...) and the lineup/participation list.
create or replace function private.phase6_can_analyze_match(p_match_id text, p_write boolean default false) returns boolean
language sql stable security definer set search_path to '' as $$
  select private.current_user_is_admin()
    or private.can_manage_tournament((select tournament_id from public.matches where id = p_match_id))
    or private.phase5_user_has_assignment(p_match_id, array['MATCH_ANALYST', 'ASSISTANT_ANALYST'], p_write)
    or private.skor_desk_analyst(p_match_id);
$$;

-- Possession tracking on the desk.
do $d$ declare def text; nd text; f text; begin
  foreach f in array array['public.skor_match_possession(text)', 'public.skor_set_match_possession(text,text,integer)'] loop
    begin
      def := pg_get_functiondef(f::regprocedure);
      if position('skor_desk_analyst' in def) = 0 then
        nd := regexp_replace(def, 'private\.current_user_is_admin\(\)', '(private.current_user_is_admin() or private.skor_desk_analyst(p_match_id))');
        if nd = def then raise notice '%: anchor not found', f; else execute nd; end if;
      end if;
    exception when undefined_function then raise notice '% not found', f; end;
  end loop;
end $d$;

-- Who can open the desk, and for which competitions.
create or replace function public.skor_desk_access() returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('admin', coalesce(private.current_user_is_admin(), false),
    'analyst', exists (select 1 from public.match_desk_analysts a where a.user_id = auth.uid()),
    'all', exists (select 1 from public.match_desk_analysts a where a.user_id = auth.uid() and a.tournament_id is null),
    'tournaments', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name)) from public.match_desk_analysts a join public.tournaments t on t.id = a.tournament_id where a.user_id = auth.uid()), '[]'::jsonb));
$$;

create or replace function public.skor_desk_analysts() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not coalesce(private.current_user_is_admin(), false) then raise exception 'SKOR admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'email', u.email, 'name', coalesce(au.full_name, split_part(u.email, '@', 1)), 'tournament_id', a.tournament_id,
      'tournament', coalesce(t.name, 'All competitions'), 'created_at', a.created_at) order by a.created_at desc)
    from public.match_desk_analysts a join auth.users u on u.id = a.user_id left join public.app_users au on au.id = a.user_id::text left join public.tournaments t on t.id = a.tournament_id), '[]'::jsonb);
end $$;

-- Analysts can read submitted lineups for matches they cover (the desk shows each team's lineup status).
drop policy if exists lineup_submission_desk_analyst_select on public.match_lineup_submissions;
create policy lineup_submission_desk_analyst_select on public.match_lineup_submissions
  for select to authenticated using (private.skor_desk_analyst(match_id));


create or replace function public.skor_desk_analyst_grant(p_email text, p_tournament text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare uid uuid; v_id uuid; tname text;
begin
  if not coalesce(private.current_user_is_admin(), false) then raise exception 'SKOR admins only'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(coalesce(p_email, '')));
  if uid is null then raise exception 'No SKOR account with that email. Ask them to sign up first.'; end if;
  if nullif(p_tournament, '') is not null then
    select name into tname from public.tournaments where id = p_tournament;
    if tname is null then raise exception 'Competition not found'; end if;
  end if;
  insert into public.match_desk_analysts (user_id, tournament_id) values (uid, nullif(p_tournament, ''))
  on conflict (user_id, coalesce(tournament_id, '*')) do nothing returning id into v_id;
  insert into public.app_notifications (user_id, type, title, body, action_url, entity_type)
  values (uid, 'match_desk', 'Match Desk access', 'You can now record matches on the SKOR Match Desk' || coalesce(' for ' || tname, '') || '. The organiser starts and ends each match; you record the events.', '/admin/match-desk', 'match_desk');
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.skor_desk_analyst_revoke(p_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not coalesce(private.current_user_is_admin(), false) then raise exception 'SKOR admins only'; end if;
  delete from public.match_desk_analysts where id = p_id;
end $$;

grant execute on function public.skor_desk_access(), public.skor_desk_analysts(), public.skor_desk_analyst_grant(text, text), public.skor_desk_analyst_revoke(uuid) to authenticated;
revoke execute on function public.skor_desk_access(), public.skor_desk_analysts(), public.skor_desk_analyst_grant(text, text), public.skor_desk_analyst_revoke(uuid) from anon;

-- Requested: kissizko@gmail.com as Match Desk analyst for Inter Hostel Football League Season 6.
insert into public.match_desk_analysts (user_id, tournament_id, granted_by)
select u.id, 'f83b5470-8da8-4192-a4e1-da641a5fcd87', null from auth.users u where lower(u.email) = 'kissizko@gmail.com'
on conflict (user_id, coalesce(tournament_id, '*')) do nothing;
insert into public.app_notifications (user_id, type, title, body, action_url, entity_type)
select u.id, 'match_desk', 'Match Desk access', 'You can now record matches on the SKOR Match Desk for Inter Hostel Football League Season 6. The organiser starts and ends each match; you record the events.', '/admin/match-desk', 'match_desk'
from auth.users u where lower(u.email) = 'kissizko@gmail.com'
  and not exists (select 1 from public.app_notifications n where n.user_id = u.id and n.type = 'match_desk');
