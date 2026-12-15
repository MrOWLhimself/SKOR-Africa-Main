-- Phase 2 follow-up: Skor Cast shows who is on the pitch now in rolling formats,
-- and the "replace after conceding" red-card rule is enforced.
-- Rollback: restore public.cast_snapshot and private.rolling_sub_on_allowed from
-- audit_logs (action_type ROLLING_CAST_INSTALLED, old_value).

do $$
declare old_cast text; new_cast text; old_rule text;
begin
  old_cast := pg_get_functiondef('public.cast_snapshot(text,text)'::regprocedure);
  old_rule := pg_get_functiondef('private.rolling_sub_on_allowed(text,text,integer)'::regprocedure);
  new_cast := replace(old_cast,
    $a$'start', coalesce(lp.is_starting, false))$a$,
    $a$'start', coalesce(lp.is_starting, false), 'on', (coalesce(lp.is_starting, false) or lp.subbed_in_minute is not null) and lp.subbed_out_minute is null)$a$);
  new_cast := replace(new_cast,
    $a$'watch_url', st.watch_url,$a$,
    $a$'rolling', private.match_is_rolling(m.id), 'watch_url', st.watch_url,$a$);
  if position($a$'on', (coalesce$a$ in new_cast) = 0 or position($a$'rolling', private.match_is_rolling$a$ in new_cast) = 0 then
    raise exception 'cast_snapshot did not match the expected text';
  end if;
  execute new_cast;
  insert into public.audit_logs (action_type, entity_type, entity_id, summary, old_value, new_value)
  values ('ROLLING_CAST_INSTALLED', 'system', 'football_formats',
    'Skor Cast lineup knows who is on the pitch; red-card replacement after conceding',
    jsonb_build_object('cast_snapshot', old_cast, 'rolling_sub_on_allowed', old_rule), '{}'::jsonb);
end $$;

create or replace function private.rolling_sub_on_allowed(p_match text, p_team text, p_second int)
returns text language plpgsql stable security definer set search_path to '' as $$
declare r jsonb; rule text; pof int; open_n int; last_red int; wait int; m public.matches%rowtype;
begin
  select * into m from public.matches where id = p_match;
  r := private.format_rules_for_tournament(m.tournament_id);
  rule := coalesce(r->>'red_card_replacement', 'none');
  pof := coalesce((r->>'players_on_field')::int, 11);
  select count(*) into open_n from public.match_player_stints where match_id = p_match and team_id = p_team and off_second is null;
  if open_n >= pof then return 'The team already has ' || pof || ' players on the pitch'; end if;
  if rule = 'none' then return 'This format plays short after a red card'; end if;
  select max(off_second) into last_red from public.match_player_stints where match_id = p_match and team_id = p_team and ended_by = 'red_card';
  if last_red is null then return null; end if;
  if rule like 'after_minutes:%' then
    wait := coalesce(nullif(split_part(rule, ':', 2), '')::int, 0);
    if p_second < last_red + wait * 60 then
      return 'A replacement can come on ' || wait || ' minutes after the red card';
    end if;
  elsif rule = 'after_goal_conceded' then
    if not exists (
      select 1 from public.match_events ev
      where ev.match_id = p_match and private.event_is_verified(ev.status)
        and upper(coalesce(ev.period, '')) not in ('PENALTY_SHOOTOUT','PENALTIES')
        and ev.minute * 60 + coalesce(ev.event_second, 0) between last_red and p_second
        and ((ev.event_type in ('goal','penalty_goal') and ev.team_id is distinct from p_team)
             or (ev.event_type = 'own_goal' and ev.team_id = p_team))) then
      return 'A replacement can come on after the team concedes';
    end if;
  end if;
  return null;
end $$;
