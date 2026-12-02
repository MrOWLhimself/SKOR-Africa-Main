-- v336: coach accounts. Safe to re-run.
-- A coach creates a profile, asks to be linked to a team (head coach, assistant, goalkeeper coach, fitness coach),
-- and the team manager / organiser approves. Approved head and assistant coaches can prepare and submit lineups
-- (lineups only, not full team management). Coaches get a dashboard with their fixtures, an opponent scout report
-- built from SKOR records, and a public coach CV with their record at every team.

alter table public.coach_profiles add column if not exists slug text;
alter table public.coach_profiles add column if not exists is_public boolean not null default true;
alter table public.coach_profiles add column if not exists preferred_formation text;
alter table public.coach_profiles add column if not exists specialties text;
create unique index if not exists coach_profiles_slug_idx on public.coach_profiles (slug) where slug is not null;
create unique index if not exists coach_profiles_one_per_user on public.coach_profiles (user_id) where user_id is not null;

create table if not exists public.coach_team_links (
  id uuid primary key default gen_random_uuid(),
  coach_id text not null references public.coach_profiles(id) on delete cascade,
  team_id text not null,
  tournament_id text,
  role text not null default 'head_coach' check (role in ('head_coach', 'assistant_coach', 'goalkeeper_coach', 'fitness_coach')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'ended')),
  requested_by uuid,
  decided_by uuid,
  decided_at timestamptz,
  decision_reason text,
  created_at timestamptz not null default now()
);
create unique index if not exists coach_team_links_one_open on public.coach_team_links (coach_id, team_id) where status in ('pending', 'approved');
create index if not exists coach_team_links_team_idx on public.coach_team_links (team_id, status);
alter table public.coach_team_links enable row level security; -- no policies: only through the functions below
revoke all on public.coach_team_links from anon, authenticated;

-- Coach of a team (signed-in user): a club-role coach (existing rule, used by team passes) or an approved head/assistant
-- coach link from this migration. Keeps the original parameter name.
create or replace function private.is_team_coach(p_team text) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and (
    exists (select 1 from public.teams t join public.club_roles cr on cr.club_id = t.club_id
            where t.id = p_team and cr.status = 'active' and lower(cr.role) in ('coach', 'head_coach', 'assistant_coach')
              and (cr.user_id = auth.uid()::text or lower(cr.user_email) = lower(nullif(auth.jwt()->>'email', ''))))
    or exists (select 1 from public.coach_team_links l join public.coach_profiles c on c.id = l.coach_id
               where l.team_id = p_team and l.status = 'approved' and l.role in ('head_coach', 'assistant_coach') and c.user_id = auth.uid()));
$$;

-- Coaches may prepare and submit lineups for their teams.
do $$
declare v text; n text;
begin
  v := replace(pg_get_functiondef('private.phase3_can_prepare_lineup(text,text)'::regprocedure), chr(13), '');
  if position('is_team_coach' in v) = 0 then
    n := replace(v, $a$      or private.can_manage_team(p_team_id)$a$, $b$      or private.can_manage_team(p_team_id)
      or private.is_team_coach(p_team_id)$b$);
    if n = v then raise exception 'phase3_can_prepare_lineup: anchor not found; not patched'; end if;
    execute n;
  end if;
end $$;

-- Coach: my profile (null when none yet).
create or replace function public.skor_my_coach_profile() returns jsonb
language sql stable security definer set search_path to '' as $$
  select to_jsonb(c) - 'created_by' from public.coach_profiles c where c.user_id = auth.uid() limit 1;
$$;

-- Coach: create or update my profile.
create or replace function public.skor_save_coach_profile(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c public.coach_profiles%rowtype; nm text := trim(coalesce(p->>'display_name', '')); base text; s text; i int := 1;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if nm = '' then raise exception 'Enter your name'; end if;
  select * into c from public.coach_profiles where user_id = auth.uid();
  if not found then
    base := trim(both '-' from regexp_replace(lower(nm), '[^a-z0-9]+', '-', 'g'));
    if base = '' then base := 'coach'; end if;
    s := base;
    while exists (select 1 from public.coach_profiles where slug = s) loop i := i + 1; s := base || '-' || i; end loop;
    insert into public.coach_profiles (user_id, display_name, slug, created_by) values (auth.uid(), nm, s, auth.uid()) returning * into c;
  end if;
  update public.coach_profiles set display_name = nm,
    photo_url = nullif(trim(coalesce(p->>'photo_url', photo_url, '')), ''),
    association = nullif(trim(coalesce(p->>'association', '')), ''), state = nullif(trim(coalesce(p->>'state', '')), ''),
    country = coalesce(nullif(trim(coalesce(p->>'country', '')), ''), country),
    license_level = nullif(trim(coalesce(p->>'license_level', '')), ''),
    years_experience = greatest(0, least(60, coalesce(nullif(p->>'years_experience', '')::int, years_experience, 0))),
    bio = nullif(trim(coalesce(p->>'bio', '')), ''), preferred_formation = nullif(trim(coalesce(p->>'preferred_formation', '')), ''),
    specialties = nullif(trim(coalesce(p->>'specialties', '')), ''),
    is_public = coalesce((p->>'is_public')::boolean, is_public), updated_at = now()
  where id = c.id returning * into c;
  return to_jsonb(c) - 'created_by';
end $$;

-- Coach: find a team to join (live or upcoming competitions).
create or replace function public.skor_coach_team_search(p_q text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb) from (
    select jsonb_build_object('id', tm.id, 'name', tm.name, 'logo', tm.logo_url, 'tournament_id', t.id, 'tournament', t.name) x
    from public.teams tm join public.tournaments t on t.id = tm.tournament_id
    where length(trim(coalesce(p_q, ''))) >= 2 and tm.name ilike '%' || trim(p_q) || '%'
      and lower(coalesce(t.status, '')) not in ('ended', 'completed', 'archived', 'cancelled', 'deleted')
      and lower(coalesce(tm.registration_status, '')) not in ('withdrawn', 'disqualified', 'expelled', 'rejected')
    limit 20) q;
$$;

-- Coach: ask to be linked to a team. Auto-approved when the caller already manages the team.
create or replace function public.skor_request_coach_team(p_team_id text, p_role text default 'head_coach') returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c public.coach_profiles%rowtype; tm public.teams%rowtype; auto boolean; lid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into c from public.coach_profiles where user_id = auth.uid();
  if not found then raise exception 'Create your coach profile first'; end if;
  select * into tm from public.teams where id = p_team_id;
  if not found then raise exception 'Team not found'; end if;
  if p_role not in ('head_coach', 'assistant_coach', 'goalkeeper_coach', 'fitness_coach') then raise exception 'Choose your role'; end if;
  if exists (select 1 from public.coach_team_links where coach_id = c.id and team_id = p_team_id and status in ('pending', 'approved')) then
    raise exception 'You already asked to join this team';
  end if;
  auto := coalesce(private.can_manage_team(p_team_id), false);
  insert into public.coach_team_links (coach_id, team_id, tournament_id, role, status, requested_by, decided_by, decided_at)
  values (c.id, p_team_id, tm.tournament_id, p_role, case when auto then 'approved' else 'pending' end, auth.uid(),
          case when auto then auth.uid() end, case when auto then now() end)
  returning id into lid;
  return jsonb_build_object('id', lid, 'status', case when auto then 'approved' else 'pending' end);
end $$;

-- Team manager / organiser / admin: coach requests they can decide.
create or replace function public.skor_coach_link_requests(p_tournament_id text default null) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'coach', c.display_name, 'coach_slug', coalesce(c.slug, c.id), 'photo', c.photo_url,
      'license', c.license_level, 'experience', c.years_experience, 'role', l.role, 'team', tm.name, 'team_id', tm.id,
      'tournament', t.name, 'requested_at', l.created_at) order by l.created_at), '[]'::jsonb)
  from public.coach_team_links l join public.coach_profiles c on c.id = l.coach_id
  join public.teams tm on tm.id = l.team_id left join public.tournaments t on t.id = tm.tournament_id
  where l.status = 'pending' and (p_tournament_id is null or tm.tournament_id = p_tournament_id)
    and coalesce(private.can_manage_team(l.team_id), false);
$$;

create or replace function public.skor_decide_coach_link(p_link_id uuid, p_approve boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l public.coach_team_links%rowtype;
begin
  select * into l from public.coach_team_links where id = p_link_id for update;
  if not found then raise exception 'Request not found'; end if;
  if not coalesce(private.can_manage_team(l.team_id), false) then raise exception 'Only the team manager or organiser can decide this'; end if;
  if l.status <> 'pending' then raise exception 'This request was already %', l.status; end if;
  update public.coach_team_links set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now(),
    decision_reason = nullif(trim(coalesce(p_reason, '')), '') where id = l.id;
  return jsonb_build_object('id', l.id, 'status', case when p_approve then 'approved' else 'rejected' end);
end $$;

-- Coach: leave a team, or cancel a pending request.
create or replace function public.skor_end_coach_link(p_link_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.coach_team_links l set status = 'ended', decided_at = now()
   from public.coach_profiles c where c.id = l.coach_id and l.id = p_link_id and l.status in ('pending', 'approved')
     and (c.user_id = auth.uid() or coalesce(private.can_manage_team(l.team_id), false));
  if not found then raise exception 'Not found or not yours'; end if;
end $$;

-- Coach dashboard: my teams, their next fixtures with lineup status, suspensions, recent results.
create or replace function public.skor_coach_dashboard() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare c public.coach_profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into c from public.coach_profiles where user_id = auth.uid();
  if not found then return jsonb_build_object('profile', null); end if;
  return jsonb_build_object('profile', to_jsonb(c) - 'created_by',
    'teams', coalesce((select jsonb_agg(jsonb_build_object(
        'link_id', l.id, 'role', l.role, 'status', l.status, 'team_id', tm.id, 'team', tm.name, 'logo', tm.logo_url,
        'tournament_id', t.id, 'tournament', t.name,
        'position', (select s.rank_position from public.standings s where s.tournament_id = tm.tournament_id and s.team_id = tm.id and s.stage_id is null limit 1),
        'suspended', (select count(*) from public.season_player_discipline d where d.team_id = tm.id and d.status = 'active'),
        'next', coalesce((select jsonb_agg(jsonb_build_object('match_id', m.id, 'date', m.match_date, 'time', m.match_time, 'venue', m.venue,
              'round', coalesce(m.round_name, m.stage), 'home', m.home_team_id = tm.id,
              'opponent', case when m.home_team_id = tm.id then m.away_team_name else m.home_team_name end,
              'opponent_id', case when m.home_team_id = tm.id then m.away_team_id else m.home_team_id end,
              'lineup', coalesce((select ls.status from public.match_lineup_submissions ls where ls.match_id = m.id and ls.team_id = tm.id), 'MISSING'))
              order by m.match_date nulls last, m.match_time)
            from (select * from public.matches m0 where tm.id in (m0.home_team_id, m0.away_team_id)
                  and lower(coalesce(m0.status, '')) in ('scheduled', 'upcoming', 'pending', 'live')
                  order by m0.match_date nulls last, m0.match_time limit 3) m), '[]'::jsonb),
        'recent', coalesce((select jsonb_agg(jsonb_build_object('match_id', m.id, 'date', m.match_date,
              'opponent', case when m.home_team_id = tm.id then m.away_team_name else m.home_team_name end,
              'gf', case when m.home_team_id = tm.id then m.home_score else m.away_score end,
              'ga', case when m.home_team_id = tm.id then m.away_score else m.home_score end) order by m.match_date desc)
            from (select * from public.matches m0 where tm.id in (m0.home_team_id, m0.away_team_id) and lower(coalesce(m0.status, '')) = 'completed'
                  order by m0.match_date desc nulls last limit 3) m), '[]'::jsonb))
      order by (l.status = 'approved') desc, l.created_at desc)
      from public.coach_team_links l join public.teams tm on tm.id = l.team_id left join public.tournaments t on t.id = tm.tournament_id
      where l.coach_id = c.id and l.status in ('pending', 'approved')), '[]'::jsonb));
end $$;

-- Opponent scout report for a fixture, from the point of view of p_team_id. Available to whoever can prepare
-- p_team_id's lineup (manager, organiser, approved coach, admin).
create or replace function public.skor_opponent_report(p_match_id text, p_team_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.matches%rowtype; opp text; opp_name text; half int;
begin
  if not coalesce(private.phase3_can_prepare_lineup(p_match_id, p_team_id), false) then raise exception 'Only this team''s coach or manager can see the scout report'; end if;
  select * into m from public.matches where id = p_match_id;
  opp := case when m.home_team_id = p_team_id then m.away_team_id else m.home_team_id end;
  opp_name := case when m.home_team_id = p_team_id then m.away_team_name else m.home_team_name end;
  if opp is null then return jsonb_build_object('match', jsonb_build_object('id', m.id), 'opponent', null, 'note', 'The opponent is not decided yet'); end if;
  half := coalesce(nullif(m.period_duration_minutes, 0), nullif((select period_duration_minutes from public.tournaments where id = m.tournament_id), 0), 45);
  return (with games as (
      select g.*, case when g.home_team_id = opp then g.home_score else g.away_score end gf,
             case when g.home_team_id = opp then g.away_score else g.home_score end ga,
             case when g.home_team_id = opp then g.away_team_name else g.home_team_name end vs
      from public.matches g where opp in (g.home_team_id, g.away_team_id) and lower(coalesce(g.status, '')) = 'completed' and g.id <> m.id
        and coalesce(g.result_type, '') not in ('withdrawal')
    ), goals as (
      select e.minute, (e.event_type in ('goal', 'penalty_goal') and e.team_id = opp) or (e.event_type = 'own_goal' and e.team_id <> opp) scored
      from public.match_events e join games g on g.id = e.match_id
      where e.event_type in ('goal', 'penalty_goal', 'own_goal') and private.event_is_verified(e.status) and upper(coalesce(e.period, '')) not in ('PENALTIES', 'PENALTY_SHOOTOUT')
    )
    select jsonb_build_object(
      'match', jsonb_build_object('id', m.id, 'date', m.match_date, 'time', m.match_time, 'venue', m.venue, 'round', coalesce(m.round_name, m.stage)),
      'opponent', jsonb_build_object('id', opp, 'name', opp_name, 'logo', (select logo_url from public.teams where id = opp),
         'position', (select s.rank_position from public.standings s where s.tournament_id = m.tournament_id and s.team_id = opp and s.stage_id is null limit 1)),
      'record', (select jsonb_build_object('p', count(*), 'w', count(*) filter (where gf > ga), 'd', count(*) filter (where gf = ga), 'l', count(*) filter (where gf < ga),
                   'gf', coalesce(sum(gf), 0), 'ga', coalesce(sum(ga), 0), 'clean_sheets', count(*) filter (where ga = 0), 'failed_to_score', count(*) filter (where gf = 0)) from games),
      'form', coalesce((select jsonb_agg(jsonb_build_object('date', match_date, 'vs', vs, 'gf', gf, 'ga', ga, 'res', case when gf > ga then 'W' when gf = ga then 'D' else 'L' end) order by match_date desc)
                        from (select * from games order by match_date desc nulls last limit 5) f), '[]'::jsonb),
      'goal_timing', (select jsonb_build_object('scored_first_half', count(*) filter (where scored and coalesce(minute, 0) <= half),
                        'scored_second_half', count(*) filter (where scored and minute > half),
                        'conceded_first_half', count(*) filter (where not scored and coalesce(minute, 0) <= half),
                        'conceded_second_half', count(*) filter (where not scored and minute > half),
                        'scored_late', count(*) filter (where scored and minute > 2 * half - 10), 'conceded_late', count(*) filter (where not scored and minute > 2 * half - 10),
                        'with_minute', count(*) filter (where minute is not null)) from goals),
      'scorers', coalesce((select jsonb_agg(jsonb_build_object('name', tp.display_name, 'number', tp.jersey_number, 'position', tp.position, 'goals', tp.goals, 'assists', tp.assists) order by tp.goals desc, tp.assists desc)
                           from (select * from public.tournament_players where team_id = opp and coalesce(goals, 0) + coalesce(assists, 0) > 0 order by goals desc nulls last, assists desc nulls last limit 5) tp), '[]'::jsonb),
      'usual_starters', coalesce((select jsonb_agg(jsonb_build_object('name', x.display_name, 'number', x.jersey_number, 'position', x.position, 'starts', x.starts) order by x.starts desc, x.display_name)
                           from (select lp.display_name, max(lp.jersey_number::text) jersey_number, max(lp.position) position, count(*) starts
                                 from public.match_lineup_players lp join games g on g.id = lp.match_id
                                 where lp.team_id = opp and coalesce(lp.is_starting, false) group by lp.display_name order by count(*) desc limit 11) x), '[]'::jsonb),
      'discipline', jsonb_build_object(
          'yellow', (select count(*) from public.match_events e join games g on g.id = e.match_id where e.team_id = opp and e.event_type = 'yellow_card' and private.event_is_verified(e.status)),
          'red', (select count(*) from public.match_events e join games g on g.id = e.match_id where e.team_id = opp and e.event_type in ('red_card', 'second_yellow_red') and private.event_is_verified(e.status)),
          'suspended', coalesce((select jsonb_agg(coalesce(pp.full_name, d.player_profile_id)) from public.season_player_discipline d left join public.player_profiles pp on pp.id::text = d.player_profile_id
                                 where d.team_id = opp and d.status = 'active'), '[]'::jsonb)),
      'head_to_head', coalesce((select jsonb_agg(jsonb_build_object('date', h.match_date, 'home', h.home_team_name, 'away', h.away_team_name, 'score', h.home_score || '-' || h.away_score) order by h.match_date desc)
                           from public.matches h where h.id <> m.id and lower(coalesce(h.status, '')) = 'completed'
                             and ((h.home_team_id = opp and h.away_team_id = p_team_id) or (h.home_team_id = p_team_id and h.away_team_id = opp))), '[]'::jsonb),
      'generated_at', now()));
end $$;

-- Public coach CV.
create or replace function public.skor_coach_cv(p_ref text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare c public.coach_profiles%rowtype; owner boolean;
begin
  select * into c from public.coach_profiles where id = p_ref or slug = p_ref limit 1;
  if not found then raise exception 'Coach not found'; end if;
  owner := auth.uid() is not null and (c.user_id = auth.uid() or coalesce(private.current_user_is_admin(), false));
  if not c.is_public and not owner then raise exception 'This profile is private'; end if;
  return jsonb_build_object('profile', jsonb_build_object('id', c.id, 'slug', coalesce(c.slug, c.id), 'name', c.display_name, 'photo', c.photo_url,
      'association', c.association, 'state', c.state, 'country', c.country, 'license', c.license_level, 'experience', c.years_experience,
      'bio', c.bio, 'formation', c.preferred_formation, 'specialties', c.specialties, 'verified', c.verified, 'claimed', c.user_id is not null, 'is_owner', owner),
    'teams', coalesce((select jsonb_agg(r order by r->>'last' desc nulls last) from (
        select jsonb_build_object('team', tm.name, 'team_id', tm.id, 'tournament', t.name, 'role', l.role, 'current', l.status = 'approved',
          'position', (select s.rank_position from public.standings s where s.tournament_id = tm.tournament_id and s.team_id = tm.id and s.stage_id is null limit 1),
          'p', count(g.id), 'w', count(g.id) filter (where g.gf > g.ga), 'd', count(g.id) filter (where g.gf = g.ga), 'l', count(g.id) filter (where g.gf < g.ga),
          'gf', coalesce(sum(g.gf), 0), 'ga', coalesce(sum(g.ga), 0), 'last', max(g.match_date)) r
        from public.coach_team_links l join public.teams tm on tm.id = l.team_id left join public.tournaments t on t.id = tm.tournament_id
        left join lateral (select x.id, x.match_date, case when x.home_team_id = tm.id then x.home_score else x.away_score end gf,
                                  case when x.home_team_id = tm.id then x.away_score else x.home_score end ga
                           from public.matches x where tm.id in (x.home_team_id, x.away_team_id) and lower(coalesce(x.status, '')) = 'completed') g on true
        where l.coach_id = c.id and l.status in ('approved', 'ended') and l.decided_by is not null
        group by l.id, tm.id, tm.name, t.name, l.role, l.status, tm.tournament_id) q), '[]'::jsonb),
    'generated_at', now());
end $$;

revoke execute on function public.skor_my_coach_profile() from public, anon;
revoke execute on function public.skor_save_coach_profile(jsonb) from public, anon;
revoke execute on function public.skor_coach_team_search(text) from public, anon;
revoke execute on function public.skor_request_coach_team(text, text) from public, anon;
revoke execute on function public.skor_coach_link_requests(text) from public, anon;
revoke execute on function public.skor_decide_coach_link(uuid, boolean, text) from public, anon;
revoke execute on function public.skor_end_coach_link(uuid) from public, anon;
revoke execute on function public.skor_coach_dashboard() from public, anon;
revoke execute on function public.skor_opponent_report(text, text) from public, anon;
grant execute on function public.skor_my_coach_profile() to authenticated;
grant execute on function public.skor_save_coach_profile(jsonb) to authenticated;
grant execute on function public.skor_coach_team_search(text) to authenticated;
grant execute on function public.skor_request_coach_team(text, text) to authenticated;
grant execute on function public.skor_coach_link_requests(text) to authenticated;
grant execute on function public.skor_decide_coach_link(uuid, boolean, text) to authenticated;
grant execute on function public.skor_end_coach_link(uuid) to authenticated;
grant execute on function public.skor_coach_dashboard() to authenticated;
grant execute on function public.skor_opponent_report(text, text) to authenticated;
grant execute on function public.skor_coach_cv(text) to anon, authenticated;

-- Check
select to_regclass('public.coach_team_links') is not null as links_table,
  position('is_team_coach' in pg_get_functiondef('private.phase3_can_prepare_lineup(text,text)'::regprocedure)) > 0 as coaches_can_prepare_lineups;
