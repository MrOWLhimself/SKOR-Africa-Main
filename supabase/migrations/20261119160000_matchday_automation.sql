-- v316: referees show up, lineup alerts before kick-off, suspensions follow the competition's card rules,
-- public fair-play table. Safe to re-run.

/* ---------- 1. Referees and officials ----------
   Officials were assigned by email/account, but the match page, referee dashboard and stats only show officials who
   have a referee profile, and none had been created (0 on SKOR). Every assigned official now gets a profile from
   their account name automatically, and existing assignments are linked. */
create or replace function private.ensure_referee_profile(p_user text) returns text
language plpgsql security definer set search_path to '' as $$
declare v text; nm text;
begin
  if coalesce(p_user, '') !~ '^[0-9a-fA-F-]{36}$' then return null; end if;
  select id into v from public.referee_profiles where user_id = p_user;
  if v is not null then return v; end if;
  select coalesce(nullif(trim(au.full_name), ''), nullif(trim(u.raw_user_meta_data->>'full_name'), ''), initcap(split_part(u.email, '@', 1)))
    into nm from auth.users u left join public.app_users au on au.id = u.id::text where u.id::text = p_user and u.deleted_at is null;
  if nm is null then return null; end if;
  insert into public.referee_profiles (id, user_id, full_name, is_public, is_verified, sports, official_roles, created_at, updated_at)
  values (gen_random_uuid()::text, p_user, nm, true, false, 'football', array['referee'], now(), now())
  on conflict (user_id) where user_id is not null do nothing;
  select id into v from public.referee_profiles where user_id = p_user;
  return v;
end $$;

create or replace function private.assignment_link_referee() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.referee_profile_id is null and new.user_id is not null and upper(coalesce(new.role, '')) not in ('MATCH_ANALYST','ASSISTANT_ANALYST','ANALYST') then
    new.referee_profile_id := private.ensure_referee_profile(new.user_id::text);
  end if;
  return new;
exception when others then return new; -- never block an assignment
end $$;
drop trigger if exists a0_assignment_link_referee on public.match_assignments;
create trigger a0_assignment_link_referee before insert or update of user_id, referee_profile_id, role on public.match_assignments
  for each row execute function private.assignment_link_referee();

update public.match_assignments a set referee_profile_id = private.ensure_referee_profile(a.user_id::text)
where a.referee_profile_id is null and a.user_id is not null and upper(coalesce(a.role, '')) not in ('MATCH_ANALYST','ASSISTANT_ANALYST','ANALYST')
  and lower(coalesce(a.status, 'active')) not in ('revoked','declined','cancelled');

/* ---------- 2. Lineup alerts ----------
   3 hours and 1 hour before kick-off, a team that has not submitted its lineup is told (only that team); at 1 hour the
   organiser is told which teams are still missing. Runs every 10 minutes. */
create or replace function private.enqueue_lineup_reminders() returns int
language plpgsql security definer set search_path to '' as $$
declare m record; side record; v_kick timestamptz; v_zone text; stage text; uid uuid; n int := 0; missing text[]; st text; mins int;
begin
  for m in select x.*, coalesce(t.timezone, 'Africa/Lagos') tz, t.competition_id comp from public.matches x join public.tournaments t on t.id = x.tournament_id
    where x.match_date between current_date - 1 and current_date + 1 and x.waug_event_id is null
      and lower(coalesce(x.status, '')) not in ('completed','finished','full_time','ft','cancelled','canceled','postponed','live','abandoned')
      and coalesce(x.match_time, '') ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]' and coalesce(t.is_public, true)
  loop
    begin
      v_zone := case when exists (select 1 from pg_catalog.pg_timezone_names z where z.name = m.tz) then m.tz else 'Africa/Lagos' end;
      v_kick := (m.match_date + substring(m.match_time from '^\d{1,2}:\d{2}')::time) at time zone v_zone;
    exception when others then continue; end;
    mins := floor(extract(epoch from (v_kick - now())) / 60);
    stage := case when mins between 1 and 60 then '1h' when mins between 61 and 180 then '3h' else null end;
    if stage is null then continue; end if;
    missing := '{}';
    for side in select m.home_team_id team_id, m.home_team_name team, m.away_team_name opp union all select m.away_team_id, m.away_team_name, m.home_team_name loop
      continue when side.team_id is null;
      select s.status into st from public.match_lineup_submissions s where s.match_id = m.id and s.team_id = side.team_id;
      continue when upper(coalesce(st, '')) in ('SUBMITTED','APPROVED','LOCKED','FINALIZED','MATCH_STARTED');
      missing := missing || side.team;
      for uid in select unnest(private.transfer_club_staff(m.tournament_id, (select tm.club_id from public.teams tm where tm.id = side.team_id))) loop
        insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id, metadata)
        select uid, 'lineup_reminder', format('Lineup needed: %s vs %s', side.team, side.opp),
          format('Kick-off at %s (%s). %s has not submitted a lineup yet. Submit it now so the match can start on time.',
            to_char(v_kick at time zone v_zone, 'HH24:MI'), case stage when '1h' then 'in about 1 hour' else 'in about 3 hours' end, side.team),
          format('/squad?match=%s&team=%s&tournament=%s', m.id, side.team_id, m.tournament_id), 'match', m.id,
          jsonb_build_object('delivery_key', 'lineup-reminder:' || stage || ':' || m.id || ':' || side.team_id || ':' || uid)
        where not exists (select 1 from public.app_notifications x where x.user_id = uid and x.metadata->>'delivery_key' = 'lineup-reminder:' || stage || ':' || m.id || ':' || side.team_id || ':' || uid);
        if found then n := n + 1; end if;
      end loop;
    end loop;
    if stage = '1h' and array_length(missing, 1) > 0 then
      for uid in select unnest(private.transfer_organisers(m.tournament_id)) loop
        insert into public.app_notifications (user_id, type, title, body, action_url, entity_type, entity_id, metadata)
        select uid, 'lineup_reminder', format('No lineup yet: %s vs %s', m.home_team_name, m.away_team_name),
          format('Kick-off at %s. Still missing: %s.', to_char(v_kick at time zone v_zone, 'HH24:MI'), array_to_string(missing, ' and ')),
          case when m.comp is not null then '/organizer/competition?id=' || m.comp || '&section=overview' else '/matches/' || m.id end, 'match', m.id,
          jsonb_build_object('delivery_key', 'lineup-reminder-org:' || m.id || ':' || uid)
        where not exists (select 1 from public.app_notifications x where x.user_id = uid and x.metadata->>'delivery_key' = 'lineup-reminder-org:' || m.id || ':' || uid);
        if found then n := n + 1; end if;
      end loop;
    end if;
  end loop;
  return n;
end $$;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'skor-lineup-reminders') then perform cron.unschedule('skor-lineup-reminders'); end if;
  perform cron.schedule('skor-lineup-reminders', '*/10 * * * *', 'select private.enqueue_lineup_reminders()');
end $$;

/* ---------- 3. Suspensions follow the competition's card rules ----------
   Cards already create suspensions automatically and suspended players are already blocked from lineups. But a season
   without its own discipline rules fell back to "2 yellows = ban". It now uses the competition's settings
   (IHFL Season 6: 3 yellows, red = 1 match), the same numbers clubs see on their Discipline page. */
do $$
declare v text; n text;
begin
  v := pg_get_functiondef('public.apply_match_event_discipline'::regproc);
  if position('suspension_yellow' in v) = 0 then
    n := regexp_replace(v, 'v_rules\.yellow_card_threshold\s*:=\s*2\s*;',
      $r$v_rules.yellow_card_threshold := coalesce((select nullif(regexp_replace(coalesce(tt.suspension_yellow, ''), '\D', '', 'g'), '')::int from public.tournaments tt where tt.id = v_match.tournament_id), 2);$r$);
    n := regexp_replace(n, 'v_rules\.straight_red_suspension_matches\s*:=\s*1\s*;',
      $r$v_rules.straight_red_suspension_matches := coalesce((select nullif(regexp_replace(coalesce(tt.suspension_red, ''), '\D', '', 'g'), '')::int from public.tournaments tt where tt.id = v_match.tournament_id), 1);$r$);
    if n = v then raise notice 'apply_match_event_discipline has changed; competition card rules not applied'; else execute n; end if;
  end if;
end $$;

/* ---------- 4. Public fair-play table ----------
   Every team in the competition with its yellow and red cards from approved match events; points: yellow 1, red 3
   (a second yellow counts as a red). Lower is better. */
create or replace function public.skor_fair_play_table(p_tournament_id text) returns jsonb
language sql stable security definer set search_path to '' as $$
  with teams as (
    select distinct t.id, t.name, t.logo_url from public.teams t
    where t.id in (select home_team_id from public.matches where tournament_id = p_tournament_id union select away_team_id from public.matches where tournament_id = p_tournament_id)
  ), cards as (
    select e.team_id, lower(e.event_type) k from public.match_events e join public.matches m on m.id = e.match_id
    where m.tournament_id = p_tournament_id and lower(e.event_type) in ('yellow_card','red_card','second_yellow','second_yellow_red','yellow_red')
      and lower(coalesce(e.status, 'approved')) not in ('deleted','cancelled','void','rejected','draft')
  ), played as (
    select tm.id, count(m.id) filter (where lower(coalesce(m.status, '')) in ('completed','finished')) p
    from teams tm left join public.matches m on m.tournament_id = p_tournament_id and tm.id in (m.home_team_id, m.away_team_id) group by tm.id
  )
  select coalesce(jsonb_agg(jsonb_build_object('team_id', x.id, 'team', x.name, 'logo', x.logo_url, 'played', x.p, 'yellow', x.y, 'red', x.r, 'points', x.y + 3 * x.r)
    order by x.y + 3 * x.r, x.r, x.y, x.name), '[]'::jsonb)
  from (select tm.id, tm.name, tm.logo_url, coalesce(pl.p, 0) p,
      count(c.k) filter (where c.k = 'yellow_card') y, count(c.k) filter (where c.k <> 'yellow_card') r
    from teams tm left join cards c on c.team_id = tm.id left join played pl on pl.id = tm.id group by tm.id, tm.name, tm.logo_url, pl.p) x;
$$;
grant execute on function public.skor_fair_play_table(text) to anon, authenticated;

-- Check: XMAS Cup officials now have profiles; reminder job scheduled; IHFL fair-play table.
select (select count(*) from public.match_assignments a join public.matches m on m.id = a.match_id where m.tournament_id = '4707b951-a18a-45e8-ae9b-f9f4dfe9d10b' and a.referee_profile_id is not null) as xmas_officials_linked,
  (select count(*) from public.referee_profiles) as referee_profiles,
  (select count(*) from cron.job where jobname = 'skor-lineup-reminders' and active) as reminder_job,
  jsonb_array_length(public.skor_fair_play_table('f83b5470-8da8-4192-a4e1-da641a5fcd87')) as ihfl_fair_play_teams;
