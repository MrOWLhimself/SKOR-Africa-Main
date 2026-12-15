-- Phase 2: rolling substitutions (stints, minutes, goalkeeper stats).
--
-- Scope: only matches whose competition format has sub_mode = 'rolling' and is not
-- marked legacy (format_overrides.legacy). Every existing competition is legacy or
-- limited, so existing matches, records and rules behave exactly as before.
--
-- Rollback:
--   drop trigger if exists b_rolling_stints on public.match_events;
--   drop function if exists private.trg_rolling_stints();
--   restore private.football_event_rules_v161 and private.rebuild_player_match_records
--     from audit_logs (action_type ROLLING_SUBS_INSTALLED, old_value);
--   drop function private.apply_stint_stats(text), private.rebuild_match_stints(text),
--     private.match_is_rolling(text), private.match_format_sub_limit(text),
--     private.rolling_sub_on_allowed(text, text, int);
--   drop table public.match_player_stints;
--   alter table public.player_match_records drop column seconds_played,
--     drop column stint_count, drop column goalkeeper_seconds;

-- 1. Stints --------------------------------------------------------------------
create table if not exists public.match_player_stints (
  id uuid primary key default gen_random_uuid(),
  match_id text not null references public.matches(id) on delete cascade,
  team_id text not null,
  player_id text not null,            -- tournament_player_id where known
  player_name text,
  role text not null check (role in ('GK','OUT')),
  on_period text,
  on_second integer not null check (on_second >= 0),
  off_period text,
  off_second integer check (off_second is null or off_second >= on_second),
  ended_by text check (ended_by in ('substitution','red_card','injury','period_end','full_time','role_change')),
  source_event_id text,
  end_event_id text,
  continues_previous boolean not null default false, -- reopened after a goalkeeper role swap, same spell
  created_at timestamptz not null default now()
);
create index if not exists match_player_stints_match_idx on public.match_player_stints (match_id, team_id, player_id, on_second);
comment on table public.match_player_stints is 'Time on the pitch per player, rebuilt from match_events for rolling-substitution formats. Seconds are absolute match seconds.';

alter table public.match_player_stints enable row level security;
drop policy if exists match_player_stints_public_read on public.match_player_stints;
create policy match_player_stints_public_read on public.match_player_stints for select using (true);
grant select on public.match_player_stints to anon, authenticated;

alter table public.player_match_records
  add column if not exists seconds_played integer,
  add column if not exists stint_count integer,
  add column if not exists goalkeeper_seconds integer;

-- 2. Helpers -------------------------------------------------------------------
create or replace function private.match_is_rolling(p_match text)
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select r->>'sub_mode' = 'rolling' and not coalesce((r->>'legacy')::boolean, false)
    from public.matches m, lateral (select private.format_rules_for_tournament(m.tournament_id) r) x
    where m.id = p_match and m.waug_event_id is null), false);
$$;

-- Format substitution limit for new limited-format competitions that have no kick-off snapshot.
create or replace function private.match_format_sub_limit(p_match text)
returns integer language sql stable security definer set search_path to '' as $$
  select case when r->>'sub_mode' = 'limited' and not coalesce((r->>'legacy')::boolean, false)
              then nullif((r->>'max_subs')::int, 0) end
  from public.matches m, lateral (select private.format_rules_for_tournament(m.tournament_id) r) x
  where m.id = p_match;
$$;

-- A replacement may enter for a sent-off player only when the format allows it.
create or replace function private.rolling_sub_on_allowed(p_match text, p_team text, p_second int)
returns text language plpgsql stable security definer set search_path to '' as $$
declare r jsonb; rule text; pof int; open_n int; last_red int; wait int;
begin
  select private.format_rules_for_tournament(m.tournament_id) into r from public.matches m where m.id = p_match;
  rule := coalesce(r->>'red_card_replacement', 'none');
  pof := coalesce((r->>'players_on_field')::int, 11);
  select count(*) into open_n from public.match_player_stints where match_id = p_match and team_id = p_team and off_second is null;
  if open_n >= pof then return 'The team already has ' || pof || ' players on the pitch'; end if;
  if rule = 'none' then return 'This format plays short after a red card'; end if;
  if rule like 'after_minutes:%' then
    wait := coalesce(nullif(split_part(rule, ':', 2), '')::int, 0);
    select max(off_second) into last_red from public.match_player_stints where match_id = p_match and team_id = p_team and ended_by = 'red_card';
    if last_red is not null and p_second < last_red + wait * 60 then
      return 'A replacement can come on ' || wait || ' minutes after the red card';
    end if;
  end if;
  return null;
end $$;

-- 3. Rebuild stints from events ------------------------------------------------
create or replace function private.rebuild_match_stints(p_match text)
returns integer language plpgsql security definer set search_path to '' as $$
declare
  m public.matches%rowtype; finished boolean; finish_at int; e record; t int;
  onid text; offid text; cur public.match_player_stints%rowtype; role_in text; n int;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null or not private.match_is_rolling(p_match) then return 0; end if;
  finished := lower(coalesce(m.status, '')) in ('completed','finished','ended','closed','ft','full_time','full time');
  finish_at := private.football_elapsed_minutes_v161(m) * 60 + case when finished then 0 else coalesce(m.match_clock_second, 0) end;

  delete from public.match_player_stints where match_id = p_match;

  -- Starters are on at kick-off.
  insert into public.match_player_stints (match_id, team_id, player_id, player_name, role, on_period, on_second)
  select p_match, lp.team_id, coalesce(lp.tournament_player_id, lp.player_id, lp.id), lp.display_name,
         case when coalesce(lp.is_goalkeeper, false) or lower(coalesce(lp.position, '')) in ('gk','goalkeeper') then 'GK' else 'OUT' end,
         'FIRST_HALF', 0
  from public.match_lineup_players lp
  where lp.match_id = p_match and coalesce(lp.is_starting, false) and lp.team_id is not null
    and lower(coalesce(m.result_type, '')) <> 'walkover';

  for e in
    select ev.*, ev.minute * 60 + coalesce(ev.event_second, 0) abs_second
    from public.match_events ev
    where ev.match_id = p_match and private.event_is_verified(ev.status)
      and upper(coalesce(ev.period, '')) not in ('PENALTY_SHOOTOUT','PENALTIES')
      and ev.event_type in ('substitution','goalkeeper_change','red_card','second_yellow_red','second_yellow','sub_on','sub_off')
    order by ev.minute * 60 + coalesce(ev.event_second, 0), ev.created_at, ev.id
  loop
    t := greatest(0, e.abs_second);
    if finished then t := least(t, finish_at); end if;

    if e.event_type = 'substitution' then
      onid := coalesce(nullif(e.metadata->>'player_on_id', ''), e.player_id);
      offid := coalesce(nullif(e.metadata->>'player_off_id', ''), e.related_player_id);
      select * into cur from public.match_player_stints where match_id = p_match and player_id = offid and off_second is null limit 1;
      role_in := coalesce(nullif(e.metadata->>'role', ''), cur.role, 'OUT');
      if cur.id is not null then
        update public.match_player_stints set off_second = greatest(t, on_second), off_period = e.period, ended_by = 'substitution', end_event_id = e.id where id = cur.id;
      end if;
      if not exists (select 1 from public.match_player_stints where match_id = p_match and player_id = onid and off_second is null) then
        insert into public.match_player_stints (match_id, team_id, player_id, player_name, role, on_period, on_second, source_event_id)
        values (p_match, e.team_id, onid, e.player_name, role_in, e.period, t, e.id);
      end if;
    elsif e.event_type = 'sub_on' and e.player_id is not null then
      if not exists (select 1 from public.match_player_stints where match_id = p_match and player_id = e.player_id and off_second is null) then
        insert into public.match_player_stints (match_id, team_id, player_id, player_name, role, on_period, on_second, source_event_id)
        values (p_match, e.team_id, e.player_id, e.player_name, coalesce(nullif(e.metadata->>'role', ''), 'OUT'), e.period, t, e.id);
      end if;
    elsif e.event_type = 'sub_off' and e.player_id is not null then
      update public.match_player_stints set off_second = greatest(t, on_second), off_period = e.period,
        ended_by = case when e.metadata->>'reason' = 'injury' then 'injury' else 'substitution' end, end_event_id = e.id
      where match_id = p_match and player_id = e.player_id and off_second is null;
    elsif e.event_type in ('red_card','second_yellow_red','second_yellow') and e.player_id is not null then
      update public.match_player_stints set off_second = greatest(t, on_second), off_period = e.period, ended_by = 'red_card', end_event_id = e.id
      where match_id = p_match and player_id = e.player_id and off_second is null;
    elsif e.event_type = 'goalkeeper_change' and e.player_id is not null then
      select * into cur from public.match_player_stints where match_id = p_match and player_id = e.player_id and off_second is null limit 1;
      if cur.id is not null and cur.role <> 'GK' then
        -- The current keeper becomes an outfield player at the same second.
        with old_gk as (
          update public.match_player_stints set off_second = greatest(t, on_second), off_period = e.period, ended_by = 'role_change', end_event_id = e.id
          where match_id = p_match and team_id = e.team_id and role = 'GK' and off_second is null
          returning team_id, player_id, player_name)
        insert into public.match_player_stints (match_id, team_id, player_id, player_name, role, on_period, on_second, source_event_id, continues_previous)
        select p_match, team_id, player_id, player_name, 'OUT', e.period, t, e.id, true from old_gk;
        update public.match_player_stints set off_second = greatest(t, on_second), off_period = e.period, ended_by = 'role_change', end_event_id = e.id where id = cur.id;
        insert into public.match_player_stints (match_id, team_id, player_id, player_name, role, on_period, on_second, source_event_id, continues_previous)
        values (p_match, cur.team_id, cur.player_id, cur.player_name, 'GK', e.period, t, e.id, true);
      end if;
    end if;
  end loop;

  if finished then
    update public.match_player_stints set off_second = greatest(finish_at, on_second), off_period = 'FULL_TIME', ended_by = 'full_time'
    where match_id = p_match and off_second is null;
  end if;
  -- Zero-length stints (e.g. a swap undone at the same second) are not time on the pitch.
  delete from public.match_player_stints where match_id = p_match and off_second = on_second and ended_by is distinct from 'red_card';

  -- Keep the lineup and participation views (used by the desk and validation) in step with the stints.
  with s as (
    select player_id,
      count(*) filter (where not continues_previous) n,
      bool_or(off_second is null or ended_by = 'full_time') on_now,
      max(on_second) filter (where not continues_previous) last_on,
      max(off_second) filter (where ended_by is distinct from 'full_time') last_off,
      bool_or(ended_by = 'red_card') sent_off,
      bool_or(on_second = 0) from_start,
      (array_agg(role order by on_second desc))[1] last_role
    from public.match_player_stints where match_id = p_match group by player_id
  )
  update public.match_lineup_players lp set
    subbed_in_minute = case when s.player_id is null then case when coalesce(lp.is_starting, false) then lp.subbed_in_minute else null end
                            when s.from_start and s.n = 1 then lp.subbed_in_minute
                            else floor(s.last_on / 60.0) end,
    subbed_out_minute = case when s.player_id is null or s.on_now then null else floor(s.last_off / 60.0) end
  from public.match_lineup_players lp2 left join s on s.player_id = coalesce(lp2.tournament_player_id, lp2.player_id, lp2.id)
  where lp.id = lp2.id and lp.match_id = p_match
    and (lp.subbed_in_minute, lp.subbed_out_minute) is distinct from (
      case when s.player_id is null then case when coalesce(lp.is_starting, false) then lp.subbed_in_minute else null end
           when s.from_start and s.n = 1 then lp.subbed_in_minute else floor(s.last_on / 60.0) end,
      case when s.player_id is null or s.on_now then null else floor(s.last_off / 60.0) end);

  with s as (
    select player_id, count(*) filter (where not continues_previous) n,
      bool_or(off_second is null or ended_by = 'full_time') on_now,
      bool_or(ended_by = 'red_card') sent_off,
      max(on_second) filter (where not continues_previous) last_on, max(off_second) filter (where ended_by is distinct from 'full_time') last_off,
      bool_or(role = 'GK' and (off_second is null or ended_by = 'full_time')) gk_now
    from public.match_player_stints where match_id = p_match group by player_id
  )
  update public.match_player_participation p set
    state = case when s.sent_off then 'SENT_OFF' when s.on_now then 'ACTIVE' else 'SUBSTITUTED_OFF' end,
    is_goalkeeper = s.gk_now,
    entered_minute = floor(s.last_on / 60.0), entered_second = s.last_on % 60,
    exited_minute = case when s.on_now then null else floor(s.last_off / 60.0) end,
    exited_second = case when s.on_now then null else s.last_off % 60 end,
    return_count = greatest(0, s.n - 1), updated_at = now()
  from s
  where p.match_id = p_match and s.player_id = coalesce(p.tournament_player_id, p.player_id, p.lineup_player_id)
    and (p.state, p.is_goalkeeper, p.return_count) is distinct from
        (case when s.sent_off then 'SENT_OFF' when s.on_now then 'ACTIVE' else 'SUBSTITUTED_OFF' end, s.gk_now, greatest(0, s.n - 1));

  -- Bench players with no time yet (e.g. after an undo) go back to the bench.
  update public.match_player_participation p set state = 'AVAILABLE_SUBSTITUTE', entered_minute = null, entered_second = null,
    exited_minute = null, exited_second = null, updated_at = now()
  where p.match_id = p_match and not coalesce(p.started, false) and p.state in ('ACTIVE','SUBSTITUTED_OFF')
    and not exists (select 1 from public.match_player_stints s where s.match_id = p_match and s.player_id = coalesce(p.tournament_player_id, p.player_id, p.lineup_player_id));

  select count(*) into n from public.match_player_stints where match_id = p_match;
  return n;
end $$;

-- 4. Minutes and goalkeeper stats from stints -----------------------------------
create or replace function private.apply_stint_stats(p_match text)
returns integer language plpgsql security definer set search_path to '' as $$
declare m public.matches%rowtype; finished boolean; now_at int; match_secs int; k int;
begin
  select * into m from public.matches where id = p_match;
  if m.id is null or not private.match_is_rolling(p_match) then return 0; end if;
  perform private.rebuild_match_stints(p_match);
  finished := lower(coalesce(m.status, '')) in ('completed','finished','ended','closed','ft','full_time','full time');
  now_at := private.football_elapsed_minutes_v161(m) * 60 + case when finished then 0 else coalesce(m.match_clock_second, 0) end;
  match_secs := greatest(1, coalesce(m.period_duration_minutes, 45) * coalesce(m.regulation_periods, 2) * 60);

  with st as (
    select s.*, greatest(0, coalesce(s.off_second, greatest(now_at, s.on_second)) - s.on_second) secs
    from public.match_player_stints s where s.match_id = p_match
  ),
  conceded as (
    -- Goals against a team go to whoever was in a GK stint for that team at that second.
    select st.player_id, count(*) n
    from public.match_events ev
    join st on st.role = 'GK'
      and st.team_id = case when ev.event_type = 'own_goal' then ev.team_id
                            else case when ev.team_id = m.home_team_id then m.away_team_id else m.home_team_id end end
      and ev.minute * 60 + coalesce(ev.event_second, 0) >= st.on_second
      and (st.off_second is null or ev.minute * 60 + coalesce(ev.event_second, 0) < st.off_second
           or (st.ended_by = 'full_time' and ev.minute * 60 + coalesce(ev.event_second, 0) >= st.off_second))
    where ev.match_id = p_match and private.event_is_verified(ev.status)
      and ev.event_type in ('goal','penalty_goal','own_goal')
      and upper(coalesce(ev.period, '')) not in ('PENALTY_SHOOTOUT','PENALTIES')
    group by st.player_id
  ),
  agg as (
    select player_id,
      sum(secs)::int secs, (count(*) filter (where not continues_previous))::int n,
      coalesce(sum(secs) filter (where role = 'GK'), 0)::int gk_secs,
      min(on_second) first_on,
      bool_or(off_second is null or ended_by = 'full_time') to_end,
      max(off_second) last_off
    from st group by player_id
  ),
  calc as (
    select a.*, coalesce(c.n, 0)::int conceded_n from agg a left join conceded c using (player_id)
  )
  update public.player_match_records r set
    seconds_played = c.secs,
    stint_count = c.n,
    goalkeeper_seconds = c.gk_secs,
    minutes_played = c.secs / 60,
    entered_minute = c.first_on / 60,
    exited_minute = case when c.to_end then null else c.last_off / 60 end,
    is_starter = (c.first_on = 0),
    starts = (c.first_on = 0)::int,
    substitute_appearances = (c.first_on > 0)::int,
    appearance = c.secs > 0,
    goals_conceded = case when c.gk_secs > 0 then c.conceded_n else 0 end,
    clean_sheet = finished and c.gk_secs > 0 and c.gk_secs * 2 >= match_secs and c.conceded_n = 0
  from calc c
  where r.match_id = p_match and r.tournament_player_id = c.player_id
    and (r.seconds_played, r.stint_count, r.goalkeeper_seconds, r.minutes_played, r.entered_minute, r.exited_minute,
         r.is_starter, r.starts, r.substitute_appearances, r.appearance, r.goals_conceded, r.clean_sheet)
      is distinct from
        (c.secs, c.n, c.gk_secs, c.secs / 60, c.first_on / 60, case when c.to_end then null else c.last_off / 60 end,
         c.first_on = 0, (c.first_on = 0)::int, (c.first_on > 0)::int, c.secs > 0,
         case when c.gk_secs > 0 then c.conceded_n else 0 end,
         finished and c.gk_secs > 0 and c.gk_secs * 2 >= match_secs and c.conceded_n = 0);
  get diagnostics k = row_count;

  -- Players with no time on the pitch (unused bench) carry no keeper stats.
  update public.player_match_records r set clean_sheet = false, goals_conceded = 0, seconds_played = 0, stint_count = 0, goalkeeper_seconds = 0
  where r.match_id = p_match
    and not exists (select 1 from public.match_player_stints s where s.match_id = p_match and s.player_id = r.tournament_player_id)
    and (coalesce(r.clean_sheet, false) or coalesce(r.goals_conceded, 0) <> 0 or r.seconds_played is distinct from 0);
  return k;
exception when others then
  raise warning 'apply_stint_stats %: %', p_match, sqlerrm;
  return 0;
end $$;

-- 5. Keep stints current as events change --------------------------------------
create or replace function private.trg_rolling_stints()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_match text := coalesce(new.match_id, old.match_id);
begin
  if coalesce(new.event_type, old.event_type) not in ('substitution','goalkeeper_change','red_card','second_yellow_red','second_yellow','sub_on','sub_off')
     and coalesce(old.event_type, '') not in ('substitution','goalkeeper_change','red_card','second_yellow_red','second_yellow','sub_on','sub_off') then
    return null;
  end if;
  if not private.match_is_rolling(v_match) then return null; end if;
  perform private.rebuild_match_stints(v_match);
  return null;
end $$;

drop trigger if exists b_rolling_stints on public.match_events;
create trigger b_rolling_stints after insert or update or delete on public.match_events
  for each row execute function private.trg_rolling_stints();

-- 6. Patch the event rules and the record rebuild (definitions kept in the audit row) --
do $$
declare old_rules text; old_rebuild text; new_rules text; new_rebuild text;
begin
  old_rules := pg_get_functiondef('private.football_event_rules_v161'::regproc);
  old_rebuild := pg_get_functiondef('private.rebuild_player_match_records(text)'::regprocedure);

  new_rules := replace(old_rules,
    $a$return_ok:=coalesce((m.football_rule_snapshot->>'return_substitutions')::boolean,false)$a$,
    $a$return_ok:=coalesce((m.football_rule_snapshot->>'return_substitutions')::boolean,false) or private.match_is_rolling(m.id)$a$);
  new_rules := replace(new_rules,
    $a$ elsif lower(new.event_type) in('sub_on','sub_off') and m.football_rule_snapshot is not null then$a$,
    $a$  if m.football_rule_snapshot is null and protocol='normal' and private.match_format_sub_limit(m.id) is not null
     and (select count(*) from public.match_events where match_id=m.id and team_id=new.team_id and event_type in('substitution','sub_on') and coalesce(metadata->>'substitution_protocol','normal')='normal' and private.event_is_verified(status))>=private.match_format_sub_limit(m.id) then
   raise exception 'Substitution limit reached (% for this format)', private.match_format_sub_limit(m.id);
  end if;
 elsif lower(new.event_type)='sub_on' and m.football_rule_snapshot is null and private.match_is_rolling(m.id) then
  wid:=private.rolling_sub_on_allowed(m.id,new.team_id,new.minute*60+coalesce(new.event_second,0));
  if wid is not null then raise exception '%', wid; end if;
 elsif lower(new.event_type) in('sub_on','sub_off') and m.football_rule_snapshot is not null then$a$);
  if new_rules = old_rules or position('match_is_rolling' in new_rules) = 0 or position('rolling_sub_on_allowed' in new_rules) = 0 then
    raise exception 'football_event_rules_v161 did not match the expected text';
  end if;

  new_rebuild := replace(old_rebuild,
    'perform private.apply_clean_sheets($1);',
    'perform private.apply_clean_sheets($1);' || chr(10) || '  perform private.apply_stint_stats($1);');
  if new_rebuild = old_rebuild then raise exception 'rebuild_player_match_records did not match the expected text'; end if;

  execute new_rules;
  execute new_rebuild;

  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('ROLLING_SUBS_INSTALLED', 'system', 'football_formats',
    'Rolling substitutions: stints table, re-entry for rolling formats, format sub limits, stint-based minutes and keeper stats',
    jsonb_build_object('football_event_rules_v161', old_rules, 'rebuild_player_match_records', old_rebuild),
    jsonb_build_object('scope', 'matches whose format sub_mode is rolling and not legacy'));
end $$;
