CREATE OR REPLACE FUNCTION public.core_change_match_period_v1(p_match_id text, p_to_period text, p_minute integer DEFAULT NULL::integer, p_second integer DEFAULT 0, p_mutation_id uuid DEFAULT gen_random_uuid())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m public.matches%rowtype;
  fromp text;
  top text := upper(replace(replace(trim(p_to_period),' ','_'),'-','_'));
  event_name text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not private.can_manage_match(p_match_id) and not private.current_user_is_admin() then
    raise exception 'Organizer permission required';
  end if;

  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if m.actual_kickoff_at is null then raise exception 'Kick off the match first'; end if;
  if lower(coalesce(m.status,'')) in ('completed','finished','ended','closed') then raise exception 'Match is already completed'; end if;

  fromp := upper(replace(replace(trim(coalesce(m.match_period,'FIRST_HALF')),' ','_'),'-','_'));
  if not (
    (fromp='FIRST_HALF' and top='HALF_TIME') or
    (fromp='HALF_TIME' and top='SECOND_HALF') or
    (fromp='SECOND_HALF' and top in ('EXTRA_TIME_FIRST_HALF','PENALTY_SHOOTOUT')) or
    (fromp='EXTRA_TIME_FIRST_HALF' and top='EXTRA_TIME_BREAK') or
    (fromp='EXTRA_TIME_BREAK' and top='EXTRA_TIME_SECOND_HALF') or
    (fromp='EXTRA_TIME_SECOND_HALF' and top='PENALTY_SHOOTOUT')
  ) then
    raise exception 'Invalid match period transition: % -> %', fromp, top;
  end if;

  event_name := case top
    when 'HALF_TIME' then 'half_time'
    when 'SECOND_HALF' then 'second_half_start'
    when 'EXTRA_TIME_FIRST_HALF' then 'extra_time_first_half'
    when 'EXTRA_TIME_BREAK' then 'extra_time_break'
    when 'EXTRA_TIME_SECOND_HALF' then 'extra_time_second_half'
    when 'PENALTY_SHOOTOUT' then 'penalty_shootout_start'
    else lower(top)
  end;

  update public.matches
  set match_period = top,
      match_minute = coalesce(p_minute,match_minute),
      match_clock_second = greatest(0,least(coalesce(p_second,0),59)),
      match_clock_anchor_at=case when top in('SECOND_HALF','EXTRA_TIME_FIRST_HALF','EXTRA_TIME_SECOND_HALF') then now() end,
      match_clock_running=top in('SECOND_HALF','EXTRA_TIME_FIRST_HALF','EXTRA_TIME_SECOND_HALF'),
      status = case when top='HALF_TIME' then 'Half Time' else 'Live' end,
      updated_at = now()
  where id = p_match_id
  returning * into m;

  insert into public.match_events(
    id,match_id,tournament_id,season_id,competition_id,event_type,minute,event_second,
    period,status,created_by,source_system,mutation_id,official_visibility
  ) values (
    gen_random_uuid()::text,p_match_id,m.tournament_id,m.season_id,m.competition_id,
    event_name,coalesce(p_minute,m.match_minute),coalesce(p_second,0),top,'approved',auth.uid(),
    'SKOR_CORE_SIMPLE_V1',p_mutation_id,'official'
  ) on conflict(match_id,mutation_id) where mutation_id is not null do nothing;

  return to_jsonb(m);
end;
$function$

