-- v344: coach area. Safe to re-run.
-- 1. Player availability (available / doubtful / injured / unavailable) kept by the team's coaches.
-- 2. Private post-match reports: notes and 1-5 player ratings, seen only by the team's own coaches and club staff
--    (not by the competition organiser or other teams).
-- 3. Squad + season summary for the coach home and squad screens.
-- 4. Lineup reminders for approved coaches (24 hours and 3 hours before kick-off when no lineup is in).

create table if not exists public.coach_player_availability (
  team_id text not null,
  player_id text not null, -- tournament_players.id
  status text not null default 'available' check (status in ('available', 'doubtful', 'injured', 'unavailable')),
  note text check (note is null or length(note) <= 200),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (team_id, player_id)
);
alter table public.coach_player_availability enable row level security; -- no policies: only through the functions below
revoke all on public.coach_player_availability from anon, authenticated;

create table if not exists public.coach_match_reports (
  match_id text not null,
  team_id text not null,
  notes text check (notes is null or length(notes) <= 4000),
  ratings jsonb not null default '{}'::jsonb, -- { tournament_player_id: 1..5 }
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (match_id, team_id)
);
alter table public.coach_match_reports enable row level security;
revoke all on public.coach_match_reports from anon, authenticated;

-- The team's own staff: any approved coach (all four roles), a club-role coach, the team manager, or the club's
-- owner/manager/admin. Organisers are deliberately left out so private notes stay with the team.
create or replace function private.is_team_staff(p_team text) returns boolean
language sql stable security definer set search_path to '' as $$
  select auth.uid() is not null and (
    exists (select 1 from public.coach_team_links l join public.coach_profiles c on c.id = l.coach_id
            where l.team_id = p_team and l.status = 'approved' and c.user_id = auth.uid())
    or coalesce(private.is_team_coach(p_team), false)
    or exists (select 1 from public.teams t where t.id = p_team
               and (t.manager_user_id::text = auth.uid()::text or lower(coalesce(t.manager_email, '')) = lower(coalesce(auth.jwt()->>'email', '-'))))
    or exists (select 1 from public.teams t join public.club_roles cr on cr.club_id = t.club_id
               where t.id = p_team and lower(coalesce(cr.status, 'active')) = 'active' and lower(cr.role) in ('owner', 'manager', 'admin')
                 and (cr.user_id = auth.uid()::text or lower(coalesce(cr.user_email, '')) = lower(coalesce(auth.jwt()->>'email', '-'))))
    or coalesce(private.current_user_is_admin(), false));
$$;
revoke all on function private.is_team_staff(text) from public, anon;
grant execute on function private.is_team_staff(text) to authenticated;

-- Squad with availability and suspensions, plus the team's season so far and last five results.
create or replace function public.skor_coach_squad(p_team_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare tm public.teams%rowtype;
begin
  if not private.is_team_staff(p_team_id) then raise exception 'Only this team''s coaches and manager can see the squad'; end if;
  select * into tm from public.teams where id = p_team_id;
  if not found then raise exception 'Team not found'; end if;
  return jsonb_build_object(
    'team', jsonb_build_object('id', tm.id, 'name', tm.name, 'logo', tm.logo_url, 'tournament_id', tm.tournament_id),
    'players', coalesce((select jsonb_agg(p order by p->>'sort', p->>'name') from (
        select jsonb_build_object('id', tp.id::text, 'name', coalesce(nullif(tp.display_name, ''), nullif(tp.full_name, ''), tp.player_name, 'Player'),
          'number', tp.jersey_number::text, 'position', tp.position, 'photo', tp.photo_url,
          'apps', coalesce(tp.appearances, 0), 'goals', coalesce(tp.goals, 0), 'assists', coalesce(tp.assists, 0), 'motm', coalesce(tp.motm_awards, 0),
          'status', coalesce(a.status, 'available'), 'note', a.note, 'updated_at', a.updated_at,
          'suspended', exists (select 1 from public.season_player_discipline d where d.team_id = tm.id and d.status = 'active'
                               and d.player_profile_id in (tp.id::text, tp.profile_id::text, tp.sport_person_id::text)),
          'sort', lpad(coalesce(nullif(regexp_replace(coalesce(tp.jersey_number::text, ''), '\D', '', 'g'), ''), '999'), 3, '0')) p
        from public.tournament_players tp
        left join public.coach_player_availability a on a.team_id = tm.id and a.player_id = tp.id::text
        where tp.team_id = tm.id and lower(coalesce(tp.status, '')) not in ('rejected', 'removed', 'withdrawn', 'released', 'transferred_out')) q), '[]'::jsonb),
    'season', (with g as (
        select m.id, m.match_date, case when m.home_team_id = tm.id then m.home_score else m.away_score end gf,
               case when m.home_team_id = tm.id then m.away_score else m.home_score end ga,
               case when m.home_team_id = tm.id then m.away_team_name else m.home_team_name end vs
        from public.matches m where tm.id in (m.home_team_id, m.away_team_id) and lower(coalesce(m.status, '')) = 'completed')
      select jsonb_build_object('p', count(*), 'w', count(*) filter (where gf > ga), 'd', count(*) filter (where gf = ga), 'l', count(*) filter (where gf < ga),
        'gf', coalesce(sum(gf), 0), 'ga', coalesce(sum(ga), 0), 'clean_sheets', count(*) filter (where ga = 0),
        'form', coalesce((select jsonb_agg(jsonb_build_object('match_id', f.id, 'date', f.match_date, 'vs', f.vs, 'gf', f.gf, 'ga', f.ga,
                    'res', case when f.gf > f.ga then 'W' when f.gf = f.ga then 'D' else 'L' end,
                    'reported', exists (select 1 from public.coach_match_reports r where r.match_id = f.id and r.team_id = tm.id)) order by f.match_date desc nulls last)
                  from (select * from g order by match_date desc nulls last limit 5) f), '[]'::jsonb)) from g));
end $$;

create or replace function public.skor_set_player_availability(p_team_id text, p_player_id text, p_status text, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if not private.is_team_staff(p_team_id) then raise exception 'Only this team''s coaches and manager can change availability'; end if;
  if p_status not in ('available', 'doubtful', 'injured', 'unavailable') then raise exception 'Choose available, doubtful, injured or unavailable'; end if;
  if not exists (select 1 from public.tournament_players where id::text = p_player_id and team_id = p_team_id) then raise exception 'Player is not in this squad'; end if;
  insert into public.coach_player_availability (team_id, player_id, status, note, updated_by, updated_at)
  values (p_team_id, p_player_id, p_status, nullif(left(trim(coalesce(p_note, '')), 200), ''), auth.uid(), now())
  on conflict (team_id, player_id) do update set status = excluded.status, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('player_id', p_player_id, 'status', p_status);
end $$;

-- Post-match report for one of the team's completed matches: who played, and the saved notes and ratings.
create or replace function public.skor_coach_match_report(p_match_id text, p_team_id text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.matches%rowtype; r public.coach_match_reports%rowtype;
begin
  if not private.is_team_staff(p_team_id) then raise exception 'Only this team''s coaches and manager can see match reports'; end if;
  select * into m from public.matches where id = p_match_id and p_team_id in (home_team_id, away_team_id);
  if not found then raise exception 'Match not found for this team'; end if;
  select * into r from public.coach_match_reports where match_id = p_match_id and team_id = p_team_id;
  return jsonb_build_object(
    'match', jsonb_build_object('id', m.id, 'date', m.match_date, 'status', m.status, 'round', coalesce(m.round_name, m.stage),
      'home', m.home_team_name, 'away', m.away_team_name, 'home_score', m.home_score, 'away_score', m.away_score, 'is_home', m.home_team_id = p_team_id),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', coalesce(lp.tournament_player_id::text, lp.player_id::text, lp.id::text), 'name', lp.display_name,
        'number', lp.jersey_number::text, 'starting', coalesce(lp.is_starting, false)) order by coalesce(lp.is_starting, false) desc, lp.order_index nulls last, lp.display_name)
      from public.match_lineup_players lp where lp.match_id = p_match_id and lp.team_id = p_team_id), '[]'::jsonb),
    'notes', r.notes, 'ratings', coalesce(r.ratings, '{}'::jsonb), 'updated_at', r.updated_at,
    'can_edit', coalesce(private.is_team_coach(p_team_id), false) or private.is_team_staff(p_team_id));
end $$;

create or replace function public.skor_save_coach_match_report(p_match_id text, p_team_id text, p_notes text, p_ratings jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare clean jsonb := '{}'::jsonb; k text; v jsonb;
begin
  if not private.is_team_staff(p_team_id) then raise exception 'Only this team''s coaches and manager can write match reports'; end if;
  if not exists (select 1 from public.matches where id = p_match_id and p_team_id in (home_team_id, away_team_id)) then raise exception 'Match not found for this team'; end if;
  if length(coalesce(p_notes, '')) > 4000 then raise exception 'Notes are too long (4,000 characters at most)'; end if;
  for k, v in select * from jsonb_each(coalesce(p_ratings, '{}'::jsonb)) loop
    if jsonb_typeof(v) = 'number' and (v::text)::numeric between 1 and 5 then clean := clean || jsonb_build_object(k, round((v::text)::numeric)); end if;
  end loop;
  insert into public.coach_match_reports (match_id, team_id, notes, ratings, created_by, updated_by)
  values (p_match_id, p_team_id, nullif(trim(coalesce(p_notes, '')), ''), clean, auth.uid(), auth.uid())
  on conflict (match_id, team_id) do update set notes = excluded.notes, ratings = excluded.ratings, updated_by = auth.uid(), updated_at = now();
  return jsonb_build_object('match_id', p_match_id, 'team_id', p_team_id, 'saved', true);
end $$;

revoke execute on function public.skor_coach_squad(text) from public, anon;
revoke execute on function public.skor_set_player_availability(text, text, text, text) from public, anon;
revoke execute on function public.skor_coach_match_report(text, text) from public, anon;
revoke execute on function public.skor_save_coach_match_report(text, text, text, jsonb) from public, anon;
grant execute on function public.skor_coach_squad(text) to authenticated;
grant execute on function public.skor_set_player_availability(text, text, text, text) to authenticated;
grant execute on function public.skor_coach_match_report(text, text) to authenticated;
grant execute on function public.skor_save_coach_match_report(text, text, text, jsonb) to authenticated;

-- Lineup reminders for approved head and assistant coaches. Club staff already get the 3h/1h reminders, so they are
-- skipped here. Runs every 10 minutes; each reminder is sent once.
create or replace function private.enqueue_coach_lineup_reminders() returns int
language plpgsql security definer set search_path to '' as $$
declare m record; side record; v_kick timestamptz; v_zone text; stage text; mins int; st text; uid uuid; n int := 0;
begin
  for m in select x.*, coalesce(t.timezone, 'Africa/Lagos') tz from public.matches x join public.tournaments t on t.id = x.tournament_id
    where x.match_date between current_date - 1 and current_date + 2 and x.waug_event_id is null
      and lower(coalesce(x.status, '')) not in ('completed','finished','full_time','ft','cancelled','canceled','postponed','live','abandoned')
      and coalesce(x.match_time, '') ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]'
  loop
    begin
      v_zone := case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = m.tz) then m.tz else 'Africa/Lagos' end;
      v_kick := (m.match_date + substring(m.match_time from '^\d{1,2}:\d{2}')::time) at time zone v_zone;
    exception when others then continue; end;
    mins := floor(extract(epoch from (v_kick - now())) / 60);
    stage := case when mins between 61 and 180 then '3h' when mins between 1380 and 1440 then '24h' else null end;
    continue when stage is null;
    for side in select m.home_team_id team_id, m.home_team_name team, m.away_team_name opp union all select m.away_team_id, m.away_team_name, m.home_team_name loop
      continue when side.team_id is null;
      select s.status into st from public.match_lineup_submissions s where s.match_id = m.id and s.team_id = side.team_id;
      continue when upper(coalesce(st, '')) in ('SUBMITTED','APPROVED','LOCKED','FINALIZED','MATCH_STARTED');
      for uid in select distinct c.user_id from public.coach_team_links l join public.coach_profiles c on c.id = l.coach_id
                 where l.team_id = side.team_id and l.status = 'approved' and l.role in ('head_coach', 'assistant_coach') and c.user_id is not null
                   and not c.user_id = any (private.transfer_club_staff(m.tournament_id, (select tm.club_id from public.teams tm where tm.id = side.team_id))) loop
        insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id, metadata)
        select uid, 'lineup_reminder', format('Lineup needed: %s vs %s', side.team, side.opp),
          format('Kick-off %s. Pick your lineup and submit it before kick-off.', to_char(v_kick at time zone v_zone, 'Dy DD Mon, HH24:MI')),
          format('/squad?match=%s&team=%s&tournament=%s', m.id, side.team_id, m.tournament_id), 'match', m.id,
          jsonb_build_object('delivery_key', 'coach-lineup:' || stage || ':' || m.id || ':' || side.team_id || ':' || uid)
        where not exists (select 1 from public.app_notifications x where x.user_id = uid and x.metadata->>'delivery_key' = 'coach-lineup:' || stage || ':' || m.id || ':' || side.team_id || ':' || uid);
        if found then n := n + 1; end if;
      end loop;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function private.enqueue_coach_lineup_reminders() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'skor-coach-lineup-reminders') then perform cron.unschedule('skor-coach-lineup-reminders'); end if;
  perform cron.schedule('skor-coach-lineup-reminders', '*/10 * * * *', 'select private.enqueue_coach_lineup_reminders()');
end $$;

-- Check: every row should say true.
select to_regclass('public.coach_player_availability') is not null as availability_table,
  to_regclass('public.coach_match_reports') is not null as reports_table,
  to_regprocedure('public.skor_coach_squad(text)') is not null as squad_function,
  to_regprocedure('public.skor_save_coach_match_report(text,text,text,jsonb)') is not null as report_function,
  (select count(*) = 1 from cron.job where jobname = 'skor-coach-lineup-reminders' and active) as reminder_job;
