-- v296: Match Desk analysts per fixture as well as per competition, managed from the admin dashboard
-- (/admin/match-analysts). Several analysts can cover the same fixture or competition. Needs v295.

alter table public.match_desk_analysts add column if not exists match_id text references public.matches(id) on delete cascade;
alter table public.match_desk_analysts add column if not exists note text;
drop index if exists public.match_desk_analysts_uq;
create unique index if not exists match_desk_analysts_scope_uq on public.match_desk_analysts (user_id, coalesce(tournament_id, '*'), coalesce(match_id, '*'));
create index if not exists match_desk_analysts_match_idx on public.match_desk_analysts (match_id) where match_id is not null;

-- A fixture assignment covers that match only; a competition assignment covers all its matches; neither = everything.
create or replace function private.skor_desk_analyst(p_match text) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and exists (select 1 from public.match_desk_analysts a where a.user_id = auth.uid()
    and (a.match_id = p_match
      or (a.match_id is null and (a.tournament_id is null or a.tournament_id = (select m.tournament_id from public.matches m where m.id = p_match)))));
$$;

create or replace function public.skor_desk_access() returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('admin', coalesce(private.current_user_is_admin(), false),
    'analyst', exists (select 1 from public.match_desk_analysts a where a.user_id = auth.uid()),
    'all', exists (select 1 from public.match_desk_analysts a where a.user_id = auth.uid() and a.tournament_id is null and a.match_id is null),
    'tournaments', coalesce((select jsonb_agg(distinct jsonb_build_object('id', t.id, 'name', t.name)) from public.match_desk_analysts a join public.tournaments t on t.id = a.tournament_id
       where a.user_id = auth.uid() and a.match_id is null), '[]'::jsonb),
    'matches', coalesce((select jsonb_agg(a.match_id) from public.match_desk_analysts a where a.user_id = auth.uid() and a.match_id is not null), '[]'::jsonb));
$$;

create or replace function public.skor_desk_analysts() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not coalesce(private.current_user_is_admin(), false) then raise exception 'SKOR admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'email', u.email,
      'name', coalesce(nullif(au.full_name, ''), split_part(u.email, '@', 1)), 'note', a.note,
      'tournament_id', coalesce(a.tournament_id, m.tournament_id), 'tournament', coalesce(t.name, mt.name, 'All competitions'),
      'match_id', a.match_id, 'match', case when m.id is null then null else m.home_team_name || ' vs ' || m.away_team_name end,
      'match_date', m.match_date, 'match_time', m.match_time, 'match_status', m.status,
      'scope', case when a.match_id is not null then 'fixture' when a.tournament_id is not null then 'competition' else 'all' end,
      'created_at', a.created_at) order by coalesce(t.name, mt.name), m.match_date nulls first, a.created_at desc)
    from public.match_desk_analysts a join auth.users u on u.id = a.user_id
    left join public.app_users au on au.id = a.user_id::text
    left join public.tournaments t on t.id = a.tournament_id
    left join public.matches m on m.id = a.match_id
    left join public.tournaments mt on mt.id = m.tournament_id), '[]'::jsonb);
end $$;

drop function if exists public.skor_desk_analyst_grant(text, text);
-- p_matches given: one assignment per fixture. Otherwise p_tournament (null = all competitions).
create or replace function public.skor_desk_analyst_grant(p_email text, p_tournament text default null, p_matches text[] default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare uid uuid; tname text; n int := 0; k int; mid text; what text;
begin
  if not coalesce(private.current_user_is_admin(), false) then raise exception 'SKOR admins only'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(coalesce(p_email, '')));
  if uid is null then raise exception 'No SKOR account for %. Ask them to sign up first.', p_email; end if;
  if coalesce(cardinality(p_matches), 0) > 0 then
    foreach mid in array p_matches loop
      if not exists (select 1 from public.matches where id = mid) then raise exception 'Fixture not found'; end if;
      insert into public.match_desk_analysts (user_id, match_id, note) values (uid, mid, nullif(trim(p_note), ''))
      on conflict (user_id, coalesce(tournament_id, '*'), coalesce(match_id, '*')) do nothing;
      get diagnostics k = row_count; n := n + k;
    end loop;
    if cardinality(p_matches) = 1 then
      select m.home_team_name || ' vs ' || m.away_team_name into what from public.matches m where m.id = p_matches[1];
    else what := cardinality(p_matches) || ' fixtures'; end if;
  else
    if nullif(p_tournament, '') is not null then
      select name into tname from public.tournaments where id = p_tournament;
      if tname is null then raise exception 'Competition not found'; end if;
    end if;
    insert into public.match_desk_analysts (user_id, tournament_id, note) values (uid, nullif(p_tournament, ''), nullif(trim(p_note), ''))
    on conflict (user_id, coalesce(tournament_id, '*'), coalesce(match_id, '*')) do nothing;
    get diagnostics n = row_count;
    what := coalesce(tname, 'all competitions');
  end if;
  if n > 0 then
    insert into public.app_notifications (user_id, type, title, body, action_url, entity_type)
    values (uid, 'match_desk', 'Match Desk access', 'You are a Match Desk analyst for ' || what || '. Open the Match Desk to record events; the organiser starts and ends each match.', '/admin/match-desk', 'match_desk');
  end if;
  return jsonb_build_object('ok', true, 'added', n);
end $$;

grant execute on function public.skor_desk_access(), public.skor_desk_analysts(), public.skor_desk_analyst_grant(text, text, text[], text) to authenticated;
revoke execute on function public.skor_desk_access(), public.skor_desk_analysts(), public.skor_desk_analyst_grant(text, text, text[], text) from anon;
