CREATE OR REPLACE FUNCTION private.waug_write_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j jsonb; g uuid; k text; v uuid; begin
 j:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end; g:=(j->>'game_id')::uuid;
 if not private.is_waug_game(g) then
  if tg_op='UPDATE' and private.is_waug_game(old.game_id) then raise exception 'Games identity cannot be reassigned'; end if;
  if tg_op='DELETE' then return old; else return new; end if;
 end if;
 if coalesce(current_setting('skor.waug_operation',true),'')<>'enabled' then raise exception 'Use the WAUG operations workflow'; end if;
 if tg_op='DELETE' then return old; end if;
 if tg_op='UPDATE' and new.game_id<>old.game_id then raise exception 'Games identity cannot be reassigned'; end if;
 foreach k in array array['sport_id','venue_id','institution_id','home_institution_id','away_institution_id','winner_institution_id','athlete_id','home_athlete_id','away_athlete_id','winner_athlete_id','event_id','group_id','next_event_id'] loop
  v:=nullif(j->>k,'')::uuid; if v is null then continue; end if;
  if k='sport_id' then if not exists(select 1 from public.game_sports where id=v and game_id=g) then raise exception 'Sport belongs to another Games'; end if;
  elsif k='venue_id' then if not exists(select 1 from public.game_venues where id=v and game_id=g) then raise exception 'Venue belongs to another Games'; end if;
  elsif k like '%institution_id' then if not exists(select 1 from public.game_institutions where id=v and game_id=g) then raise exception 'Institution belongs to another Games'; end if;
  elsif k like '%athlete_id' then if not exists(select 1 from public.game_athletes where id=v and game_id=g and (j->>'institution_id' is null or institution_id=(j->>'institution_id')::uuid)) then raise exception 'Athlete/institution mismatch'; end if;
  elsif k in ('event_id','next_event_id') then if not exists(select 1 from public.game_events where id=v and game_id=g and (j->>'sport_id' is null or sport_id=(j->>'sport_id')::uuid)) then raise exception 'Event belongs to another Games or sport'; end if;
  elsif k='group_id' then if not exists(select 1 from public.game_groups where id=v and game_id=g and sport_id=(j->>'sport_id')::uuid) then raise exception 'Group belongs to another sport'; end if;
  end if;
 end loop;
 if tg_table_name='game_athletes' then
  if new.institution_id is null then raise exception 'Athlete institution is required'; end if;
  if exists(select 1 from public.game_athletes a where a.game_id=g and a.id<>new.id and (a.sport_person_id=new.sport_person_id or (a.institution_id=new.institution_id and lower(trim(a.full_name))=lower(trim(new.full_name))))) then raise exception 'Possible duplicate athlete. Resolve the existing identity first'; end if;
 elsif tg_table_name='game_events' then
  if new.status not in ('scheduled','upcoming','live','delayed','postponed','suspended','completed','cancelled') then raise exception 'Invalid event state'; end if;
  if new.verification_status not in ('draft','submitted','verified','official','corrected','under_review') then raise exception 'Invalid result state'; end if;
  if new.event_type in ('team','fixture') and new.home_institution_id is not null and new.home_institution_id=new.away_institution_id then raise exception 'A team cannot play itself'; end if;
  if new.event_date is not null and not exists(select 1 from public.multi_sport_games where id=g and new.event_date between start_date and end_date) then raise exception 'Date is outside the Games'; end if;
  if new.next_event_id=new.id then raise exception 'Bracket cannot progress to itself'; end if;
  if new.next_event_id is not null and exists(with recursive chain as (select id,next_event_id from public.game_events where id=new.next_event_id union select e.id,e.next_event_id from public.game_events e join chain c on e.id=c.next_event_id) select 1 from chain where id=new.id) then raise exception 'Bracket cycle detected'; end if;
 end if;
 return new;
end $function$
;
alter table public.tournaments drop constraint tournaments_regulation_periods_check;
alter table public.tournaments add constraint tournaments_regulation_periods_check check ((regulation_periods between 1 and 8) or (lower(sport) in ('tennis','scrabble') and regulation_periods=0));
alter table public.tournaments drop constraint tournaments_period_duration_minutes_check;
alter table public.tournaments add constraint tournaments_period_duration_minutes_check check ((period_duration_minutes between 1 and 120) or (lower(sport) in ('tennis','scrabble') and period_duration_minutes=0));
