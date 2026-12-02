-- Raw calendar provenance and readiness stay behind scoped APIs.
create policy calendar_raw_access_denied on public.game_calendar_activities for all to anon,authenticated using(false) with check(false);
create policy readiness_raw_access_denied on public.game_data_readiness for all to anon,authenticated using(false) with check(false);
create index game_data_readiness_game_idx on public.game_data_readiness(game_id);
create function private.waug_calendar_programme_ready() returns trigger language plpgsql security definer set search_path='' as $$
declare s public.game_sports%rowtype;begin
if not private.is_waug_game(new.game_id) then return new;end if;
select * into s from public.game_sports where id=new.sport_id and game_id=new.game_id;
if s.calendar_verification_status='confirmed' then
if not coalesce(s.is_engine_ready,false) or s.engine_binding_id is null or s.rule_profile_id is null then raise exception 'Complete approved sport rules and competition setup before entering detailed events' using errcode='23514';end if;
perform public.assert_sport_engine_binding_ready('game_sport',s.id::text);
end if;return new;end$$;
revoke all on function private.waug_calendar_programme_ready() from public,anon,authenticated;
create trigger waug_calendar_programme_ready before insert or update on public.game_events for each row execute function private.waug_calendar_programme_ready();
do $$declare f text;begin
f:=pg_get_functiondef('public.waug_create_competition_v1(jsonb,uuid)'::regprocedure);
if position('sd:=coalesce(nullif(p_data->>''start_date'','''')::date,g.start_date)' in f)=0 then raise exception 'Expected setup date defaults missing';end if;
f:=replace(f,'sd:=coalesce(nullif(p_data->>''start_date'','''')::date,g.start_date)','sd:=coalesce(nullif(p_data->>''start_date'','''')::date,s.calendar_start_date,g.start_date)');
f:=replace(f,'ed:=coalesce(nullif(p_data->>''end_date'','''')::date,g.end_date)','ed:=coalesce(nullif(p_data->>''end_date'','''')::date,s.calendar_end_date,g.end_date)');execute f;
end$$;
